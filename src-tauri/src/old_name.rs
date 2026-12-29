//! The app was called Dinamic Island until 2026-12-29. At the first start under its new name, what the user had is copied
//! to the new places: the settings, what the tabs keep, and the sign-ins. The old ones stay as they are, as a backup.
//!
//! See docs/systems/settings.md#the-move-from-dinamic-island.

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use std::{fs, io, thread};

use crate::{settings, texts, win32};

/// What the app was called, in Windows and in the user's Drive.
pub const NAME: &str = "Dinamic Island";
/// Its program, which the settings of Claude Code may still name.
pub const PROGRAM: &str = "dinamic-island.exe";
const FOLDER: &str = "com.dinamicisland.desktop";
/// Held by the old app while it runs: the single instance plugin names it after the identifier.
const RUNS: &str = "com.dinamicisland.desktop-sim";

const NEW_NAME: &str = "Knoll";
/// The `identifier` in tauri.conf.json, which Tauri names the folders after.
const NEW_FOLDER: &str = "com.knoll.desktop";
/// Held while the copy is made, so that two starts at once do not both make it.
const COPIES: &str = "com.knoll.desktop-old-name";

/// What draws the island keeps nothing of the user's in its folder, and makes a new one.
const PAGE: &str = "EBWebView";
/// The session of YouTube Music, the same as in youtube.rs. It is kept, without what the browser makes again by itself.
const SESSION: &str = "YouTube Music";
const MADE_AGAIN: [&str; 14] = [
    "BrowserMetrics",
    "Cache",
    "Code Cache",
    "Crashpad",
    "DawnGraphiteCache",
    "DawnWebGPUCache",
    "GPUCache",
    "GPUPersistentCache",
    "GrShaderCache",
    "GraphiteDawnCache",
    "ShaderCache",
    "component_crx_cache",
    "extensions_crx_cache",
    "lockfile",
];

/// The programs of a page end a moment after the app, and hold its files until then.
const PATIENCE: Duration = Duration::from_secs(10);
const TRY_AGAIN: Duration = Duration::from_millis(250);
/// What Windows says of a file that another program holds.
const HELD: [i32; 2] = [32, 33];

// --- The folders -------------------------------------------------------------------------

struct Move {
    from: PathBuf,
    to: PathBuf,
}

impl Move {
    fn new(place: &Path) -> Self {
        Self { from: place.join(FOLDER), to: place.join(NEW_FOLDER) }
    }

    fn waits(&self) -> bool {
        self.from.is_dir() && !self.to.exists()
    }

    /// Under another name until all of it is there, so that a start that is cut off is made again from the beginning.
    fn make(&self, until: Instant) -> io::Result<()> {
        if !self.waits() {
            return Ok(());
        }
        let half = self.to.with_file_name(format!("{NEW_FOLDER}.half"));
        match fs::remove_dir_all(&half) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => return Err(error),
            _ => {}
        }
        copy(&self.from, &half, Path::new(""), until)?;
        fs::rename(&half, &self.to)
    }
}

/// `inside` is the place in the app's folder.
fn is_left_out(inside: &Path) -> bool {
    let is_made_again = || inside.file_name().is_some_and(|name| MADE_AGAIN.iter().any(|one| name == *one));
    inside == Path::new(PAGE) || (inside.starts_with(SESSION) && is_made_again())
}

fn copy(from: &Path, to: &Path, inside: &Path, until: Instant) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let (kind, name) = (entry.file_type()?, entry.file_name());
        let inside = inside.join(&name);
        if is_left_out(&inside) {
            continue;
        }
        if kind.is_dir() {
            copy(&entry.path(), &to.join(&name), &inside, until)?;
        } else if kind.is_file() {
            copy_file(&entry.path(), &to.join(&name), until)?;
        }
    }
    Ok(())
}

fn copy_file(from: &Path, to: &Path, until: Instant) -> io::Result<()> {
    loop {
        match fs::copy(from, to) {
            Err(error) if error.raw_os_error().is_some_and(|code| HELD.contains(&code)) && Instant::now() < until => thread::sleep(TRY_AGAIN),
            // Its owner has taken it away since the folder was read.
            Err(error) if error.kind() == io::ErrorKind::NotFound && !from.exists() => return Ok(()),
            done => return done.map(|_| ()),
        }
    }
}

// --- The sign-ins ------------------------------------------------------------------------

/// The name of a secret under the other name of the app.
fn renamed(secret: &str, from: &str, to: &str) -> Option<String> {
    secret.strip_prefix(from).filter(|rest| rest.starts_with('/')).map(|rest| format!("{to}{rest}"))
}

/// One that is not copied is only a sign-in the user makes again.
fn copy_secrets() {
    for old in win32::secrets(&format!("{NAME}/*")) {
        let Some(new) = renamed(&old, NAME, NEW_NAME).filter(|new| win32::secret(new).is_none()) else { continue };
        if let Err(error) = win32::secret(&old).map_or(Ok(()), |secret| win32::keep_secret(&new, &secret)) {
            eprintln!("a sign-in was not copied: {error}");
        }
    }
}

/// Forgets a secret, and the one it was copied from: who signs out leaves no way in behind.
pub fn forget_secret(name: &str) -> Result<(), String> {
    let old = renamed(name, NEW_NAME, NAME).map_or(Ok(()), |old| win32::forget_secret(&old));
    win32::forget_secret(name).and(old)
}

// --- The start ---------------------------------------------------------------------------

/// Before anything reads the settings. `false`: the app is not to start now.
pub fn bring_over() -> bool {
    let Some([choices, data]) = win32::data_folders().map(|places| places.map(|place| Move::new(&place))) else { return true };
    if !choices.waits() && !data.waits() {
        return true;
    }
    if !win32::is_first(COPIES) {
        return false;
    }
    loop {
        // What it writes while it is copied would be lost.
        let problem = if win32::is_held(RUNS) {
            "running"
        } else {
            copy_secrets();
            let until = Instant::now() + PATIENCE;
            // The settings last: with them the app starts as it was.
            match data.make(until).and_then(|()| choices.make(until)) {
                Ok(()) => return true,
                Err(error) => {
                    eprintln!("what the app had under its old name was not copied: {error}");
                    "failed"
                }
            }
        };
        let language = texts::choose(&settings::reload(&choices.from).unwrap_or_default().language, win32::display_language().as_deref());
        if !win32::ask_to_try_again(NEW_NAME, &texts::text(language, &format!("oldName.{problem}"))) {
            return false;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Place(PathBuf);

    impl Place {
        fn new(name: &str) -> Self {
            let place = std::env::temp_dir().join(format!("knoll-old-name-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&place);
            fs::create_dir_all(&place).unwrap();
            Self(place)
        }

        fn write(&self, file: &str, text: &str) {
            let file = self.0.join(file);
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(file, text).unwrap();
        }

        fn read(&self, file: &str) -> Option<String> {
            fs::read_to_string(self.0.join(file)).ok()
        }
    }

    impl Drop for Place {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn soon() -> Instant {
        Instant::now() + Duration::from_millis(600)
    }

    #[test]
    fn the_folder_is_the_one_tauri_uses() {
        let app: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!((app["identifier"].as_str(), app["productName"].as_str()), (Some(NEW_FOLDER), Some(NEW_NAME)));
    }

    #[test]
    fn all_of_it_is_copied_and_the_old_stays() {
        let place = Place::new("copied");
        place.write("com.dinamicisland.desktop/notes/a/not.json", "süt al");
        place.write("com.dinamicisland.desktop/settings.json", "{}");
        let work = Move::new(&place.0);
        assert!(work.waits());
        work.make(soon()).unwrap();
        for folder in [FOLDER, NEW_FOLDER] {
            assert_eq!(place.read(&format!("{folder}/notes/a/not.json")).as_deref(), Some("süt al"));
            assert_eq!(place.read(&format!("{folder}/settings.json")).as_deref(), Some("{}"));
        }
        assert!(!work.waits() && !place.0.join("com.knoll.desktop.half").exists());
    }

    #[test]
    fn what_is_there_already_is_never_written_over() {
        let place = Place::new("there");
        place.write("com.dinamicisland.desktop/settings.json", "old");
        place.write("com.knoll.desktop/settings.json", "new");
        Move::new(&place.0).make(soon()).unwrap();
        assert_eq!(place.read("com.knoll.desktop/settings.json").as_deref(), Some("new"));
    }

    #[test]
    fn without_the_old_app_there_is_nothing_to_do() {
        let place = Place::new("nothing");
        let work = Move::new(&place.0);
        assert!(!work.waits());
        work.make(soon()).unwrap();
        assert!(!work.to.exists());
    }

    #[test]
    fn a_copy_that_was_cut_off_is_made_anew() {
        let place = Place::new("half");
        place.write("com.dinamicisland.desktop/settings.json", "{}");
        place.write("com.knoll.desktop.half/left.json", "half");
        Move::new(&place.0).make(soon()).unwrap();
        assert_eq!(place.read("com.knoll.desktop/settings.json").as_deref(), Some("{}"));
        assert_eq!(place.read("com.knoll.desktop/left.json"), None);
    }

    #[test]
    fn the_session_is_kept_without_what_the_browser_makes_again() {
        let place = Place::new("session");
        for file in ["EBWebView/Default/History", "YouTube Music/EBWebView/Default/Network/Cookies", "YouTube Music/EBWebView/Default/Cache/data_0", "shelf/Cache/a.txt"] {
            place.write(&format!("{FOLDER}/{file}"), "x");
        }
        Move::new(&place.0).make(soon()).unwrap();
        let is_there = |file: &str| place.0.join(NEW_FOLDER).join(file).exists();
        assert!(is_there("YouTube Music/EBWebView/Default/Network/Cookies") && is_there("shelf/Cache/a.txt"));
        assert!(!is_there("EBWebView") && !is_there("YouTube Music/EBWebView/Default/Cache"));
    }

    #[test]
    fn a_file_that_is_held_is_waited_for() {
        use std::os::windows::fs::OpenOptionsExt;
        let place = Place::new("held");
        place.write("com.dinamicisland.desktop/notes.json", "x");
        let hold = || fs::OpenOptions::new().read(true).share_mode(0).open(place.0.join("com.dinamicisland.desktop/notes.json")).unwrap();
        let work = Move::new(&place.0);

        let held = hold();
        assert!(work.make(Instant::now()).is_err());
        assert!(work.waits(), "half a copy is not taken for all of it");
        drop(held);

        let held = hold();
        let letting_go = thread::spawn(move || {
            thread::sleep(Duration::from_millis(300));
            drop(held);
        });
        work.make(Instant::now() + PATIENCE).unwrap();
        letting_go.join().unwrap();
        assert_eq!(place.read("com.knoll.desktop/notes.json").as_deref(), Some("x"));
    }

    #[test]
    fn a_secret_keeps_all_but_the_name_of_the_app() {
        assert_eq!(renamed("Dinamic Island/Google/123", NAME, NEW_NAME).as_deref(), Some("Knoll/Google/123"));
        assert_eq!(renamed("Knoll/Spotify", NEW_NAME, NAME).as_deref(), Some("Dinamic Island/Spotify"));
        assert_eq!(renamed("Dinamic Islands/Google", NAME, NEW_NAME), None);
        assert_eq!(renamed("git:https://github.com", NAME, NEW_NAME), None);
    }

    #[test]
    fn who_signs_out_leaves_no_old_secret() {
        let of = |app: &str| format!("{app}/test old name {}", std::process::id());
        for app in [NAME, NEW_NAME] {
            win32::keep_secret(&of(app), "gizli").unwrap();
        }
        assert!(win32::secrets(&format!("{NAME}/*")).contains(&of(NAME)));
        forget_secret(&of(NEW_NAME)).unwrap();
        assert!([NAME, NEW_NAME].iter().all(|app| win32::secret(&of(app)).is_none()));
    }

    #[test]
    fn a_running_app_is_known_by_its_name() {
        let name = format!("knoll-test-{}", std::process::id());
        assert!(!win32::is_held(&name));
        assert!(win32::is_first(&name));
        assert!(win32::is_held(&name) && !win32::is_first(&name));
    }

    #[test]
    fn the_questions_have_their_text() {
        for language in ["tr", "en"] {
            for problem in ["running", "failed"] {
                let key = format!("oldName.{problem}");
                assert_ne!(texts::text(language, &key), key);
            }
        }
    }
}
