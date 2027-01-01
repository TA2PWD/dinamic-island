//! The user's settings, kept as `settings.json` in the app's config folder.
//! The same shape as `Settings` in `src/settings.ts`.

use std::path::Path;
use std::{fs, io};

use serde::{Deserialize, Serialize};

use crate::files;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OverMaximised {
    Line,
    Notch,
    Hidden,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Quiet {
    pub on: bool,
    pub from: String,
    pub to: String,
    /// Also while a focus round runs, whether or not `on` is set.
    pub while_focusing: bool,
}

impl Default for Quiet {
    fn default() -> Self {
        Self { on: false, from: "22:00".into(), to: "08:00".into(), while_focusing: true }
    }
}

/// Written like "Ctrl+Alt+Space"; empty for none.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Shortcuts {
    /// Opens the island.
    pub open: String,
    /// Opens it on the Clipboard tab, for pasting.
    pub clipboard: String,
    /// Opens it on the Search tab, for typing.
    pub search: String,
    /// Turns the microphone off and on, in every app.
    pub microphone: String,
}

/// Their names, in the order in which they are followed.
pub const SHORTCUTS: [&str; 4] = ["open", "clipboard", "search", "microphone"];

impl Shortcuts {
    pub fn get(&self, name: &str) -> Option<&str> {
        match name {
            "open" => Some(&self.open),
            "clipboard" => Some(&self.clipboard),
            "search" => Some(&self.search),
            "microphone" => Some(&self.microphone),
            _ => None,
        }
    }

    /// An unknown name changes nothing.
    pub fn set(&mut self, name: &str, keys: String) {
        match name {
            "open" => self.open = keys,
            "clipboard" => self.clipboard = keys,
            "search" => self.search = keys,
            "microphone" => self.microphone = keys,
            _ => {}
        }
    }
}

impl Default for Shortcuts {
    fn default() -> Self {
        Self { open: "Ctrl+Alt+Space".into(), clipboard: "Ctrl+Alt+P".into(), search: "Ctrl+Alt+F".into(), microphone: "Ctrl+Alt+M".into() }
    }
}

/// A setting missing from the file takes its default.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    /// A language's code, like "tr"; "system" for the language of Windows.
    pub language: String,
    pub open_delay_ms: u32,
    pub over_maximised: OverMaximised,
    pub show_date: bool,
    /// "8:09 pm" instead of "20:09".
    pub hour12: bool,
    pub quiet: Quiet,
    pub events_off: Vec<String>,
    /// Those that only go to the missed list.
    pub events_only_missed: Vec<String>,
    pub shortcuts: Shortcuts,
    /// Windows starts the app when the user signs in; only an installed copy.
    pub start_with_windows: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            language: "system".into(),
            open_delay_ms: 200,
            over_maximised: OverMaximised::Line,
            show_date: true,
            hour12: false,
            quiet: Quiet::default(),
            events_off: Vec::new(),
            events_only_missed: Vec::new(),
            shortcuts: Shortcuts::default(),
            start_with_windows: true,
        }
    }
}

/// What becomes of an event; the same as `Way` in src/events/switches.ts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Way {
    Show,
    /// No capsule, only a row in the missed list.
    Missed,
    Off,
}

impl Settings {
    /// The names are those of `GROUP_OF` in src/events/catalogue.ts.
    pub fn turn_event(&mut self, kind: &str, way: Way) {
        self.events_off.retain(|name| name != kind);
        self.events_only_missed.retain(|name| name != kind);
        match way {
            Way::Show => {}
            Way::Missed => self.events_only_missed.push(kind.into()),
            Way::Off => self.events_off.push(kind.into()),
        }
    }

    /// Whether an event of this kind makes a capsule.
    pub fn shows(&self, kind: &str) -> bool {
        !self.events_off.iter().chain(&self.events_only_missed).any(|name| name == kind)
    }
}

const FILE: &str = "settings.json";
const BACKUP: &str = "settings.backup.json";
/// A file that could not be read is moved here, not lost.
const BROKEN: &str = "settings.broken.json";

fn read(text: &str) -> Option<Settings> {
    // Some editors begin the file with a byte order mark.
    serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()
}

/// The settings after the file changed while the app runs. None when it cannot be read: perhaps an
/// editor is still writing it, so it is neither moved nor replaced.
pub fn reload(dir: &Path) -> Option<Settings> {
    read(&fs::read_to_string(dir.join(FILE)).ok()?)
}

pub fn load(dir: &Path) -> Settings {
    let file = dir.join(FILE);
    let text = match fs::read_to_string(&file) {
        Ok(text) => text,
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            let settings = Settings::default();
            // Written out so that it can be found and edited.
            let _ = save(dir, &settings);
            return settings;
        }
        // Perhaps only locked for now: leave the file alone.
        Err(_) => return Settings::default(),
    };
    read(&text).unwrap_or_else(|| {
        let _ = fs::rename(&file, dir.join(BROKEN));
        Settings::default()
    })
}

/// Keeps the previous file as a backup. The new one replaces it in a single step,
/// so a crash cannot leave half a file behind.
pub fn save(dir: &Path, settings: &Settings) -> io::Result<()> {
    let file = dir.join(FILE);
    if file.exists() {
        fs::copy(&file, dir.join(BACKUP))?;
    }
    files::replace(dir, FILE, &serde_json::to_string_pretty(settings)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("knoll-{}-{name}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            Self(dir)
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn an_event_goes_one_way_at_a_time() {
        let mut settings = Settings::default();
        settings.turn_event("claude-stopped", Way::Off);
        settings.turn_event("claude-stopped", Way::Off);
        settings.turn_event("github-passed", Way::Off);
        assert_eq!(settings.events_off, ["claude-stopped", "github-passed"]);
        settings.turn_event("claude-stopped", Way::Missed);
        assert_eq!((settings.events_off.clone(), settings.events_only_missed.clone()), (vec!["github-passed".into()], vec!["claude-stopped".into()]));
        assert!(!settings.shows("claude-stopped") && !settings.shows("github-passed") && settings.shows("claude-done"));
        settings.turn_event("claude-stopped", Way::Show);
        assert!(settings.shows("claude-stopped") && settings.events_only_missed.is_empty());
    }

    #[test]
    fn the_first_start_writes_the_defaults() {
        let dir = Folder::new("first");
        assert_eq!(load(&dir.0), Settings::default());
        assert!(dir.0.join(FILE).exists());
    }

    #[test]
    fn what_is_saved_is_loaded_and_the_old_one_is_backed_up() {
        let dir = Folder::new("saved");
        load(&dir.0);
        let changed = Settings { open_delay_ms: 500, events_off: vec!["online".into()], ..Settings::default() };
        save(&dir.0, &changed).unwrap();
        assert_eq!(load(&dir.0), changed);
        let backup: Settings = serde_json::from_str(&fs::read_to_string(dir.0.join(BACKUP)).unwrap()).unwrap();
        assert_eq!(backup, Settings::default());
    }

    #[test]
    fn a_missing_setting_takes_its_default() {
        let dir = Folder::new("partial");
        fs::create_dir_all(&dir.0).unwrap();
        fs::write(dir.0.join(FILE), "\u{feff}{ \"overMaximised\": \"notch\", \"quiet\": { \"on\": true } }").unwrap();
        let settings = load(&dir.0);
        assert_eq!(settings.over_maximised, OverMaximised::Notch);
        assert_eq!(settings.quiet, Quiet { on: true, ..Quiet::default() });
        assert_eq!(settings.open_delay_ms, 200);
        assert_eq!(settings.language, "system");
        assert!(!settings.hour12);
        assert_eq!(settings.shortcuts, Shortcuts::default());
        assert!(settings.start_with_windows);
    }

    #[test]
    fn every_shortcut_has_its_name() {
        let mut shortcuts = Shortcuts::default();
        for name in SHORTCUTS {
            shortcuts.set(name, "F9".into());
            assert_eq!(shortcuts.get(name), Some("F9"));
        }
        assert_eq!(shortcuts, Shortcuts { open: "F9".into(), clipboard: "F9".into(), search: "F9".into(), microphone: "F9".into() });
        assert_eq!(shortcuts.get("other"), None);
    }

    #[test]
    fn a_half_written_file_is_left_alone_while_running() {
        let dir = Folder::new("reload");
        load(&dir.0);
        fs::write(dir.0.join(FILE), "{ \"language\": ").unwrap();
        assert_eq!(reload(&dir.0), None);
        assert!(dir.0.join(FILE).exists() && !dir.0.join(BROKEN).exists());
        fs::write(dir.0.join(FILE), "{ \"language\": \"en\" }").unwrap();
        assert_eq!(reload(&dir.0).unwrap().language, "en");
        fs::remove_file(dir.0.join(FILE)).unwrap();
        assert_eq!(reload(&dir.0), None);
    }

    #[test]
    fn a_broken_file_is_set_aside() {
        let dir = Folder::new("broken");
        fs::create_dir_all(&dir.0).unwrap();
        fs::write(dir.0.join(FILE), "{ oops").unwrap();
        assert_eq!(load(&dir.0), Settings::default());
        assert_eq!(fs::read_to_string(dir.0.join(BROKEN)).unwrap(), "{ oops");
    }
}
