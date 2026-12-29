//! What the Search tab asks the computer: its apps and files, those opened last, the rates of money, and small jobs such as
//! locking. The names of the files are in `index.rs`; what is searched in the notes, the copies and the calendar, and what a
//! text means, is on the web side (src/search/).
//!
//! See docs/tabs/search.md.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{Mutex, RwLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::index::{self, Index, Wanted};
use crate::win32::{self, StartApp};
use crate::{files, web};

/// Both sealed for this user of Windows: they tell what is on the computer and what is opened.
const FILE: &str = "search.dat";
const NAMES: &str = "search-files.dat";

/// How many tiles and recent files the empty screen has room for.
const TILES: usize = 8;
const RECENT: usize = 3;
/// Files among everything else, and when only they are asked for.
const FEW: usize = 6;
const MANY: usize = 40;
/// So many opened files are remembered.
const MOST_OPENED: usize = 300;
/// A folder with more in it is not counted to the end.
const MOST_COUNTED: usize = 1000;

/// The rates are asked for once a day; after a failure again a little later.
const RATES_LAST: u64 = 24 * 60 * 60 * 1000;
const RATES_AGAIN: Duration = Duration::from_secs(60);
const RATES: &str = "https://api.frankfurter.dev/v1/latest?base=EUR";

/// The threads that read the disk: for the first time, while the user waits for it, and later behind everything else.
const FIRST_THREADS: usize = 4;
const LATER_THREADS: usize = 2;
/// The computer has enough to do right after it was started.
const REST_AT_START: Duration = Duration::from_secs(20);
/// One saving of a file is often several changes, and unpacking a folder is thousands: they are taken up together.
const QUIET: Duration = Duration::from_secs(1);
const LONGEST_WAIT: Duration = Duration::from_secs(10);
/// Between two readings of the whole disk, when Windows had too much to tell.
const WHOLE_AGAIN: Duration = Duration::from_secs(10 * 60);
const SAVE_EVERY: Duration = Duration::from_secs(30 * 60);
const TELL_EVERY: Duration = Duration::from_millis(400);

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
struct Opened {
    count: u32,
    /// When it was opened last, in milliseconds since the Unix epoch.
    last: u64,
}

/// How much one euro is in other money; the same as in src/search/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Rates {
    /// Of which day they are, such as "2026-12-30".
    date: String,
    rates: HashMap<String, f64>,
}

#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    /// By the identity of the app.
    apps: HashMap<String, Opened>,
    /// By the path, as the disk writes it.
    files: HashMap<PathBuf, Opened>,
    rates: Option<Rates>,
    /// When they were asked for.
    rates_at: u64,
}

/// An app as the web side shows it; the same as in src/search/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct App {
    id: String,
    name: String,
    /// It can be run as administrator.
    admin: bool,
    /// When the island opened it last.
    last: Option<u64>,
}

/// A file or a folder; the same as in src/search/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Item {
    path: PathBuf,
    name: String,
    folder: bool,
    /// The folder it is in, as Windows calls it.
    within: String,
}

/// Sent to the web side as `island://search`; the same as in src/search/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Shown {
    apps: Vec<App>,
    recent: Vec<Item>,
    /// How many files are read, while the disk is read for the first time.
    reading: Option<usize>,
    rates: Option<Rates>,
}

/// What was found, the best first; the same as in src/search/state.ts.
#[derive(Debug, Default, Serialize)]
pub struct Results {
    apps: Vec<FoundApp>,
    files: Vec<FoundFile>,
}

#[derive(Debug, Serialize)]
struct FoundApp {
    #[serde(flatten)]
    app: App,
    rank: u8,
    opens: u32,
}

#[derive(Debug, Serialize)]
struct FoundFile {
    #[serde(flatten)]
    item: Item,
    rank: u8,
    opens: u32,
    /// In milliseconds since the Unix epoch.
    changed: u64,
    bytes: u64,
    /// Of a folder: how much is in it.
    count: Option<usize>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Which {
    All,
    Apps,
    Files,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Power {
    Lock,
    Sleep,
    Restart,
    ShutDown,
}

/// What the user does in the tab.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    /// The tab came into view.
    Look,
    OpenApp { id: String },
    RunAsAdministrator { id: String },
    Open { path: PathBuf },
    ShowInFolder { path: PathBuf },
    /// A sum of money was typed.
    Rates,
    Brightness { percent: u8 },
    Power { what: Power },
    /// A page of the Windows settings, such as "sound".
    Setting { page: String },
    Web { text: String },
}

struct All {
    kept: Kept,
    apps: Vec<StartApp>,
    /// The apps with a window, those opened last first.
    running: Vec<String>,
    /// The user's own folders under the name Windows shows, such as "Downloads".
    own_folders: Vec<(String, PathBuf)>,
    recent: Vec<Item>,
    reading: Option<usize>,
    /// When the rates were last asked for in vain.
    rates_failed: Option<Instant>,
}

pub struct Keeper {
    all: Mutex<All>,
    index: RwLock<Index>,
    folder: PathBuf,
    wake: Sender<()>,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64)
}

fn is_program(target: &Path) -> bool {
    target.extension().is_some_and(|ending| ending.eq_ignore_ascii_case("exe"))
}

/// The Start menu also has pages of help, folders and ways to remove an app.
fn is_app(app: &StartApp) -> bool {
    let name = index::fold(&app.name);
    if name.starts_with("uninstall") || name.starts_with("kaldir") || name.ends_with("kaldir") {
        return false;
    }
    let Some(target) = &app.target else { return true };
    let whole = target.to_string_lossy().to_lowercase();
    // A folder or a page that Explorer opens.
    if whole.ends_with("\\explorer.exe") && !app.arguments.is_empty() {
        return false;
    }
    // "::{…}" is something of Windows itself, such as the Control Panel.
    whole.starts_with("::{") || is_program(target) || whole.ends_with(".msc")
}

/// How well an app fits: by its name, else also by its program's and by its initials, so that "vs code" and "winword" find theirs.
fn rank_of(app: &StartApp, wanted: &Wanted) -> Option<u8> {
    let name = index::fold(&app.name);
    wanted.rank(&name).or_else(|| {
        let program = app.target.as_deref().filter(|target| is_program(target)).and_then(Path::file_stem).map(|stem| index::fold(&stem.to_string_lossy()));
        let initials = name.split_whitespace().filter_map(|word| word.chars().next()).collect::<String>();
        wanted.rank(&format!("- {name} {} {initials}", program.unwrap_or_default())).filter(|rank| *rank < 3).map(|_| 2)
    })
}

fn within(path: &Path) -> String {
    let Some(folder) = path.parent() else { return String::new() };
    win32::shown_name(folder).unwrap_or_else(|| folder.file_name().unwrap_or(folder.as_os_str()).to_string_lossy().into_owned())
}

fn item_of(path: PathBuf, folder: bool) -> Item {
    let name = path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().into_owned();
    Item { name: folder.then(|| win32::shown_name(&path)).flatten().unwrap_or(name), folder, within: within(&path), path }
}

/// The paths opened last, whether from the island or elsewhere, the latest first.
fn latest(windows: &[(PathBuf, u64)], own: &HashMap<PathBuf, Opened>) -> Vec<PathBuf> {
    let mut all = windows.iter().cloned().chain(own.iter().map(|(path, opened)| (path.clone(), opened.last))).collect::<Vec<_>>();
    all.sort_unstable_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let mut seen = HashSet::new();
    all.into_iter().map(|(path, _)| path).filter(|path| seen.insert(path.to_string_lossy().to_lowercase())).collect()
}

/// Worth showing among those opened last: not what apps open for themselves.
fn is_kept(path: &Path) -> bool {
    path.is_absolute() && path.parent().is_some_and(|folder| folder.parent().is_some() && index::may_have(folder)) && path.exists()
}

fn read_rates(answer: &str) -> Option<Rates> {
    let mut rates: Rates = serde_json::from_str(answer).ok()?;
    rates.rates.insert("EUR".into(), 1.0);
    (rates.rates.len() > 1).then_some(rates)
}

impl All {
    fn app(&self, app: &StartApp) -> App {
        let admin = app.target.as_deref().is_some_and(is_program);
        App { id: app.id.clone(), name: app.name.clone(), admin, last: self.kept.apps.get(&app.id).map(|opened| opened.last) }
    }

    /// Those opened most from the island; until there are enough, those that are open now follow.
    fn tiles(&self) -> Vec<App> {
        let mut opened = self.kept.apps.iter().collect::<Vec<_>>();
        opened.sort_unstable_by(|(a, one), (b, other)| (other.count, other.last, a).cmp(&(one.count, one.last, b)));
        let ids = opened.into_iter().map(|(id, _)| id).chain(self.running.iter().filter(|id| !self.kept.apps.contains_key(*id)));
        ids.filter_map(|id| self.apps.iter().find(|app| app.id == *id)).take(TILES).map(|app| self.app(app)).collect()
    }

    fn shown(&self) -> Shown {
        Shown { apps: self.tiles(), recent: self.recent.clone(), reading: self.reading, rates: self.kept.rates.clone() }
    }

    fn remember(&mut self, path: PathBuf) {
        let opened = self.kept.files.entry(path).or_default();
        (opened.count, opened.last) = (opened.count + 1, now());
        while self.kept.files.len() > MOST_OPENED {
            let oldest = self.kept.files.iter().min_by_key(|(_, opened)| opened.last).map(|(path, _)| path.clone());
            self.kept.files.remove(&oldest.unwrap_or_default());
        }
    }
}

impl Keeper {
    pub fn new(folder: PathBuf, wake: Sender<()>) -> Self {
        let kept = fs::read(folder.join(FILE)).ok().and_then(|sealed| serde_json::from_slice(&win32::unseal(&sealed)?).ok());
        let all = All {
            kept: kept.unwrap_or_default(),
            apps: Vec::new(),
            running: Vec::new(),
            own_folders: Vec::new(),
            recent: Vec::new(),
            reading: None,
            rates_failed: None,
        };
        Self { all: Mutex::new(all), index: RwLock::new(Index::default()), folder, wake }
    }

    pub fn shown(&self) -> Shown {
        self.all.lock().unwrap().shown()
    }

    /// Changes something, and tells the web side if that shows.
    fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut All) -> T) -> T {
        let mut all = self.all.lock().unwrap();
        let before = all.shown();
        let given = change(&mut all);
        let after = all.shown();
        if after != before {
            let _ = app.emit("island://search", after);
        }
        given
    }

    fn save(&self) {
        let kept = serde_json::to_vec(&self.all.lock().unwrap().kept).unwrap_or_default();
        if let Err(error) = files::replace_sealed(&self.folder, FILE, &kept) {
            eprintln!("what was opened from the search is not kept: {error}");
        }
    }

    pub fn find(&self, typed: &str, which: Which) -> Results {
        let Some(wanted) = Wanted::new(typed) else { return Results::default() };
        let most = if which == Which::Files { MANY } else { FEW };
        let (mut apps, opens, own_folders) = {
            let all = self.all.lock().unwrap();
            let apps = all.apps.iter().filter(|_| which != Which::Files).filter_map(|app| {
                let rank = rank_of(app, &wanted)?;
                Some(FoundApp { app: all.app(app), rank, opens: all.kept.apps.get(&app.id).map_or(0, |opened| opened.count) })
            });
            let opens = all.kept.files.iter().map(|(path, opened)| (path.to_string_lossy().to_lowercase(), opened.count)).collect::<HashMap<_, _>>();
            (apps.collect::<Vec<_>>(), opens, all.own_folders.clone())
        };
        apps.sort_by(|a, b| (a.rank, b.opens, a.app.name.len()).cmp(&(b.rank, a.opens, b.app.name.len())));
        apps.truncate(if which == Which::Apps { MANY } else { FEW });
        if which == Which::Apps {
            return Results { apps, files: Vec::new() };
        }
        // "indirilenler" finds the folder that is "Downloads" on the disk.
        let own = own_folders.into_iter().filter_map(|(name, path)| Some(index::Found { rank: wanted.rank(&index::fold(&name))?, path, folder: true }));
        let mut found = own.collect::<Vec<_>>();
        for one in self.index.read().unwrap().search(&wanted, &opens, most) {
            if found.iter().all(|other| other.path != one.path) {
                found.push(one);
            }
        }
        // The user's own folders came first; the order of the others stays.
        found.sort_by_key(|one| one.rank);
        let files = found.into_iter().take(most).filter_map(|index::Found { path, folder, rank }| {
            // It may be gone since a moment.
            let about = fs::metadata(&path).ok()?;
            let changed = about.modified().ok().and_then(|at| at.duration_since(UNIX_EPOCH).ok()).map_or(0, |since| since.as_millis() as u64);
            let count = folder.then(|| fs::read_dir(&path).map_or(0, |all| all.take(MOST_COUNTED).count()));
            let opens = opens.get(&path.to_string_lossy().to_lowercase()).copied().unwrap_or(0);
            Some(FoundFile { item: item_of(path, folder), rank, opens, changed, bytes: about.len(), count })
        });
        Results { apps, files: files.collect() }
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        match action {
            Action::Look => drop(self.wake.send(())),
            Action::OpenApp { id } => {
                if !self.knows(&id) || !win32::open_app(&id) {
                    return;
                }
                self.change(app, |all| {
                    let opened = all.kept.apps.entry(id).or_default();
                    (opened.count, opened.last) = (opened.count + 1, now());
                });
                self.save();
            }
            Action::RunAsAdministrator { id } => {
                let found = self.all.lock().unwrap().apps.iter().find(|app| app.id == id).cloned();
                if let Some(StartApp { target: Some(target), arguments, .. }) = found.filter(|app| app.target.as_deref().is_some_and(is_program)) {
                    win32::open_as_administrator(&target, &arguments);
                }
            }
            Action::Open { path } => {
                if !path.is_absolute() || !path.exists() {
                    return;
                }
                win32::open_file(&path);
                self.all.lock().unwrap().remember(path);
                self.save();
                let _ = self.wake.send(());
            }
            Action::ShowInFolder { path } => win32::show_in_folder(&path),
            Action::Rates => self.ask_rates(app),
            Action::Brightness { percent } => {
                if !win32::turn_brightness(percent) {
                    eprintln!("the screen did not take the brightness");
                }
            }
            Action::Power { what } => {
                let done = match what {
                    Power::Lock => win32::lock(),
                    Power::Sleep => win32::sleep(),
                    Power::Restart => win32::shut_down(true),
                    Power::ShutDown => win32::shut_down(false),
                };
                if !done {
                    eprintln!("Windows did not do it: {what:?}");
                }
            }
            Action::Setting { page } => {
                if page.bytes().all(|letter| letter.is_ascii_lowercase() || letter == b'-') {
                    win32::open_settings(&page);
                }
            }
            Action::Web { text } => win32::open_address(&format!("https://www.google.com/search?{}", web::form(&[("q", &text)]))),
        }
    }

    fn knows(&self, id: &str) -> bool {
        self.all.lock().unwrap().apps.iter().any(|app| app.id == id)
    }

    /// The icon of an app, for a tile of 53 pixels on a screen that shows twice as many.
    pub fn icon(&self, id: &str) -> Option<Vec<u8>> {
        const SIZE: i32 = 106;
        self.knows(id).then(|| win32::icon_of_app(id, SIZE).ok())?
    }

    fn ask_rates(&self, app: &AppHandle) {
        {
            let mut all = self.all.lock().unwrap();
            let fresh = all.kept.rates.is_some() && now().saturating_sub(all.kept.rates_at) < RATES_LAST;
            if fresh || all.rates_failed.is_some_and(|at| at.elapsed() < RATES_AGAIN) {
                return;
            }
            // Until the answer is here, nobody else asks.
            all.rates_failed = Some(Instant::now());
        }
        let Some(rates) = win32::fetch(RATES).ok().and_then(|answer| read_rates(&answer)) else { return };
        self.change(app, |all| {
            (all.kept.rates, all.kept.rates_at, all.rates_failed) = (Some(rates), now(), None);
        });
        self.save();
    }

    /// What the empty screen shows, as it is now.
    fn look(&self, app: &AppHandle) {
        let apps = win32::start_apps().map(|apps| apps.into_iter().filter(is_app).collect::<Vec<_>>());
        let windows = win32::app_windows().into_iter().map(|window| win32::program_of_window(window.id)).collect::<Vec<_>>();
        let windows_recent = win32::recent_files(RECENT + 5, is_kept);
        let own_folders = win32::own_folders();
        let files = self.all.lock().unwrap().kept.files.clone();
        let latest = latest(&windows_recent, &files).into_iter().filter(|path| is_kept(path)).take(RECENT);
        let recent = latest.map(|path| (path.is_dir(), path)).map(|(folder, path)| item_of(path, folder)).collect();
        self.change(app, |all| {
            if let Ok(apps) = apps {
                all.running = running(&apps, &windows);
                all.apps = apps;
            }
            (all.recent, all.own_folders) = (recent, own_folders);
        });
    }
}

/// The apps the windows belong to, by their identity or else by their program.
fn running(apps: &[StartApp], windows: &[(Option<String>, Option<String>)]) -> Vec<String> {
    let mut ids: Vec<String> = Vec::new();
    for (id, path) in windows {
        let is = |app: &&StartApp| match id {
            Some(id) => app.id == *id,
            None => path.as_deref().is_some_and(|path| app.target.as_deref().is_some_and(|target| target.to_string_lossy().eq_ignore_ascii_case(path))),
        };
        if let Some(app) = apps.iter().find(is).filter(|app| !ids.contains(&app.id)) {
            ids.push(app.id.clone());
        }
    }
    ids
}

/// Keeps the apps and what was opened last, until the app ends.
pub fn follow(app: &AppHandle, wakes: &Receiver<()>) {
    let keeper = app.state::<Keeper>();
    loop {
        keeper.look(app);
        if wakes.recv().is_err() {
            return;
        }
        while wakes.try_recv().is_ok() {}
    }
}

/// Keeps the names of the files until the app ends.
pub fn keep_index(app: &AppHandle) {
    let keeper = app.state::<Keeper>();
    let (tell, told) = channel();
    let disks = win32::disks();
    for disk in disks.clone() {
        let tell = tell.clone();
        thread::spawn(move || {
            win32::follow_names(&disk, |folders| {
                let folders = folders.map(|folders| folders.into_iter().filter(|folder| index::may_have(folder)).collect::<Vec<_>>());
                if folders.as_ref().is_none_or(|folders| !folders.is_empty()) {
                    let _ = tell.send(folders);
                }
            });
        });
    }
    let own = win32::home_folder().unwrap_or_default();
    let kept = fs::read(keeper.folder.join(NAMES)).ok().and_then(|sealed| Index::unpack(&win32::unseal(&sealed)?, own.clone()));
    let never = AtomicBool::new(false);
    if let Some(kept) = kept {
        *keeper.index.write().unwrap() = kept;
        thread::sleep(REST_AT_START);
        read_again(&keeper, &disks, &own);
    } else {
        *keeper.index.write().unwrap() = Index::new(own.clone());
        keeper.change(app, |all| all.reading = Some(0));
        thread::scope(|scope| {
            let reading = scope.spawn(|| index::read_drives(&disks, FIRST_THREADS, &keeper.index, &never, || {}));
            while !reading.is_finished() {
                thread::sleep(TELL_EVERY);
                let count = keeper.index.read().unwrap().len();
                keeper.change(app, |all| all.reading = Some(count));
            }
        });
        keeper.change(app, |all| all.reading = None);
    }
    win32::give_way();
    keeper.save_names();
    let (mut saved, mut read, mut changed) = (Instant::now(), Instant::now(), false);
    // The whole disk has to be read again, once it may.
    let mut whole = false;
    loop {
        let rest = if whole { WHOLE_AGAIN.saturating_sub(read.elapsed()) } else { SAVE_EVERY };
        match told.recv_timeout(rest) {
            Ok(first) => {
                let (since, mut folders) = (Instant::now(), HashSet::new());
                let mut next = Some(first);
                while let Some(some) = next {
                    match some {
                        Some(some) => folders.extend(some),
                        None => whole = true,
                    }
                    next = told.recv_timeout(QUIET).ok().filter(|_| since.elapsed() < LONGEST_WAIT);
                }
                index::renew(&folders, &keeper.index, &never);
                changed = true;
            }
            Err(RecvTimeoutError::Timeout) => {}
            // No disk tells anything.
            Err(RecvTimeoutError::Disconnected) => return,
        }
        if whole && read.elapsed() >= WHOLE_AGAIN {
            read_again(&keeper, &disks, &own);
            (whole, read) = (false, Instant::now());
        }
        if changed && saved.elapsed() >= SAVE_EVERY {
            keeper.save_names();
            (saved, changed) = (Instant::now(), false);
        }
    }
}

/// Reads the whole disk behind everything else. Until it is done, the names of before are searched.
fn read_again(keeper: &Keeper, disks: &[PathBuf], own: &Path) {
    let new = RwLock::new(Index::new(own.into()));
    index::read_drives(disks, LATER_THREADS, &new, &AtomicBool::new(false), win32::give_way);
    *keeper.index.write().unwrap() = new.into_inner().unwrap();
}

impl Keeper {
    fn save_names(&self) {
        let bytes = self.index.read().unwrap().pack();
        if let Err(error) = files::replace_sealed(&self.folder, NAMES, &bytes) {
            eprintln!("the names of the files are not kept: {error}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn start_app(id: &str, name: &str, target: Option<&str>, arguments: &str) -> StartApp {
        StartApp { id: id.into(), name: name.into(), target: target.map(PathBuf::from), arguments: arguments.into() }
    }

    fn all(apps: Vec<StartApp>) -> All {
        All {
            kept: Kept::default(),
            apps,
            running: Vec::new(),
            own_folders: Vec::new(),
            recent: Vec::new(),
            reading: None,
            rates_failed: None,
        }
    }

    #[test]
    fn the_start_menu_has_more_than_apps() {
        let is = |name: &str, target: Option<&str>, arguments: &str| is_app(&start_app("id", name, target, arguments));
        assert!(is("Word", Some("C:\\Office\\WINWORD.EXE"), ""));
        assert!(is("Hesap Makinesi", None, ""));
        assert!(is("Hizmetler", Some("C:\\Windows\\system32\\services.msc"), ""));
        assert!(is("Denetim Masası", Some("::{5399E694}"), ""));
        assert!(!is("Uninstall Node.js", Some("C:\\Windows\\msiexec.exe"), "/x"));
        assert!(!is("Git Release Notes", Some("C:\\Git\\ReleaseNotes.html"), ""));
        assert!(!is("Node.js website", Some("https://nodejs.org/"), ""));
        assert!(!is("Dropbox", Some("C:\\Windows\\explorer.exe"), "https://www.dropbox.com"));
    }

    #[test]
    fn an_app_is_found_by_its_program_and_initials_too() {
        let code = start_app("code", "Visual Studio Code", Some("C:\\VS Code\\Code.exe"), "");
        let word = start_app("word", "Word", Some("C:\\Office\\WINWORD.EXE"), "");
        let rank = |app: &StartApp, typed: &str| rank_of(app, &Wanted::new(typed).unwrap());
        assert_eq!(rank(&code, "visual"), Some(1));
        assert_eq!(rank(&code, "vs code"), Some(2));
        assert_eq!(rank(&code, "vsc"), Some(2));
        assert_eq!(rank(&word, "winw"), Some(2));
        assert_eq!(rank(&word, "inw"), None);
        assert_eq!(rank(&word, "excel"), None);
    }

    #[test]
    fn the_tiles_are_what_is_opened_most_and_then_what_is_open() {
        let mut all = all(["a", "b", "c", "d"].map(|id| start_app(id, id, None, "")).into());
        all.kept.apps = [("b", 1, 5), ("c", 3, 1), ("gone", 9, 9)].map(|(id, count, last)| (id.to_string(), Opened { count, last })).into();
        all.running = vec!["d".into(), "b".into()];
        assert_eq!(all.tiles().iter().map(|app| app.id.as_str()).collect::<Vec<_>>(), ["c", "b", "d"]);
    }

    #[test]
    fn the_windows_tell_which_apps_run() {
        let apps = [start_app("Store!App", "Store", None, ""), start_app("code", "Code", Some("C:\\Code.exe"), "")];
        let windows = [
            (None, Some("c:\\code.exe".into())),
            (Some("Store!App".into()), Some("C:\\WindowsApps\\store.exe".into())),
            (None, Some("C:\\Code.exe".into())),
            (None, Some("C:\\other.exe".into())),
        ];
        assert_eq!(running(&apps, &windows), ["code", "Store!App"]);
    }

    #[test]
    fn a_file_opened_twice_is_there_once_among_the_latest() {
        let windows = [("C:\\a\\One.txt", 5), ("C:\\a\\two.txt", 3)].map(|(path, at)| (PathBuf::from(path), at));
        let own = [("C:\\a\\one.txt", 1), ("C:\\a\\three.txt", 4)].map(|(path, last)| (PathBuf::from(path), Opened { count: 1, last }));
        assert_eq!(latest(&windows, &own.into()), ["C:\\a\\One.txt", "C:\\a\\three.txt", "C:\\a\\two.txt"].map(PathBuf::from));
    }

    #[test]
    fn only_so_many_opened_files_are_remembered() {
        let mut all = all(Vec::new());
        for at in 0..MOST_OPENED {
            all.kept.files.insert(format!("C:\\{at}").into(), Opened { count: 1, last: at as u64 });
        }
        all.remember("C:\\new".into());
        all.remember("C:\\new".into());
        assert_eq!(all.kept.files.len(), MOST_OPENED);
        assert!(!all.kept.files.contains_key(Path::new("C:\\0")));
        assert_eq!(all.kept.files[Path::new("C:\\new")].count, 2);
    }

    #[test]
    fn the_rates_as_the_service_writes_them() {
        let rates = read_rates(r#"{"amount":1.0,"base":"EUR","date":"2026-12-30","rates":{"TRY":50.0,"USD":1.25}}"#).unwrap();
        assert_eq!((rates.date.as_str(), rates.rates["EUR"], rates.rates["USD"]), ("2026-12-30", 1.0, 1.25));
        assert_eq!(read_rates("{}"), None);
        assert_eq!(read_rates(r#"{"date":"2026-12-30","rates":{}}"#), None);
    }

    #[test]
    fn what_the_web_side_asks_for() {
        let read = |text: &str| serde_json::from_str::<Action>(text).unwrap();
        assert_eq!(read(r#"{"do":"power","what":"shut-down"}"#), Action::Power { what: Power::ShutDown });
        assert_eq!(read(r#"{"do":"run-as-administrator","id":"a"}"#), Action::RunAsAdministrator { id: "a".into() });
        assert_eq!(read(r#"{"do":"open","path":"C:\\a.txt"}"#), Action::Open { path: "C:\\a.txt".into() });
    }

    #[test]
    #[ignore = "asks the real service on the internet"]
    fn the_real_rates() {
        let rates = read_rates(&win32::fetch(RATES).unwrap()).unwrap();
        println!("{rates:?}");
        assert!(rates.rates.contains_key("TRY"));
    }
}
