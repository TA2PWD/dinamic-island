//! The devices of sound, the microphone and the volume of every app. `win32.rs` reads and changes them; what is lowered in a
//! meeting, and what is told, is decided here.
//!
//! See docs/tabs/sound.md.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::win32::{self, Audio};
use crate::{files, music};

const FILE: &str = "sound.json";
/// Between two looks: while the tab is seen, else only at who uses the microphone.
const SEEN: Duration = Duration::from_secs(1);
const UNSEEN: Duration = Duration::from_secs(2);
/// Between two looks at the batteries of the devices.
const BATTERIES: Duration = Duration::from_secs(60);
/// Between two levels while the microphone is tried.
const LEVEL: Duration = Duration::from_millis(50);
/// Who uses the microphone for longer than this is in a meeting. In milliseconds, as the next one.
const MEETING_AFTER: u64 = 5_000;
/// An app stays in the list for so long after it fell silent: between two songs it would jump.
const HEARD_FOR: u64 = 10_000;
/// What the other sounds are divided by in a meeting.
const LOWER_BY: f32 = 3.0;
/// Two volumes closer than this are the same.
const SAME: f32 = 0.006;
/// Headphones are told as loud above this, and again only after they were under the second one.
const LOUD: u8 = 80;
const LOUD_FINE: u8 = 75;
/// Draws the pages of other apps, and belongs to the one that started it.
const WEBVIEW: &str = "msedgewebview2.exe";
const BROWSERS: [&str; 9] = ["chrome", "msedge", "firefox", "brave", "opera", "vivaldi", "arc", "zen", "chromium"];
const PLAYERS: [&str; 9] = ["spotify", "applemusic", "itunes", "tidal", "deezer", "vlc", "foobar2000", "aimp", "microsoft.media.player"];

/// A device of sound as Windows tells of it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Endpoint {
    pub id: String,
    /// A microphone, and not where sound goes to.
    pub input: bool,
    /// The one in use.
    pub current: bool,
    /// Such as "Headphones".
    pub description: String,
    /// Such as "Buds".
    pub maker: String,
    /// What it hangs on, such as "BTHENUM".
    pub bus: String,
    /// What it is, as `EndpointFormFactor` of Windows counts them.
    pub form: u32,
    /// The same as in `batteries::Entry`.
    pub container: String,
    pub volume: u8,
    pub muted: bool,
}

/// What one process plays on one device, or listens to.
#[derive(Clone, Debug, PartialEq)]
pub struct Session {
    pub process: u32,
    pub device: String,
    /// The sounds of Windows itself.
    pub system: bool,
    /// It plays or listens now.
    pub active: bool,
    /// From 0 to 1.
    pub volume: f32,
    pub muted: bool,
}

/// Why a microphone cannot be listened to.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Unheard {
    /// Windows keeps apps from the microphone.
    Forbidden,
    Failed,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    Headphones,
    Speaker,
    Monitor,
    Microphone,
}

/// What a device hangs on.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Link {
    Bluetooth,
    Usb,
    Hdmi,
    BuiltIn,
}

/// The same as in src/sound/state.ts, as everything here that is `Serialize`.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Device {
    pub id: String,
    pub input: bool,
    pub current: bool,
    pub name: String,
    pub kind: Kind,
    pub link: Link,
    pub battery: Option<u8>,
    pub volume: u8,
    pub muted: bool,
}

impl Endpoint {
    fn shown(&self, battery: Option<u8>) -> Device {
        let link = match self.bus.to_uppercase().as_str() {
            bus if bus.starts_with("BTH") => Link::Bluetooth,
            "USB" => Link::Usb,
            // A plug for a screen carries sound too: `DigitalAudioDisplayDevice`.
            _ if self.form == 9 => Link::Hdmi,
            _ => Link::BuiltIn,
        };
        // Those that are carried around are known by their own name; the chip inside the computer tells nobody anything.
        let own = matches!(link, Link::Bluetooth | Link::Usb) && !self.maker.is_empty();
        Device {
            id: self.id.clone(),
            input: self.input,
            current: self.current,
            name: if own { &self.maker } else { &self.description }.clone(),
            kind: match self.form {
                _ if self.input => Kind::Microphone,
                // `Headphones`, `Headset` and `Handset`.
                3 | 5 | 6 => Kind::Headphones,
                9 => Kind::Monitor,
                _ => Kind::Speaker,
            },
            link,
            battery,
            volume: self.volume,
            muted: self.muted,
        }
    }
}

/// What becomes of an app in a meeting of another one.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum InMeeting {
    #[default]
    Lower,
    Mute,
    Leave,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Sort {
    Music,
    Browser,
    /// It uses the microphone.
    Meeting,
    Other,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct App {
    pub id: String,
    pub name: String,
    pub sort: Sort,
    /// In percent.
    pub volume: u8,
    pub muted: bool,
    /// It plays now.
    pub playing: bool,
    /// It uses the microphone now.
    pub listening: bool,
    /// The device it was given; `None` while it follows the default one.
    pub device: Option<String>,
    pub in_meeting: InMeeting,
    /// It is no meeting, although it uses the microphone.
    pub no_meeting: bool,
    #[serde(skip)]
    processes: Vec<u32>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Choices {
    pub lower: bool,
    /// The speaker starts muted when headphones disconnect.
    pub quiet_speaker: bool,
    pub warn: bool,
    /// Apps that play nothing are listed too.
    pub silent: bool,
}

impl Default for Choices {
    fn default() -> Self {
        Self { lower: true, quiet_speaker: true, warn: false, silent: false }
    }
}

/// How an app was before a meeting, and what was made of it.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
struct Before {
    volume: f32,
    /// Lowered to this; `None` for one that was muted.
    to: Option<f32>,
}

/// Kept in the file. Windows remembers the volumes of apps, so what was lowered must outlive the island too.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Kept {
    choices: Choices,
    in_meeting: BTreeMap<String, InMeeting>,
    no_meeting: Vec<String>,
    lowered: BTreeMap<String, Before>,
    /// The microphones the island muted; `None` while the microphone is on.
    muted: Option<Vec<String>>,
    /// The speaker that was muted because headphones went.
    quiet: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    devices: Vec<Device>,
    apps: Vec<App>,
    /// The names of those that use the microphone.
    listeners: Vec<String>,
    mic_off: bool,
    /// Other sounds are lowered now.
    lowered: bool,
    /// Headphones went, and the speaker is still muted for it.
    unplugged: bool,
    trying: Trying,
    choices: Choices,
}

/// The try of the microphone.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Trying {
    #[default]
    No,
    Yes,
    Forbidden,
    Failed,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    /// The tab is seen.
    Watch { on: bool },
    Choose { choices: Choices },
    TurnDevice { device: String, volume: u8 },
    MuteDevice { device: String, on: bool },
    TurnApp { app: String, volume: u8 },
    MuteApp { app: String, on: bool },
    /// In every app at once.
    Microphone { on: bool },
    Use { device: String },
    /// Without a device, the app follows the default one again.
    Give { app: String, device: Option<String> },
    InMeeting { app: String, becomes: InMeeting },
    NoMeeting { app: String, on: bool },
    /// The volumes from before the meeting, although it goes on.
    Restore,
    Try { on: bool },
    /// The settings of Windows.
    OpenSound,
    OpenPrivacy,
}

/// Sent to the web side as `island://event`; see `IslandEvent` in src/events/catalogue.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Event {
    /// `percent`: how loud it is; `None` while it is muted.
    SoundOutput { name: String, device: Kind, percent: Option<u8> },
    MicrophoneOn { app: String },
    MicrophoneOff,
    /// `device`: what it is known by, to turn it down.
    HeadphonesLoud { device: String, percent: u8 },
}

/// What is to be done to an app.
#[derive(Clone, Debug, PartialEq)]
struct Turn {
    app: String,
    volume: Option<f32>,
    mute: Option<bool>,
}

/// An app as it plays now, for the rules of a meeting.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Playing<'a> {
    app: &'a str,
    volume: f32,
    muted: bool,
}

/// Who uses the microphone, and since when.
#[derive(Default)]
struct Meeting {
    since: HashMap<String, u64>,
    /// The user wanted the old volumes back; until the next meeting nothing is lowered.
    given_up: bool,
}

impl Meeting {
    /// `listening`: the apps that use the microphone now. Whether there is a meeting.
    fn look(&mut self, listening: &[String], kept: &Kept, now: u64) -> bool {
        self.since.retain(|app, _| listening.contains(app));
        for app in listening {
            self.since.entry(app.clone()).or_insert(now);
        }
        let is_on = self.since.iter().any(|(app, since)| !kept.no_meeting.contains(app) && now.saturating_sub(*since) >= MEETING_AFTER);
        if !is_on {
            self.given_up = false;
        }
        is_on && kept.choices.lower && !self.given_up
    }

    /// Lowers what is not lowered yet, or brings back what still is as it was made.
    fn turns(&self, is_on: bool, playing: &[Playing], kept: &mut Kept) -> Vec<Turn> {
        let mut turns = Vec::new();
        for one in playing {
            let turn = |volume, mute| Turn { app: one.app.into(), volume, mute };
            if is_on {
                // What talks in the meeting stays as loud as it is, and one that is muted cannot get quieter.
                if self.since.contains_key(one.app) || one.muted || kept.lowered.contains_key(one.app) {
                    continue;
                }
                let to = match kept.in_meeting.get(one.app).copied().unwrap_or_default() {
                    InMeeting::Leave => continue,
                    InMeeting::Lower => Some(one.volume / LOWER_BY),
                    InMeeting::Mute => None,
                };
                kept.lowered.insert(one.app.into(), Before { volume: one.volume, to });
                turns.push(turn(to, to.is_none().then_some(true)));
            } else if let Some(before) = kept.lowered.remove(one.app) {
                match before.to {
                    // The user has turned it meanwhile, and that counts.
                    Some(to) if (one.volume - to).abs() > SAME => {}
                    Some(_) => turns.push(turn(Some(before.volume), None)),
                    None if one.muted => turns.push(turn(None, Some(false))),
                    None => {}
                }
            }
        }
        turns
    }
}

/// Tells once that headphones are loud.
#[derive(Default)]
struct Loudness {
    /// The device it was told of.
    told: Option<String>,
}

impl Loudness {
    fn look(&mut self, device: Option<&Device>) -> Option<u8> {
        let device = device.filter(|device| device.kind == Kind::Headphones && !device.muted)?;
        if device.volume <= LOUD_FINE && self.told.as_ref() == Some(&device.id) {
            self.told = None;
        }
        (device.volume > LOUD && self.told.as_ref() != Some(&device.id)).then(|| {
            self.told = Some(device.id.clone());
            device.volume
        })
    }
}

/// Which program a process belongs to, remembered: asking is slower than the rest.
#[derive(Default)]
struct Programs {
    known: HashMap<u32, Option<(String, String)>>,
}

impl Programs {
    /// Its id and its name. `None` for one that is not known, such as Windows itself.
    fn of(&mut self, process: u32) -> Option<(String, String)> {
        self.known.entry(process).or_insert_with(|| program(process)).clone()
    }

    /// The numbers of those that have ended are given to others.
    fn keep(&mut self, there: &HashSet<u32>) {
        self.known.retain(|process, _| there.contains(process));
    }
}

fn file_of(path: &str) -> &str {
    path.rsplit('\\').next().unwrap_or(path)
}

fn stem(path: &str) -> String {
    let file = file_of(path).to_lowercase();
    file.strip_suffix(".exe").map(str::to_string).unwrap_or(file)
}

fn program(process: u32) -> Option<(String, String)> {
    let mut path = win32::program_file(process)?;
    if file_of(&path).eq_ignore_ascii_case(WEBVIEW) {
        let all = win32::processes();
        let mut at = process;
        // Never more steps than there are processes.
        for _ in 0..all.len() {
            let Some(one) = all.iter().find(|one| one.id == at) else { break };
            if !one.name.eq_ignore_ascii_case(WEBVIEW) {
                path = win32::program_file(at).unwrap_or(path);
                break;
            }
            at = one.parent;
        }
    }
    let name = win32::description(&path).unwrap_or_else(|| file_of(&path).trim_end_matches(".exe").to_string());
    Some((path.to_lowercase(), name))
}

fn sort_of(id: &str, listening: bool) -> Sort {
    let stem = stem(id);
    match () {
        () if listening => Sort::Meeting,
        () if PLAYERS.contains(&stem.as_str()) => Sort::Music,
        () if BROWSERS.contains(&stem.as_str()) => Sort::Browser,
        () => Sort::Other,
    }
}

#[derive(Default)]
struct All {
    kept: Kept,
    announced: bool,
    watched: bool,
    devices: Vec<Device>,
    apps: Vec<App>,
    /// Those that use the microphone: their ids and names.
    listeners: Vec<(String, String)>,
    lowered: bool,
    trying: Trying,
}

impl All {
    fn shown(&self) -> Shown {
        Shown {
            devices: self.devices.clone(),
            apps: self.apps.clone(),
            listeners: self.listeners.iter().map(|(_, name)| name.clone()).collect(),
            mic_off: self.kept.muted.is_some(),
            lowered: self.lowered,
            unplugged: self.kept.quiet.is_some(),
            trying: self.trying,
            choices: self.kept.choices.clone(),
        }
    }

    fn current(&self, input: bool) -> Option<&Device> {
        self.devices.iter().find(|device| device.input == input && device.current)
    }
}

pub enum Wake {
    /// The web side has begun to listen.
    Announce,
    /// A device came, went, or became the default one.
    Devices,
    /// The shortcut of the microphone.
    Shortcut,
    Do(Action),
}

pub struct Keeper {
    all: Mutex<All>,
    folder: PathBuf,
    wake: Sender<Wake>,
    /// The number of the last try of the microphone; an older one ends by itself.
    tries: Arc<AtomicU64>,
}

fn load(folder: &Path) -> Kept {
    fs::read_to_string(folder.join(FILE)).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |time| time.as_millis() as u64)
}

impl Keeper {
    pub fn new(folder: PathBuf, wake: Sender<Wake>) -> Self {
        Self { all: Mutex::new(All { kept: load(&folder), ..All::default() }), folder, wake, tries: Arc::default() }
    }

    pub fn shown(&self) -> Shown {
        self.all.lock().unwrap().shown()
    }

    pub fn wake(&self, wake: Wake) {
        // Fails only once its thread has ended, and then the app is ending too.
        let _ = self.wake.send(wake);
    }

    pub fn act(&self, action: Action) {
        self.wake(Wake::Do(action));
    }

    /// Changes what is known, keeps it in the file and tells the web side.
    fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut All) -> T) -> T {
        let mut all = self.all.lock().unwrap();
        let (kept, shown) = (all.kept.clone(), all.shown());
        let result = change(&mut all);
        if all.kept != kept {
            let written = serde_json::to_string(&all.kept).map_err(io::Error::from);
            if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                eprintln!("the file of the Sound tab could not be written: {error}");
            }
        }
        let after = all.shown();
        if after != shown {
            let _ = app.emit("island://sound", &after);
        }
        result
    }

    fn tell(&self, app: &AppHandle, event: Event) {
        if self.all.lock().unwrap().announced {
            let _ = app.emit("island://event", event);
        }
    }

    /// Listens to the microphone in use on a thread of its own, until it is told to end.
    fn try_microphone(&self, app: &AppHandle, on: bool) {
        let turn = self.tries.fetch_add(1, Ordering::Relaxed) + 1;
        self.change(app, |all| all.trying = if on { Trying::Yes } else { Trying::No });
        let Some(id) = self.all.lock().unwrap().current(true).map(|device| device.id.clone()) else {
            return self.change(app, |all| all.trying = if on { Trying::Failed } else { Trying::No });
        };
        if !on {
            return;
        }
        let (app, tries) = (app.clone(), self.tries.clone());
        thread::spawn(move || {
            let result = Audio::new(|| {}).ok_or(Unheard::Failed).and_then(|audio| {
                let listening = audio.listen(&id)?;
                while tries.load(Ordering::Relaxed) == turn {
                    let _ = app.emit("island://sound-level", listening.level().ok_or(Unheard::Failed)?);
                    thread::sleep(LEVEL);
                }
                Ok(())
            });
            if let Err(why) = result && tries.load(Ordering::Relaxed) == turn {
                let trying = if why == Unheard::Forbidden { Trying::Forbidden } else { Trying::Failed };
                app.state::<Keeper>().change(&app, |all| all.trying = trying);
            }
        });
    }
}

/// What the thread that reads the sound remembers between two looks.
struct Ear {
    audio: Audio,
    programs: Programs,
    meeting: Meeting,
    loudness: Loudness,
    /// When each app was heard last.
    heard: HashMap<String, u64>,
    /// The order of the rows: they do not jump.
    order: Vec<String>,
    batteries: (Option<Instant>, Vec<(String, u8)>),
}

impl Ear {
    fn devices(&mut self) -> Vec<Device> {
        let endpoints = self.audio.endpoints();
        if endpoints.iter().any(|one| one.bus.to_uppercase().starts_with("BTH")) && self.batteries.0.is_none_or(|at| at.elapsed() > BATTERIES) {
            let entries = win32::bluetooth_entries();
            let charges = entries.iter().filter_map(|entry| Some((entry.container.clone(), entry.percent?.min(100))));
            self.batteries = (Some(Instant::now()), charges.filter(|(container, _)| !container.is_empty()).collect());
        }
        let battery = |one: &Endpoint| self.batteries.1.iter().find(|(container, _)| *container == one.container).map(|(_, percent)| *percent);
        endpoints.iter().map(|one| one.shown(battery(one))).collect()
    }

    /// Those that use the microphone now, without the island itself, which may only try it.
    fn listeners(&mut self) -> Vec<(String, String)> {
        let own = std::process::id();
        let mut found = Vec::new();
        for session in self.audio.sessions(true).into_iter().filter(|session| session.active && !session.system && session.process != own) {
            if let Some(program) = self.programs.of(session.process) && !found.contains(&program) {
                found.push(program);
            }
        }
        found
    }

    fn apps(&mut self, kept: &Kept, listeners: &[(String, String)], at: u64) -> Vec<App> {
        let sessions = self.audio.sessions(false);
        self.programs.keep(&sessions.iter().map(|session| session.process).collect());
        let mut apps = Vec::<App>::new();
        for session in sessions.iter().filter(|session| !session.system) {
            let Some((id, name)) = self.programs.of(session.process) else { continue };
            let app = match apps.iter_mut().position(|app| app.id == id) {
                Some(at) => &mut apps[at],
                None => {
                    let listening = listeners.iter().any(|(one, _)| *one == id);
                    apps.push(App {
                        sort: sort_of(&id, listening),
                        volume: 0,
                        muted: true,
                        playing: false,
                        listening,
                        device: self.audio.device_of(session.process),
                        in_meeting: kept.in_meeting.get(&id).copied().unwrap_or_default(),
                        no_meeting: kept.no_meeting.contains(&id),
                        processes: Vec::new(),
                        id,
                        name,
                    });
                    apps.last_mut().expect("it was just put there")
                }
            };
            // Of several, the loudest counts, and it is only muted when all of them are.
            app.volume = app.volume.max((session.volume * 100.0).round() as u8);
            app.muted &= session.muted;
            app.playing |= session.active;
            if !app.processes.contains(&session.process) {
                app.processes.push(session.process);
            }
        }
        for app in apps.iter().filter(|app| app.playing || app.listening) {
            self.heard.insert(app.id.clone(), at);
        }
        self.heard.retain(|_, last| at.saturating_sub(*last) <= HEARD_FOR);
        apps.retain(|app| kept.choices.silent || self.heard.contains_key(&app.id));
        self.order.retain(|id| apps.iter().any(|app| app.id == *id));
        for app in &apps {
            if !self.order.contains(&app.id) {
                self.order.push(app.id.clone());
            }
        }
        // Who talks in a meeting comes first.
        apps.sort_by_key(|app| (!app.listening, self.order.iter().position(|id| *id == app.id)));
        apps
    }
}

/// Follows the sound until the app ends: everything while the tab is seen, else who uses the microphone.
pub fn follow(app: &AppHandle, wakes: &Receiver<Wake>) {
    let keeper = app.state::<Keeper>();
    let wake = Mutex::new(keeper.wake.clone());
    let told = move || {
        let _ = wake.lock().unwrap().send(Wake::Devices);
    };
    let Some(audio) = Audio::new(told) else { return eprintln!("Windows does not tell of its sound") };
    let mut ear = Ear {
        audio,
        programs: Programs::default(),
        meeting: Meeting::default(),
        loudness: Loudness::default(),
        heard: HashMap::new(),
        order: Vec::new(),
        batteries: (None, Vec::new()),
    };
    let (mut next, mut stale) = (Instant::now(), true);
    loop {
        let now = Instant::now();
        if now >= next {
            look(app, &keeper, &mut ear, std::mem::take(&mut stale));
            next = Instant::now() + if keeper.all.lock().unwrap().watched { SEEN } else { UNSEEN };
        }
        match wakes.recv_timeout(next.saturating_duration_since(Instant::now())) {
            Ok(Wake::Announce) => {
                let mut all = keeper.all.lock().unwrap();
                // A page that was drawn anew has the island closed.
                (all.announced, all.watched) = (true, false);
            }
            Ok(Wake::Devices) => (next, stale) = (Instant::now(), true),
            Ok(Wake::Shortcut) => {
                let is_off = keeper.all.lock().unwrap().kept.muted.is_some();
                act(app, &keeper, &mut ear, Action::Microphone { on: is_off });
            }
            // A drag of a volume comes many times a second, and shows at once without a look at everything.
            Ok(Wake::Do(action)) => {
                if act(app, &keeper, &mut ear, action) {
                    (next, stale) = (Instant::now(), true);
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
    }
}

fn look(app: &AppHandle, keeper: &Keeper, ear: &mut Ear, stale: bool) {
    let at = now();
    let (watched, warns, kept) = {
        let all = keeper.all.lock().unwrap();
        (all.watched, all.kept.choices.warn, all.kept.clone())
    };
    if stale || watched || warns {
        let devices = ear.devices();
        take_devices(app, keeper, ear, devices);
    }
    let listeners = ear.listeners();
    let ids = listeners.iter().map(|(id, _)| id.clone()).collect::<Vec<_>>();
    let is_on = ear.meeting.look(&ids, &kept, at);
    let is_new = {
        let before = keeper.all.lock().unwrap().listeners.is_empty();
        before.then(|| listeners.first().map(|(_, name)| name.clone())).flatten()
    };
    let apps = (watched || is_on || !kept.lowered.is_empty()).then(|| ear.apps(&kept, &listeners, at));
    let turns = keeper.change(app, |all| {
        all.listeners = listeners;
        all.lowered = is_on;
        let Some(apps) = apps else { return Vec::new() };
        all.apps = apps;
        let playing = all.apps.iter().map(|app| Playing { app: &app.id, volume: f32::from(app.volume) / 100.0, muted: app.muted }).collect::<Vec<_>>();
        let turns = ear.meeting.turns(is_on, &playing, &mut all.kept);
        turns.into_iter().filter_map(|turn| turned(all, &turn).map(|processes| (processes, turn))).collect()
    });
    for (processes, turn) in turns {
        ear.audio.turn_sessions(&processes, turn.volume, turn.mute);
    }
    if let Some(name) = is_new {
        keeper.tell(app, Event::MicrophoneOn { app: name });
    }
}

/// Writes down what is about to be done to an app, and gives the processes it is done to.
fn turned(all: &mut All, turn: &Turn) -> Option<Vec<u32>> {
    let app = all.apps.iter_mut().find(|app| app.id == turn.app)?;
    if let Some(volume) = turn.volume {
        app.volume = (volume * 100.0).round() as u8;
    }
    app.muted = turn.mute.unwrap_or(app.muted);
    Some(app.processes.clone())
}

/// What follows from the devices there are now.
#[derive(Debug, Default, PartialEq)]
struct Follows {
    /// Are muted, or not any more.
    mute: Vec<(String, bool)>,
    /// Headphones went.
    pause: bool,
    /// Sound goes to another device than before.
    told: bool,
}

fn follows(before: &[Device], after: &[Device], kept: &mut Kept) -> Follows {
    let mut follows = Follows::default();
    let output = |devices: &[Device]| devices.iter().find(|device| !device.input && device.current).cloned();
    let (was, is) = (output(before), output(after));
    // The first look has nothing to compare with.
    if let (Some(was), Some(is)) = (&was, &is) && was.id != is.id {
        follows.told = true;
        let went = !after.iter().any(|device| device.id == was.id);
        if went && was.kind == Kind::Headphones && is.kind != Kind::Headphones {
            follows.pause = true;
            if kept.choices.quiet_speaker && !is.muted {
                follows.mute.push((is.id.clone(), true));
                kept.quiet = Some(is.id.clone());
            }
        }
    }
    if let Some(quiet) = kept.quiet.clone() && !follows.mute.iter().any(|(id, _)| *id == quiet) {
        match after.iter().find(|device| device.id == quiet) {
            // The user turned it on somewhere else.
            Some(device) if !device.muted => kept.quiet = None,
            // Sound goes elsewhere again, and the speaker is as it was found.
            Some(device) if !device.current => {
                follows.mute.push((device.id.clone(), false));
                kept.quiet = None;
            }
            _ => {}
        }
    }
    if let Some(muted) = &mut kept.muted {
        let inputs = after.iter().filter(|device| device.input).collect::<Vec<_>>();
        if inputs.iter().any(|device| device.current && !device.muted && before.iter().any(|one| one.id == device.id)) {
            // Turned on in Windows itself.
            follows.mute.extend(inputs.iter().filter(|device| device.muted && muted.contains(&device.id)).map(|device| (device.id.clone(), false)));
            kept.muted = None;
        } else {
            // One that came meanwhile is off too.
            for device in inputs.iter().filter(|device| !device.muted) {
                follows.mute.push((device.id.clone(), true));
                if !muted.contains(&device.id) {
                    muted.push(device.id.clone());
                }
            }
        }
    }
    follows
}

fn take_devices(app: &AppHandle, keeper: &Keeper, ear: &mut Ear, devices: Vec<Device>) {
    let (follows, output, warns) = keeper.change(app, |all| {
        let follows = follows(&all.devices, &devices, &mut all.kept);
        all.devices = devices;
        for device in &mut all.devices {
            if let Some((_, on)) = follows.mute.iter().find(|(id, _)| *id == device.id) {
                device.muted = *on;
            }
        }
        (follows, all.current(false).cloned(), all.kept.choices.warn)
    });
    for (id, on) in &follows.mute {
        ear.audio.turn_device(id, None, Some(*on));
    }
    if follows.pause {
        app.state::<music::Keeper>().act(app, music::Action::Command(music::Command::Pause));
    }
    if let Some(output) = output.as_ref().filter(|_| follows.told) {
        keeper.tell(app, Event::SoundOutput { name: output.name.clone(), device: output.kind, percent: (!output.muted).then_some(output.volume) });
    }
    if let Some(output) = output.filter(|_| warns) && let Some(percent) = ear.loudness.look(Some(&output)) {
        keeper.tell(app, Event::HeadphonesLoud { device: output.id, percent });
    }
}

/// Does what the user asked for. Whether everything is to be read again at once.
fn act(app: &AppHandle, keeper: &Keeper, ear: &mut Ear, action: Action) -> bool {
    let turn_app = |turn: Turn, ear: &Ear| {
        if let Some(processes) = keeper.change(app, |all| turned(all, &turn)) {
            ear.audio.turn_sessions(&processes, turn.volume, turn.mute);
        }
    };
    match action {
        Action::Watch { on } => {
            keeper.change(app, |all| all.watched = on);
            if !on {
                keeper.try_microphone(app, false);
            }
            on
        }
        Action::Choose { choices } => {
            keeper.change(app, |all| all.kept.choices = choices);
            true
        }
        Action::TurnDevice { device, volume } => {
            let volume = volume.min(100);
            // Turning it up is a wish to hear it.
            let mute = keeper.change(app, |all| {
                let is_off = all.kept.muted.is_some();
                let one = all.devices.iter_mut().find(|one| one.id == device)?;
                one.volume = volume;
                (one.muted && volume > 0 && !(one.input && is_off)).then(|| one.muted = false).map(|()| false)
            });
            ear.audio.turn_device(&device, Some(volume), mute);
            false
        }
        Action::MuteDevice { device, on } => {
            keeper.change(app, |all| all.devices.iter_mut().filter(|one| one.id == device).for_each(|one| one.muted = on));
            ear.audio.turn_device(&device, None, Some(on));
            true
        }
        Action::TurnApp { app, volume } => {
            // As with a device.
            let is_muted = keeper.all.lock().unwrap().apps.iter().any(|one| one.id == app && one.muted);
            turn_app(Turn { app, volume: Some(f32::from(volume.min(100)) / 100.0), mute: (is_muted && volume > 0).then_some(false) }, ear);
            false
        }
        Action::MuteApp { app, on } => {
            turn_app(Turn { app, volume: None, mute: Some(on) }, ear);
            false
        }
        Action::Microphone { on } => {
            let ids = keeper.change(app, |all| {
                let inputs = all.devices.iter_mut().filter(|device| device.input);
                // Those that were off before stay off.
                let ids = match (on, all.kept.muted.take()) {
                    (true, muted) => muted.unwrap_or_default(),
                    (false, Some(muted)) => muted,
                    (false, None) => inputs.filter(|device| !device.muted).map(|device| device.id.clone()).collect(),
                };
                all.kept.muted = (!on).then(|| ids.clone());
                all.devices.iter_mut().filter(|device| ids.contains(&device.id)).for_each(|device| device.muted = !on);
                ids
            });
            for id in ids {
                ear.audio.turn_device(&id, None, Some(!on));
            }
            if !on {
                keeper.tell(app, Event::MicrophoneOff);
            }
            true
        }
        Action::Use { device } => {
            if let Err(error) = ear.audio.make_default(&device) {
                eprintln!("Windows did not change the device of sound: {error}");
                win32::open_settings("sound");
            }
            true
        }
        Action::Give { app: id, device } => {
            let processes = keeper.all.lock().unwrap().apps.iter().find(|app| app.id == id).map(|app| app.processes.clone()).unwrap_or_default();
            let given = processes.iter().try_for_each(|process| ear.audio.give_device(*process, device.as_deref()));
            if let Err(error) = given {
                eprintln!("Windows did not give the app another device: {error}");
                win32::open_settings("apps-volume");
            }
            true
        }
        Action::InMeeting { app: id, becomes } => {
            keeper.change(app, |all| {
                all.apps.iter_mut().filter(|app| app.id == id).for_each(|app| app.in_meeting = becomes);
                all.kept.in_meeting.insert(id, becomes);
                all.kept.in_meeting.retain(|_, becomes| *becomes != InMeeting::default());
            });
            true
        }
        Action::NoMeeting { app: id, on } => {
            keeper.change(app, |all| {
                all.kept.no_meeting.retain(|one| *one != id);
                if on {
                    all.kept.no_meeting.push(id);
                }
            });
            true
        }
        Action::Restore => {
            ear.meeting.given_up = true;
            true
        }
        Action::Try { on } => {
            keeper.try_microphone(app, on);
            false
        }
        Action::OpenSound => {
            win32::open_settings("sound");
            false
        }
        Action::OpenPrivacy => {
            win32::open_settings("privacy-microphone");
            false
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn device(id: &str, kind: Kind, current: bool) -> Device {
        Device { id: id.into(), input: kind == Kind::Microphone, current, name: id.into(), kind, link: Link::BuiltIn, battery: None, volume: 50, muted: false }
    }

    fn playing(app: &str, volume: f32) -> Playing<'_> {
        Playing { app, volume, muted: false }
    }

    fn ids(names: &[&str]) -> Vec<String> {
        names.iter().map(|name| name.to_string()).collect()
    }

    #[test]
    fn a_device_is_named_as_a_person_knows_it() {
        let endpoint = |bus: &str, form, description: &str, maker: &str| Endpoint { bus: bus.into(), form, description: description.into(), maker: maker.into(), ..Endpoint::default() }.shown(None);
        let buds = endpoint("BTHENUM", 3, "Headphones", "Buds");
        assert_eq!((buds.name.as_str(), buds.kind, buds.link), ("Buds", Kind::Headphones, Link::Bluetooth));
        let speaker = endpoint("HDAUDIO", 1, "Speakers", "Realtek(R) Audio");
        assert_eq!((speaker.name.as_str(), speaker.kind, speaker.link), ("Speakers", Kind::Speaker, Link::BuiltIn));
        let screen = endpoint("HDAUDIO", 9, "C24F390", "NVIDIA High Definition Audio");
        assert_eq!((screen.name.as_str(), screen.kind, screen.link), ("C24F390", Kind::Monitor, Link::Hdmi));
    }

    #[test]
    fn a_short_use_of_the_microphone_is_no_meeting() {
        let (mut meeting, kept) = (Meeting::default(), Kept::default());
        assert!(!meeting.look(&ids(&["call"]), &kept, 0));
        assert!(!meeting.look(&[], &kept, 4_000));
        assert!(!meeting.look(&ids(&["call"]), &kept, 6_000));
        assert!(meeting.look(&ids(&["call"]), &kept, 11_000));
        assert!(!meeting.look(&[], &kept, 12_000));
    }

    #[test]
    fn an_app_that_is_no_meeting_lowers_nothing() {
        let (mut meeting, kept) = (Meeting::default(), Kept { no_meeting: ids(&["game"]), ..Kept::default() });
        meeting.look(&ids(&["game"]), &kept, 0);
        assert!(!meeting.look(&ids(&["game"]), &kept, 60_000));
        let off = Kept { choices: Choices { lower: false, ..Choices::default() }, ..Kept::default() };
        assert!(!meeting.look(&ids(&["game"]), &off, 60_000));
    }

    #[test]
    fn others_are_lowered_and_come_back() {
        let mut kept = Kept { in_meeting: BTreeMap::from([("radio".into(), InMeeting::Mute), ("reader".into(), InMeeting::Leave)]), ..Kept::default() };
        let mut meeting = Meeting::default();
        meeting.look(&ids(&["call"]), &kept, 0);
        let all = [playing("call", 1.0), playing("music", 0.6), playing("radio", 0.5), playing("reader", 0.5), Playing { muted: true, ..playing("chat", 0.3) }];
        let turns = meeting.turns(true, &all, &mut kept);
        assert_eq!(turns.iter().map(|turn| (turn.app.as_str(), turn.mute)).collect::<Vec<_>>(), [("music", None), ("radio", Some(true))]);
        assert!((turns[0].volume.unwrap() - 0.2).abs() < SAME);
        // Only once.
        assert_eq!(meeting.turns(true, &[playing("music", 0.2)], &mut kept), []);
        let back = meeting.turns(false, &[playing("music", 0.2), Playing { muted: true, ..playing("radio", 0.5) }], &mut kept);
        assert_eq!(back, [Turn { app: "music".into(), volume: Some(0.6), mute: None }, Turn { app: "radio".into(), volume: None, mute: Some(false) }]);
        assert!(kept.lowered.is_empty());
    }

    #[test]
    fn what_the_user_turned_in_a_meeting_stays() {
        let (meeting, mut kept) = (Meeting::default(), Kept::default());
        meeting.turns(true, &[playing("music", 0.6)], &mut kept);
        assert_eq!(meeting.turns(false, &[playing("music", 0.4)], &mut kept), []);
        assert!(kept.lowered.is_empty());
    }

    #[test]
    fn an_app_that_left_during_the_meeting_comes_back_when_it_is_seen_again() {
        let (meeting, mut kept) = (Meeting::default(), Kept::default());
        meeting.turns(true, &[playing("music", 0.6)], &mut kept);
        assert_eq!(meeting.turns(false, &[], &mut kept), []);
        assert_eq!(meeting.turns(false, &[playing("music", 0.2)], &mut kept).len(), 1);
    }

    #[test]
    fn the_old_volumes_asked_for_stay_until_the_next_meeting() {
        let (mut meeting, kept) = (Meeting::default(), Kept::default());
        meeting.look(&ids(&["call"]), &kept, 0);
        assert!(meeting.look(&ids(&["call"]), &kept, 5_000));
        meeting.given_up = true;
        assert!(!meeting.look(&ids(&["call"]), &kept, 9_000));
        meeting.look(&[], &kept, 10_000);
        meeting.look(&ids(&["call"]), &kept, 11_000);
        assert!(meeting.look(&ids(&["call"]), &kept, 16_000));
    }

    #[test]
    fn loud_headphones_are_told_once() {
        let mut loudness = Loudness::default();
        let at = |volume| Device { volume, ..device("buds", Kind::Headphones, true) };
        assert_eq!(loudness.look(Some(&at(80))), None);
        assert_eq!(loudness.look(Some(&at(85))), Some(85));
        assert_eq!(loudness.look(Some(&at(78))), None);
        assert_eq!(loudness.look(Some(&at(90))), None);
        assert_eq!(loudness.look(Some(&at(70))), None);
        assert_eq!(loudness.look(Some(&at(90))), Some(90));
        assert_eq!(loudness.look(Some(&Device { volume: 100, ..device("speaker", Kind::Speaker, true) })), None);
    }

    #[test]
    fn the_speaker_starts_muted_when_headphones_go() {
        let mut kept = Kept::default();
        let (buds, speaker) = (device("buds", Kind::Headphones, true), device("speaker", Kind::Speaker, false));
        let before = [buds.clone(), speaker.clone()];
        let alone = Device { current: true, ..speaker.clone() };
        let gone = follows(&before, std::slice::from_ref(&alone), &mut kept);
        assert_eq!(gone, Follows { mute: vec![("speaker".into(), true)], pause: true, told: true });
        // The headphones are back, and the speaker is as it was.
        let muted = Device { muted: true, ..speaker };
        let back = follows(&[Device { muted: true, ..alone }], &[buds, muted], &mut kept);
        assert_eq!((back.mute, back.pause, kept.quiet), (vec![("speaker".into(), false)], false, None));
    }

    #[test]
    fn choosing_the_speaker_by_hand_mutes_nothing() {
        let mut kept = Kept::default();
        let before = [device("buds", Kind::Headphones, true), device("speaker", Kind::Speaker, false)];
        let after = [device("buds", Kind::Headphones, false), device("speaker", Kind::Speaker, true)];
        assert_eq!(follows(&before, &after, &mut kept), Follows { told: true, ..Follows::default() });
        // The first look tells nothing.
        assert_eq!(follows(&[], &after, &mut kept), Follows::default());
    }

    #[test]
    fn a_microphone_that_comes_while_it_is_off_is_off_too() {
        let mut kept = Kept { muted: Some(ids(&["built-in"])), ..Kept::default() };
        let built_in = Device { muted: true, ..device("built-in", Kind::Microphone, true) };
        let both = [built_in.clone(), device("headset", Kind::Microphone, false)];
        assert_eq!(follows(std::slice::from_ref(&built_in), &both, &mut kept).mute, [("headset".to_string(), true)]);
        assert_eq!(kept.muted, Some(ids(&["built-in", "headset"])));
        // Turned on in Windows: the island is not to turn it off again.
        let on = [device("built-in", Kind::Microphone, true)];
        follows(&both, &on, &mut kept);
        assert_eq!(kept.muted, None);
    }

    #[test]
    fn the_json_is_as_the_web_side_expects() {
        let read = |text: &str| serde_json::from_str::<Action>(text).unwrap();
        assert_eq!(read(r#"{"do":"turn-app","app":"a","volume":40}"#), Action::TurnApp { app: "a".into(), volume: 40 });
        assert_eq!(read(r#"{"do":"in-meeting","app":"a","becomes":"leave"}"#), Action::InMeeting { app: "a".into(), becomes: InMeeting::Leave });
        assert_eq!(read(r#"{"do":"give","app":"a","device":null}"#), Action::Give { app: "a".into(), device: None });
        let choices = serde_json::to_value(Choices::default()).unwrap();
        assert_eq!(choices, serde_json::json!({ "lower": true, "quietSpeaker": true, "warn": false, "silent": false }));
        let event = serde_json::to_value(Event::SoundOutput { name: "Buds".into(), device: Kind::Headphones, percent: Some(64) }).unwrap();
        assert_eq!(event, serde_json::json!({ "kind": "sound-output", "name": "Buds", "device": "headphones", "percent": 64 }));
    }

    /// Reads the real devices, by hand: `cargo test --lib the_real_sound -- --ignored --nocapture`. Changes nothing.
    #[test]
    #[ignore]
    fn the_real_sound() {
        let audio = Audio::new(|| {}).unwrap();
        for _ in 0..3 {
            let start = std::time::Instant::now();
            let endpoints = audio.endpoints();
            let devices = start.elapsed();
            let playing = audio.sessions(false);
            let apps = start.elapsed() - devices;
            let listening = audio.sessions(true);
            println!("{} devices in {devices:?}, {} playing in {apps:?}, {} listening in {:?}", endpoints.len(), playing.len(), listening.len(), start.elapsed() - devices - apps);
        }
        for one in audio.endpoints() {
            println!("input={} current={} form={} bus={} {:?} {:?} {}% muted={}", one.input, one.current, one.form, one.bus, one.description, one.maker, one.volume, one.muted);
        }
        for one in audio.sessions(false).into_iter().chain(audio.sessions(true)) {
            let file = crate::win32::program_file(one.process).and_then(|path| path.rsplit('\\').next().map(str::to_string));
            println!("{file:?} system={} active={} volume={} muted={} own device={}", one.system, one.active, one.volume, one.muted, audio.device_of(one.process).is_some());
        }
    }
}
