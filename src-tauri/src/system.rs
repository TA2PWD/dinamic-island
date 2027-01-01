//! The System tab: the computer's load, the apps that run and the disk, and what is told of them.
//!
//! `apps.rs` puts the processes together, `space.rs` finds what can be deleted, and `win32.rs` asks Windows; see docs/tabs/system.md.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::mpsc::{Receiver, Sender};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::apps::{App, Reader};
use crate::space::{self, Project};
use crate::win32::{self, Card, Counters};
use crate::{calendar, files, repos, trace};

const FILE: &str = "system.json";
/// What the last scan found, so that it need not be waited for after a start.
const FOUND: &str = "space.json";
/// Between two readings: while the tab is seen, for the notch, while no one looks, and for how the disk fills up.
const SEEN: Duration = Duration::from_secs(1);
const IN_NOTCH: Duration = Duration::from_secs(3);
const UNSEEN: Duration = Duration::from_secs(5);
const SELDOM: Duration = Duration::from_secs(60);
/// The first numbers come after so long: most of them compare two moments.
const FIRST: Duration = Duration::from_millis(300);
/// The line of a card goes back so far, in milliseconds.
const MINUTE: u64 = 60_000;
/// Memory is told as full above this for a minute, and again only after it was under the second one.
const MEMORY_FULL: f64 = 90.0;
const MEMORY_FINE: f64 = 85.0;
/// The disk is told as full under so many bytes.
const DISK_FULL: u64 = 20 * 1024 * 1024 * 1024;
/// Windows says that a window hangs after so long, and the island tells of it after so long. In milliseconds.
const HUNG_AFTER: u64 = 5_000;
const HUNG_TOLD: u64 = 30_000;
/// An app that was asked to close and still has a window after so long did not.
const CLOSES_WITHIN: u64 = 5_000;
/// The lines go back a little further than they show, so that they do not end inside the card while they move.
const LINE_MORE: u64 = 3_000;
/// What was found on the disk is good for so long.
const SCAN_GOOD: u64 = 10 * 60_000;
/// Another graphics card is shown once it is busier by so much, in percent: two that rest would take turns.
const BUSIER: f64 = 10.0;

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |time| time.as_millis() as u64)
}

/// Today, in days since 1 January 1970.
fn today() -> i64 {
    win32::local_minutes().div_euclid(24 * 60)
}

/// The drive Windows is on, such as "C:".
fn drive() -> String {
    std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into())
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Choices {
    /// These three are told of.
    memory: bool,
    disk: bool,
    hung: bool,
    /// The processor and the memory stand in the notch.
    in_notch: bool,
}

impl Default for Choices {
    fn default() -> Self {
        Self { memory: true, disk: true, hung: true, in_notch: false }
    }
}

/// How much of the disk was used on a day.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Used {
    day: i64,
    bytes: u64,
}

/// Kept in the file.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    choices: Choices,
    /// Where this month began, or the first day the island saw.
    start: Option<Used>,
    /// The first reading of the last day there was one.
    last: Option<Used>,
    /// The day the disk was last told as full.
    told: Option<i64>,
}

/// One moment of the four lines, in percent.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
struct Point {
    at: u64,
    processor: f64,
    memory: f64,
    graphics: Option<f64>,
    disk: f64,
}

/// What stands under the percents. In bytes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
struct Now {
    ghz: Option<f64>,
    memory: (u64, u64),
    graphics: Option<(u64, u64)>,
    /// Read and written in a second.
    moving: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
struct Disk {
    drive: String,
    free: u64,
    total: u64,
    /// So much more is used than on that day, in milliseconds since the Unix epoch; less with a minus.
    grown: i64,
    since: i64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
struct ShownProject {
    name: String,
    bytes: u64,
    /// Nothing was done in it for three months.
    old: bool,
}

/// What can be deleted, in bytes.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
struct ShownSpace {
    projects: Vec<ShownProject>,
    temp: u64,
    bin: u64,
}

/// What came of deleting: so much is free now, and so much could not be deleted.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
struct Freed {
    bytes: u64,
    left: u64,
}

/// An app, and what is going on with it.
#[derive(Clone, Debug, PartialEq, Serialize)]
struct ShownApp {
    #[serde(flatten)]
    app: App,
    /// Since when it does not answer, in milliseconds since the Unix epoch.
    frozen: Option<u64>,
    /// It was asked to close.
    asked: bool,
    /// It did not.
    stayed: bool,
}

/// Sent to the web side as `island://system`; the same as in src/system/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Shown {
    points: Vec<Point>,
    now: Option<Now>,
    apps: Vec<ShownApp>,
    disk: Option<Disk>,
    space: Option<ShownSpace>,
    scanning: bool,
    freeing: bool,
    /// So much of what is being deleted is gone by now.
    gone: u64,
    freed: Option<Freed>,
    choices: Choices,
}

/// What the user does.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    /// The tab came into sight, or went out of it.
    Watch { on: bool },
    Choose { choices: Choices },
    /// Asks an app to close, as its own button does.
    Close { app: String },
    /// Ends an app at once; what it has not saved is lost.
    End { app: String },
    /// The user gives an app more time.
    Wait { app: String },
    /// Shows the file of an app in its folder.
    Locate { app: String },
    /// Looks for what can be deleted, if it was not just done.
    Scan,
    /// Deletes the packages of the old projects or of all, old temporary files, and what the Recycle Bin holds.
    Free { modules: bool, temp: bool, bin: bool, all: bool },
    OpenBin,
}

/// Told by the closed island; the same as in src/events/catalogue.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
enum Event {
    /// `most`: the app that uses the most, with its bytes.
    MemoryFull { percent: u8, most: Option<String>, bytes: u64 },
    DiskFull { drive: String, free: u64, freeable: u64 },
    AppHung { app: String, name: String, seconds: u64 },
    /// One the user waited for answers again.
    AppBack { app: String, name: String },
}

// --- The rules ---------------------------------------------------------------------------

/// Tells once that the memory has been full for a minute.
#[derive(Debug, Default)]
struct MemoryAlarm {
    since: Option<u64>,
    told: bool,
}

impl MemoryAlarm {
    fn look(&mut self, percent: f64, now: u64) -> bool {
        if percent < MEMORY_FINE {
            self.told = false;
        }
        if percent <= MEMORY_FULL {
            self.since = None;
            return false;
        }
        let since = *self.since.get_or_insert(now);
        let tells = !self.told && now.saturating_sub(since) >= MINUTE;
        self.told |= tells;
        tells
    }
}

/// An app that does not answer.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Hang {
    name: String,
    since: u64,
    /// When it is told next. `None`: it was, and the user did not ask to be told again.
    tell: Option<u64>,
    /// The user waits, and wants to hear when it is over.
    awaited: bool,
}

/// The apps that do not answer, by their id.
#[derive(Debug, Default)]
struct Hangs(HashMap<String, Hang>);

impl Hangs {
    fn look(&mut self, apps: &[App], now: u64) -> Vec<Event> {
        let mut events = Vec::new();
        self.0.retain(|id, hang| {
            let app = apps.iter().find(|app| app.id == *id);
            if app.is_some_and(|app| app.hung) {
                return true;
            }
            // One that has ended is no news.
            if hang.awaited && app.is_some() {
                events.push(Event::AppBack { app: id.clone(), name: hang.name.clone() });
            }
            false
        });
        for app in apps.iter().filter(|app| app.hung) {
            let new = || Hang { name: app.name.clone(), since: now.saturating_sub(HUNG_AFTER), tell: Some(now - HUNG_AFTER + HUNG_TOLD), awaited: false };
            let hang = self.0.entry(app.id.clone()).or_insert_with(new);
            // One that cannot be closed from here leaves nothing to decide.
            if hang.tell.is_some_and(|at| at <= now) && app.closable {
                hang.tell = None;
                events.push(Event::AppHung { app: app.id.clone(), name: app.name.clone(), seconds: now.saturating_sub(hang.since) / 1000 });
            }
        }
        events
    }

    fn wait(&mut self, id: &str, now: u64) {
        if let Some(hang) = self.0.get_mut(id) {
            (hang.tell, hang.awaited) = (Some(now + MINUTE), true);
        }
    }

    /// The computer slept: nothing has been hanging all that time.
    fn wake(&mut self, now: u64) {
        for hang in self.0.values_mut() {
            hang.since = now.saturating_sub(HUNG_AFTER);
            hang.tell = hang.tell.map(|_| now - HUNG_AFTER + HUNG_TOLD);
        }
    }
}

impl Kept {
    /// Remembers how much is used today, and where the month began.
    fn note(&mut self, day: i64, bytes: u64) {
        let month = |day| {
            let (year, month, _) = calendar::date_of(day);
            (year, month)
        };
        let Some(last) = self.last else {
            (self.start, self.last) = (Some(Used { day, bytes }), Some(Used { day, bytes }));
            return;
        };
        if last.day == day {
            return;
        }
        if month(last.day) != month(day) {
            let (year, month, _) = calendar::date_of(day);
            self.start = Some(Used { day: calendar::days_to(year, month, 1), bytes: last.bytes });
        }
        self.last = Some(Used { day, bytes });
    }

    /// Whether the disk is told as full now; at most once a day.
    fn tells_of_disk(&mut self, day: i64, free: u64) -> bool {
        let tells = self.choices.disk && free < DISK_FULL && self.told != Some(day);
        if tells {
            self.told = Some(day);
        }
        tells
    }
}

/// The counters, and where each one stands in the list.
const COUNTERS: [&str; 8] = [
    r"\Processor Information(_Total)\% Processor Utility",
    r"\Processor Information(_Total)\% Processor Performance",
    r"\Processor Information(_Total)\Processor Frequency",
    r"\PhysicalDisk(*)\% Idle Time",
    r"\PhysicalDisk(_Total)\Disk Bytes/sec",
    r"\GPU Engine(*)\Utilization Percentage",
    r"\GPU Adapter Memory(*)\Dedicated Usage",
    r"\GPU Adapter Memory(*)\Shared Usage",
];
const PROCESSOR: usize = 0;
const PERFORMANCE: usize = 1;
const FREQUENCY: usize = 2;
const IDLE: usize = 3;
const MOVING: usize = 4;
const ENGINES: usize = 5;
const OWN_MEMORY: usize = 6;
const SHARED_MEMORY: usize = 7;

/// The graphics card in the name of a counter such as "pid_12_luid_0x00000000_0x0000D9A2_phys_0_eng_3_engtype_3D".
fn card_in(name: &str) -> Option<(u32, u32)> {
    let mut parts = name.split_once("luid_")?.1.split('_').map(|part| u32::from_str_radix(part.strip_prefix("0x")?, 16).ok());
    Some((parts.next()??, parts.next()??))
}

fn process_in(name: &str) -> Option<u32> {
    name.strip_prefix("pid_")?.split('_').next()?.parse().ok()
}

/// How busy each card is, and how busy each process keeps one. A card is as busy as the busiest of its engines.
fn graphics_of(engines: &[(String, f64)]) -> (HashMap<(u32, u32), f64>, HashMap<u32, f64>) {
    let mut sums = HashMap::<((u32, u32), &str), f64>::new();
    let mut processes = HashMap::<u32, f64>::new();
    for (name, load) in engines {
        let (Some(card), Some(process)) = (card_in(name), process_in(name)) else { continue };
        *sums.entry((card, name.split_once("_phys_").map_or("", |(_, engine)| engine))).or_default() += load;
        let most = processes.entry(process).or_default();
        *most = most.max(*load);
    }
    let mut cards = HashMap::<(u32, u32), f64>::new();
    for ((card, _), load) in sums {
        let most = cards.entry(card).or_default();
        *most = most.max(load.min(100.0));
    }
    (cards, processes)
}

/// The card to show: the one shown before, until another is clearly busier.
fn choose_card<'a>(cards: &'a [Card], loads: &HashMap<(u32, u32), f64>, before: Option<(u32, u32)>) -> Option<&'a Card> {
    let load = |card: &Card| loads.get(&card.id).copied().unwrap_or(0.0);
    let busiest = cards.iter().max_by(|a, b| load(a).total_cmp(&load(b)).then(a.own.cmp(&b.own)))?;
    let shown = cards.iter().find(|card| Some(card.id) == before);
    Some(shown.filter(|shown| load(busiest) < load(shown) + BUSIER).unwrap_or(busiest))
}

/// A card without much memory of its own, one inside the processor, works in the computer's.
fn is_apart(card: &Card) -> bool {
    card.own >= 512 * 1024 * 1024
}

fn percent(part: u64, whole: u64) -> f64 {
    if whole == 0 { 0.0 } else { part as f64 / whole as f64 * 100.0 }
}

// --- What Windows counts -----------------------------------------------------------------

/// Reads the load.
struct Meters {
    counters: Counters,
    cards: Vec<Card>,
    /// The card shown last.
    card: Option<(u32, u32)>,
}

struct Reading {
    point: Point,
    now: Now,
    /// How busy each process keeps a graphics card.
    graphics: HashMap<u32, f64>,
}

impl Meters {
    fn open() -> Option<Self> {
        let counters = Counters::open(&COUNTERS)?;
        counters.collect();
        Some(Self { counters, cards: win32::cards(), card: None })
    }

    fn processor(&self) -> f64 {
        self.counters.value(PROCESSOR).unwrap_or(0.0).clamp(0.0, 100.0)
    }

    fn read(&mut self) -> Reading {
        self.counters.collect();
        let value = |at| self.counters.value(at);
        let memory = win32::memory().unwrap_or_default();
        let ghz = value(PERFORMANCE).zip(value(FREQUENCY)).map(|(performance, frequency)| performance / 100.0 * frequency / 1000.0);
        // With several disks, the busiest one.
        let idle = self.counters.values(IDLE).into_iter().filter(|(name, _)| name != "_Total").map(|(_, idle)| idle).fold(100.0, f64::min);
        let (loads, graphics) = graphics_of(&self.counters.values(ENGINES));
        let card = choose_card(&self.cards, &loads, self.card);
        self.card = card.map(|card| card.id);
        let used = |card: &Card| {
            let (at, total) = if is_apart(card) { (OWN_MEMORY, card.own) } else { (SHARED_MEMORY, card.shared) };
            let used = self.counters.values(at).into_iter().filter(|(name, _)| card_in(name) == Some(card.id)).map(|(_, used)| used).sum::<f64>();
            (used as u64, total)
        };
        Reading {
            point: Point {
                at: now(),
                processor: self.processor(),
                memory: percent(memory.0, memory.1),
                graphics: card.map(|card| loads.get(&card.id).copied().unwrap_or(0.0)),
                disk: (100.0 - idle).clamp(0.0, 100.0),
            },
            now: Now { ghz, memory, graphics: card.map(used), moving: value(MOVING).unwrap_or(0.0) as u64 },
            graphics,
        }
    }
}

// --- The keeper --------------------------------------------------------------------------

/// What wakes the thread that reads.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wake {
    /// The web side has begun to listen.
    Announce,
    /// Something is to be looked at now.
    Look,
}

#[derive(Default)]
struct All {
    kept: Kept,
    /// The web side listens.
    announced: bool,
    watched: bool,
    points: Vec<Point>,
    now: Option<Now>,
    apps: Vec<App>,
    hangs: Hangs,
    /// The apps that were asked to close, and when.
    closing: HashMap<String, u64>,
    stayed: HashSet<String>,
    disk: Option<Disk>,
    space: Option<Space>,
    scanning: bool,
    freeing: bool,
    gone: u64,
    freed: Option<Freed>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Space {
    projects: Vec<Project>,
    temp: u64,
    bin: u64,
    /// When it was looked for, and the same for telling which projects are old.
    at: u64,
    moment: SystemTime,
}

impl Space {
    /// What was found before the app ended; `None` when that is not known. It is only a copy: the next scan writes it anew.
    fn load(folder: &Path) -> Option<Self> {
        let text = fs::read_to_string(folder.join(FOUND)).ok()?;
        let mut space: Self = serde_json::from_str(&text).ok()?;
        space.projects.retain(Project::is_there);
        Some(space)
    }

    fn save(&self, folder: &Path) -> io::Result<()> {
        files::replace(folder, FOUND, &serde_json::to_string(self)?)
    }

    /// It need not be looked for again yet. The clock may have been set back since.
    fn is_good(&self, now: u64) -> bool {
        now.abs_diff(self.at) < SCAN_GOOD
    }

    /// What the Disk screen counts together.
    fn total(&self) -> u64 {
        self.projects.iter().filter(|project| project.is_old(self.moment)).map(|project| project.bytes).sum::<u64>() + self.temp + self.bin
    }
}

impl All {
    fn shown(&self) -> Shown {
        let name = |path: &Path| path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().into_owned();
        let project = |project: &Project, moment| ShownProject { name: name(&project.path), bytes: project.bytes, old: project.is_old(moment) };
        Shown {
            points: self.points.clone(),
            now: self.now,
            apps: self
                .apps
                .iter()
                .map(|app| ShownApp {
                    app: app.clone(),
                    frozen: self.hangs.0.get(&app.id).map(|hang| hang.since),
                    asked: self.closing.contains_key(&app.id),
                    stayed: self.stayed.contains(&app.id),
                })
                .collect(),
            disk: self.disk.clone(),
            space: self.space.as_ref().map(|space| ShownSpace {
                projects: space.projects.iter().map(|one| project(one, space.moment)).collect(),
                temp: space.temp,
                bin: space.bin,
            }),
            scanning: self.scanning,
            freeing: self.freeing,
            gone: self.gone,
            freed: self.freed,
            choices: self.kept.choices.clone(),
        }
    }

    /// The newest reading, with the last minute behind it.
    fn take(&mut self, point: Point, now: Option<Now>) {
        self.points.retain(|one| one.at < point.at && point.at - one.at <= MINUTE + LINE_MORE);
        self.points.push(point);
        self.now = now.or(self.now);
    }

    fn take_apps(&mut self, apps: Vec<App>, at: u64) -> Vec<Event> {
        self.closing.retain(|id, _| apps.iter().any(|app| app.id == *id && app.seen));
        self.stayed.retain(|id| self.closing.contains_key(id));
        self.stayed.extend(self.closing.iter().filter(|(_, asked)| at.saturating_sub(**asked) >= CLOSES_WITHIN).map(|(id, _)| id.clone()));
        let events = self.hangs.look(&apps, at);
        self.apps = apps;
        if self.kept.choices.hung { events } else { Vec::new() }
    }

    fn take_disk(&mut self, day: i64, (free, total): (u64, u64)) {
        let used = total.saturating_sub(free);
        self.kept.note(day, used);
        let start = self.kept.start.unwrap_or(Used { day, bytes: used });
        let grown = used as i64 - start.bytes as i64;
        self.disk = Some(Disk { drive: drive(), free, total, grown, since: start.day * 24 * 60 * MINUTE as i64 });
    }

    /// The app, if the island may close it.
    fn closable(&self, id: &str) -> Option<&App> {
        self.apps.iter().find(|app| app.id == id && app.closable)
    }

    fn rest(&self) -> Duration {
        let choices = &self.kept.choices;
        match () {
            () if self.watched => SEEN,
            () if choices.in_notch => IN_NOTCH,
            () => UNSEEN,
        }
    }
}

fn load(folder: &Path) -> Kept {
    let path = folder.join(FILE);
    let Ok(text) = fs::read_to_string(&path) else { return Kept::default() };
    serde_json::from_str(&text).unwrap_or_else(|error| {
        eprintln!("the file of the System tab could not be read: {error}");
        let _ = fs::rename(&path, folder.join("system.broken.json"));
        Kept::default()
    })
}

pub struct Keeper {
    all: Mutex<All>,
    folder: PathBuf,
    wake: Sender<Wake>,
}

impl Keeper {
    pub fn new(folder: PathBuf, wake: Sender<Wake>) -> Self {
        Self { all: Mutex::new(All { kept: load(&folder), space: Space::load(&folder), ..All::default() }), folder, wake }
    }

    pub fn shown(&self) -> Shown {
        self.all.lock().unwrap().shown()
    }

    pub fn wake(&self, wake: Wake) {
        // Fails only once its thread has ended, and then the app is ending too.
        let _ = self.wake.send(wake);
    }

    /// Changes what is known, keeps it in the file and tells the web side.
    fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut All) -> T) -> T {
        let mut all = self.all.lock().unwrap();
        let (kept, shown) = (all.kept.clone(), all.shown());
        let result = change(&mut all);
        if all.kept != kept {
            let written = serde_json::to_string(&all.kept).map_err(io::Error::from);
            if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                eprintln!("the file of the System tab could not be written: {error}");
            }
        }
        let after = all.shown();
        if after != shown {
            let _ = app.emit("island://system", &after);
        }
        result
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        match action {
            Action::Watch { on } => {
                self.change(app, |all| {
                    all.watched = on;
                    all.freed = None;
                });
                if on {
                    // What was read while no one looked was not told.
                    let _ = app.emit("island://system", &self.shown());
                }
                self.wake(Wake::Look);
            }
            Action::Choose { choices } => {
                self.change(app, |all| all.kept.choices = choices);
                self.wake(Wake::Look);
            }
            Action::Close { app: id } => {
                let windows = self.change(app, |all| {
                    let windows = all.closable(&id)?.windows.clone();
                    all.closing.insert(id, now());
                    Some(windows)
                });
                for window in windows.unwrap_or_default() {
                    win32::close_window(window);
                }
            }
            Action::End { app: id } => {
                let ids = self.all.lock().unwrap().closable(&id).map(|app| app.ids.clone()).unwrap_or_default();
                for (process, started) in ids {
                    win32::end_process(process, started);
                }
                self.wake(Wake::Look);
            }
            Action::Wait { app: id } => self.change(app, |all| {
                all.hangs.wait(&id, now());
                all.closing.remove(&id);
                all.stayed.remove(&id);
            }),
            Action::Locate { app: id } => {
                let path = self.all.lock().unwrap().apps.iter().find(|app| app.id == id).and_then(|app| app.path.clone());
                if let Some(path) = path {
                    win32::show_in_folder(&path);
                }
            }
            Action::Scan => {
                let is_new = self.all.lock().unwrap().space.as_ref().is_some_and(|space| space.is_good(now()));
                if !is_new {
                    let app = app.clone();
                    thread::spawn(move || app.state::<Keeper>().scan(&app));
                } else if let Some(bin) = win32::bin_size(&drive()) {
                    // This one is known at once, and changes more often than the rest.
                    self.change(app, |all| all.space.iter_mut().for_each(|space| space.bin = bin));
                }
            }
            Action::Free { modules, temp, bin, all } => {
                let app = app.clone();
                thread::spawn(move || app.state::<Keeper>().free(&app, modules, temp, bin, all));
            }
            Action::OpenBin => win32::open_bin(),
        }
    }

    /// Looks for what can be deleted. It may take minutes.
    fn scan(&self, app: &AppHandle) {
        if self.change(app, |all| std::mem::replace(&mut all.scanning, true)) {
            return;
        }
        let begun = trace::now_us();
        let moment = SystemTime::now();
        let projects = space::projects(&app.state::<repos::Keeper>().folders());
        let temp = space::temp_folder().map_or(0, |folder| space::old_files(&folder, moment, false));
        let bin = win32::bin_size(&drive()).unwrap_or(0);
        trace::mark("scan", format_args!("{} projects in {} ms", projects.len(), (trace::now_us() - begun) / 1000));
        let space = Space { projects, temp, bin, at: now(), moment };
        if let Err(error) = space.save(&self.folder) {
            eprintln!("what was found on the disk could not be kept: {error}");
        }
        self.change(app, |all| {
            all.space = Some(space);
            all.scanning = false;
        });
    }

    /// Deletes for good what the user has approved: only what the last scan has found, and that the screen has counted.
    fn free(&self, app: &AppHandle, modules: bool, temp: bool, bin: bool, every: bool) {
        let chosen = self.change(app, |all| {
            let space = all.space.as_ref().filter(|_| !all.freeing && !all.scanning)?;
            let is_chosen = |project: &&Project| modules && (every || project.is_old(space.moment));
            let chosen = space.projects.iter().filter(is_chosen).cloned().collect::<Vec<_>>();
            let wanted = chosen.iter().map(|project| project.bytes).sum::<u64>() + if temp { space.temp } else { 0 } + if bin { space.bin } else { 0 };
            let (moment, held) = (space.moment, space.bin);
            (all.freeing, all.gone, all.freed) = (true, 0, None);
            Some((chosen, wanted, moment, held))
        });
        let Some((chosen, wanted, moment, held)) = chosen else { return };
        let folders = app.state::<repos::Keeper>().folders();
        let mut freed = 0;
        // A repo folder may have been taken off the list since.
        for project in chosen.iter().filter(|project| folders.iter().any(|folder| project.path.starts_with(folder))) {
            let results = project.modules.iter().map(|modules| space::delete_modules(modules)).collect::<Vec<_>>();
            for error in results.iter().filter_map(|result| result.as_ref().err()) {
                eprintln!("packages could not be deleted: {error}");
            }
            if results.iter().all(Result::is_ok) {
                freed += project.bytes;
                self.change(app, |all| all.gone = freed);
            }
        }
        if temp && let Some(folder) = space::temp_folder() {
            // What became a day old since the scan was not in the number the user saw.
            freed += space::old_files(&folder, moment, true);
            self.change(app, |all| all.gone = freed);
        }
        // With something in it that the user has not seen in the number, it stays as it is.
        if bin && held > 0 && win32::bin_size(&drive()) == Some(held) {
            match win32::empty_bin(&drive()) {
                Ok(()) => freed += held,
                Err(error) => eprintln!("the Recycle Bin could not be emptied: {error}"),
            }
            self.change(app, |all| all.gone = freed);
        }
        self.scan(app);
        self.change(app, |all| {
            all.freeing = false;
            all.freed = Some(Freed { bytes: freed, left: wanted.saturating_sub(freed) });
            if let Some(room) = win32::room_on(&drive()) {
                all.take_disk(today(), room);
            }
        });
    }

    fn tell(&self, app: &AppHandle, events: Vec<Event>) {
        if self.all.lock().unwrap().announced {
            for event in events {
                let _ = app.emit("island://event", event);
            }
        }
    }

    fn look_at_disk(&self, app: &AppHandle) {
        let Some(room) = win32::room_on(&drive()) else { return };
        let is_full = self.change(app, |all| {
            all.take_disk(today(), room);
            all.announced && all.kept.tells_of_disk(today(), room.0)
        });
        if is_full {
            // How much can be deleted takes a while to find.
            let app = app.clone();
            thread::spawn(move || {
                let keeper = app.state::<Keeper>();
                if !keeper.all.lock().unwrap().space.as_ref().is_some_and(|space| space.is_good(now())) {
                    keeper.scan(&app);
                }
                let freeable = keeper.all.lock().unwrap().space.as_ref().map_or(0, Space::total);
                keeper.tell(&app, vec![Event::DiskFull { drive: drive(), free: room.0, freeable }]);
            });
        }
    }
}

/// Reads the computer until the app ends: often while the tab is seen, else seldom and without the processes, so that the
/// tab opens with the last minute.
pub fn follow(app: &AppHandle, wakes: &Receiver<Wake>) {
    let keeper = app.state::<Keeper>();
    let mut reader = Reader::new();
    // With whether the tab was seen when they were opened: they are opened anew for it, with the graphics cards of now.
    let mut meters: Option<(bool, Meters)> = None;
    let mut read = Instant::now();
    let mut alarm = MemoryAlarm::default();
    let (mut disk_at, mut last) = (0, now());
    loop {
        let (watched, choices) = {
            let all = keeper.all.lock().unwrap();
            (all.watched, all.kept.choices.clone())
        };
        let at = now();
        if at.saturating_sub(last) > SELDOM.as_millis() as u64 + MINUTE / 2 {
            alarm.since = None;
            keeper.all.lock().unwrap().hangs.wake(at);
        }
        last = at;
        if meters.as_ref().is_none_or(|(seen, _)| *seen != watched) {
            meters = Meters::open().map(|meters| (watched, meters));
            if watched {
                reader.read(&HashMap::new());
            }
            read = Instant::now();
        }
        // Being woken right after a reading would compare too short a moment.
        thread::sleep(FIRST.saturating_sub(read.elapsed()));
        let memory = win32::memory().unwrap_or_default();
        let is_hanging = || win32::app_windows().iter().any(|window| window.hung) || !keeper.all.lock().unwrap().hangs.0.is_empty();
        let mut events = Vec::new();
        let reading = meters.as_mut().map(|(_, meters)| meters.read());
        read = Instant::now();
        if let Some(Reading { point, now, graphics }) = reading.as_ref().filter(|_| watched) {
            let apps = reader.read(graphics);
            events = keeper.change(app, |all| {
                all.take(*point, Some(*now));
                all.take_apps(apps, at)
            });
        } else {
            match reading {
                Some(Reading { point, now, .. }) if choices.in_notch => keeper.change(app, |all| all.take(point, Some(now))),
                // Nothing shows it now, so the web side is told once the tab is seen.
                Some(Reading { point, now, .. }) => keeper.all.lock().unwrap().take(point, Some(now)),
                None => {}
            }
            if choices.hung && is_hanging() {
                let apps = reader.read(&HashMap::new());
                events = keeper.change(app, |all| all.take_apps(apps, at));
            }
        }
        if alarm.look(percent(memory.0, memory.1), at) && choices.memory {
            let most = reader.read(&HashMap::new()).into_iter().filter(|app| !app.own).max_by_key(|app| app.memory);
            let (name, bytes) = most.map_or((None, 0), |app| (Some(app.name), app.memory));
            events.push(Event::MemoryFull { percent: percent(memory.0, memory.1) as u8, most: name, bytes });
        }
        keeper.tell(app, events);
        if at.saturating_sub(disk_at) >= SELDOM.as_millis() as u64 {
            disk_at = at;
            keeper.look_at_disk(app);
        }
        let rest = keeper.all.lock().unwrap().rest();
        match wakes.recv_timeout(rest) {
            Ok(Wake::Announce) => {
                let mut all = keeper.all.lock().unwrap();
                // A page that was drawn anew has the island closed.
                (all.announced, all.watched) = (true, false);
                disk_at = 0;
            }
            Ok(Wake::Look) | Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => return,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::apps::Kind;

    const GB: u64 = 1024 * 1024 * 1024;

    fn app(id: &str, hung: bool) -> App {
        App {
            id: id.into(),
            name: id.to_uppercase(),
            kind: Kind::Other,
            tag: None,
            project: None,
            port: None,
            seen: true,
            own: false,
            closable: true,
            processes: 1,
            memory: 0,
            largest: 0,
            moving: 0,
            processor: 0.0,
            graphics: 0.0,
            started: 0,
            path: None,
            hung,
            windows: vec![1],
            ids: vec![(1, 1)],
        }
    }

    #[test]
    fn full_memory_is_told_once_after_a_minute() {
        let mut alarm = MemoryAlarm::default();
        assert!(!alarm.look(95.0, 0));
        assert!(!alarm.look(95.0, 59_000));
        assert!(alarm.look(95.0, 60_000));
        assert!(!alarm.look(95.0, 200_000));
        // It wavers around the mark: that is still the same.
        assert!(!alarm.look(88.0, 210_000));
        assert!(!alarm.look(95.0, 220_000));
        assert!(!alarm.look(95.0, 300_000));
        // It was fine in between.
        assert!(!alarm.look(80.0, 310_000));
        assert!(!alarm.look(95.0, 320_000));
        assert!(alarm.look(95.0, 380_000));
    }

    #[test]
    fn a_short_peak_of_memory_is_no_news() {
        let mut alarm = MemoryAlarm::default();
        alarm.look(95.0, 0);
        alarm.look(50.0, 30_000);
        assert!(!alarm.look(95.0, 65_000));
    }

    #[test]
    fn an_app_that_hangs_is_told_after_half_a_minute() {
        let mut hangs = Hangs::default();
        assert!(hangs.look(&[app("a", true)], 100_000).is_empty());
        assert_eq!(hangs.0["a"].since, 95_000);
        assert!(hangs.look(&[app("a", true)], 124_000).is_empty());
        let told = Event::AppHung { app: "a".into(), name: "A".into(), seconds: 30 };
        assert_eq!(hangs.look(&[app("a", true)], 125_000), [told]);
        assert!(hangs.look(&[app("a", true)], 500_000).is_empty());
        // The user did not wait for it, so its end is no news.
        assert!(hangs.look(&[app("a", false)], 501_000).is_empty());
        assert!(hangs.0.is_empty());
    }

    #[test]
    fn who_waits_is_asked_again_and_hears_when_it_is_over() {
        let mut hangs = Hangs::default();
        hangs.look(&[app("a", true)], 100_000);
        hangs.look(&[app("a", true)], 125_000);
        hangs.wait("a", 130_000);
        assert!(hangs.look(&[app("a", true)], 189_000).is_empty());
        assert_eq!(hangs.look(&[app("a", true)], 190_000), [Event::AppHung { app: "a".into(), name: "A".into(), seconds: 95 }]);
        assert_eq!(hangs.look(&[app("a", false)], 191_000), [Event::AppBack { app: "a".into(), name: "A".into() }]);

        hangs.look(&[app("a", true)], 200_000);
        hangs.wait("a", 201_000);
        assert!(hangs.look(&[], 202_000).is_empty());
    }

    #[test]
    fn an_app_that_cannot_be_closed_is_not_told() {
        let mut hangs = Hangs::default();
        let above = App { closable: false, ..app("a", true) };
        hangs.look(std::slice::from_ref(&above), 100_000);
        assert!(hangs.look(&[above], 200_000).is_empty());
    }

    #[test]
    fn an_app_that_did_not_close_is_noticed() {
        let mut all = All::default();
        all.closing.insert("a".into(), 10_000);
        all.closing.insert("b".into(), 10_000);
        all.take_apps(vec![app("a", false), app("b", false)], 14_000);
        assert!(all.stayed.is_empty());
        // Its window is gone; what goes on behind it is its own business.
        let behind = App { seen: false, ..app("b", false) };
        all.take_apps(vec![app("a", false), behind], 15_000);
        assert_eq!(all.stayed.iter().collect::<Vec<_>>(), ["a"]);
        all.take_apps(vec![], 16_000);
        assert!(all.stayed.is_empty() && all.closing.is_empty());
    }

    #[test]
    fn the_month_begins_where_the_last_one_ended() {
        let day = |month, day| calendar::days_to(2026, month, day);
        let mut kept = Kept::default();
        kept.note(day(11, 20), 100);
        assert_eq!(kept.start, Some(Used { day: day(11, 20), bytes: 100 }));
        kept.note(day(11, 30), 130);
        kept.note(day(11, 30), 999);
        assert_eq!(kept.start, Some(Used { day: day(11, 20), bytes: 100 }));
        kept.note(day(12, 3), 150);
        assert_eq!(kept.start, Some(Used { day: day(12, 1), bytes: 130 }));
        assert_eq!(kept.last, Some(Used { day: day(12, 3), bytes: 150 }));
    }

    #[test]
    fn a_full_disk_is_told_once_a_day() {
        let mut kept = Kept::default();
        assert!(!kept.tells_of_disk(1, 20 * GB));
        assert!(kept.tells_of_disk(1, 20 * GB - 1));
        assert!(!kept.tells_of_disk(1, 5 * GB));
        assert!(kept.tells_of_disk(2, 5 * GB));
        kept.choices.disk = false;
        assert!(!kept.tells_of_disk(3, 5 * GB));
    }

    #[test]
    fn a_card_is_as_busy_as_its_busiest_engine() {
        let engines = [
            ("pid_12_luid_0x00000000_0x0000D9A2_phys_0_eng_0_engtype_3D".to_string(), 20.0),
            ("pid_13_luid_0x00000000_0x0000D9A2_phys_0_eng_0_engtype_3D".to_string(), 15.0),
            ("pid_12_luid_0x00000000_0x0000D9A2_phys_0_eng_3_engtype_VideoDecode".to_string(), 30.0),
            ("pid_12_luid_0x00000001_0x0000000B_phys_0_eng_0_engtype_3D".to_string(), 4.0),
            ("nothing of this kind".to_string(), 90.0),
        ];
        let (cards, processes) = graphics_of(&engines);
        assert_eq!(cards, HashMap::from([((0, 0xD9A2), 35.0), ((1, 11), 4.0)]));
        assert_eq!(processes, HashMap::from([(12, 30.0), (13, 15.0)]));
    }

    #[test]
    fn what_a_scan_found_is_there_after_a_start() {
        let folder = std::env::temp_dir().join(format!("knoll-found-{}", std::process::id()));
        let modules = folder.join("one").join("node_modules");
        fs::create_dir_all(&modules).unwrap();
        let project = |name: &str| Project { path: folder.join(name), modules: vec![folder.join(name).join("node_modules")], bytes: 10, touched: UNIX_EPOCH };
        let space = Space { projects: vec![project("one"), project("gone")], temp: 20, bin: 30, at: 1_000, moment: SystemTime::now() };
        assert_eq!(Space::load(&folder), None);
        space.save(&folder).unwrap();
        // What was deleted meanwhile is not counted.
        assert_eq!(Space::load(&folder), Some(Space { projects: vec![project("one")], ..space.clone() }));
        fs::write(folder.join(FOUND), "{").unwrap();
        assert_eq!(Space::load(&folder), None);
        fs::remove_dir_all(&folder).unwrap();
        assert!(space.is_good(1_000 + SCAN_GOOD - 1) && !space.is_good(1_000 + SCAN_GOOD) && !Space { at: 5 * SCAN_GOOD, ..space }.is_good(1_000));
    }

    #[test]
    fn the_shown_card_changes_only_for_a_clearly_busier_one() {
        let cards = [Card { id: (0, 1), own: 128, shared: 8 * GB }, Card { id: (0, 2), own: 8 * GB, shared: 8 * GB }];
        let choose = |first: f64, second: f64, before| choose_card(&cards, &HashMap::from([((0, 1), first), ((0, 2), second)]), before).unwrap().id;
        assert_eq!(choose(0.0, 0.0, None), (0, 2));
        assert_eq!(choose(9.0, 0.0, Some((0, 2))), (0, 2));
        assert_eq!(choose(11.0, 0.0, Some((0, 2))), (0, 1));
        assert!(choose_card(&[], &HashMap::new(), None).is_none());
        assert!(!is_apart(&cards[0]) && is_apart(&cards[1]));
    }

    #[test]
    fn the_lines_go_back_a_little_more_than_a_minute() {
        let point = |at| Point { at, processor: 0.0, memory: 0.0, graphics: None, disk: 0.0 };
        let mut all = All::default();
        for at in [1_000, 2_000, 61_000, 65_000] {
            all.take(point(at), None);
        }
        assert_eq!(all.points.iter().map(|point| point.at).collect::<Vec<_>>(), [2_000, 61_000, 65_000]);
        // The clock was set back.
        all.take(point(5_000), None);
        assert_eq!(all.points.iter().map(|point| point.at).collect::<Vec<_>>(), [2_000, 5_000]);
    }

    #[test]
    fn choices_of_an_older_file_get_the_first_ones_for_the_rest() {
        let kept: Kept = serde_json::from_str(r#"{"choices":{"disk":false}}"#).unwrap();
        assert_eq!(kept.choices, Choices { memory: true, disk: false, hung: true, in_notch: false });
    }

    #[test]
    fn actions_come_as_the_web_side_sends_them() {
        let read = |text: &str| serde_json::from_str::<Action>(text).unwrap();
        assert_eq!(read(r#"{"do":"free","modules":true,"temp":false,"bin":true,"all":false}"#), Action::Free { modules: true, temp: false, bin: true, all: false });
        assert_eq!(read(r#"{"do":"open-bin"}"#), Action::OpenBin);
        assert_eq!(read(r#"{"do":"end","app":"a"}"#), Action::End { app: "a".into() });
        assert_eq!(serde_json::to_value(Event::AppBack { app: "a".into(), name: "A".into() }).unwrap()["kind"], "app-back");
    }

    #[test]
    fn the_load_is_read_while_no_one_looks_too() {
        let quiet = Choices { memory: false, disk: false, hung: false, in_notch: false };
        let mut all = All { kept: Kept { choices: quiet, ..Kept::default() }, ..All::default() };
        assert_eq!(all.rest(), UNSEEN);
        // The tab opens with the last minute.
        for step in 0..30 {
            let at = step * UNSEEN.as_millis() as u64;
            all.take(Point { at, processor: 0.0, memory: 0.0, graphics: None, disk: 0.0 }, None);
        }
        assert!(all.points.len() as u64 >= MINUTE / UNSEEN.as_millis() as u64);
        all.watched = true;
        assert_eq!(all.rest(), SEEN);
    }

    /// Reads this computer, so it only says what is true of every one.
    #[test]
    fn the_load_of_this_computer_can_be_read() {
        let mut meters = Meters::open().unwrap();
        thread::sleep(FIRST);
        let Reading { point, now, .. } = meters.read();
        assert!(point.memory > 1.0 && now.memory.1 > GB, "{point:?} {now:?}");
        assert!((0.0..=100.0).contains(&point.processor) && (0.0..=100.0).contains(&point.disk));
        assert!(now.ghz.is_none_or(|ghz| (0.1..10.0).contains(&ghz)), "{now:?}");
        assert!(win32::room_on(&drive()).is_some_and(|(free, total)| free < total));
    }
}
