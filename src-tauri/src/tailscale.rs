//! The tailnet of this computer: its devices, the exit node, the files sent with Taildrop, and the shared ports. Kept here
//! and not by the tab, because connections drop and files arrive while the island is closed.
//!
//! Everything is asked of the Tailscale app's own program (`tailscale_cli.rs`). One of its commands goes on and tells when
//! something changes; then the state is read again. See docs/tabs/tailscale.md.

use std::collections::{BTreeMap, HashMap};
use std::io::{self, BufRead, BufReader};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use std::{fs, thread};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::clipboard::is_link;
use crate::notes::may_open;
use crate::shelf::{self, Load};
use crate::tailscale_cli::{self as cli, Account, Asked, Device, Incoming, Phase, Prefs, Share, Status, Way};
use crate::win32::{self, Job};
use crate::{files, trace};

const DAY: u64 = 24 * 60 * 60 * 1000;

/// How often it is read: while the tab is on show, while nothing tells of changes, and otherwise.
const EVERY_WATCHED: Duration = Duration::from_secs(5);
const EVERY_ALONE: Duration = Duration::from_secs(30);
const EVERY: Duration = Duration::from_secs(10 * 60);
/// Between two readings that the app itself asks for; it may tell of many changes at once.
const GAP_WATCHED: Duration = Duration::from_secs(1);
const GAP: Duration = Duration::from_secs(4);
/// Something may be wrong: it is looked at again after this.
const LOOK_AGAIN: Duration = Duration::from_secs(3);
/// The accounts and the shared ports seldom change, and are asked for on their own.
const EVERY_REST: Duration = Duration::from_secs(60);

/// How long the program may take for an answer, for a change, and to connect.
const SHORT: Duration = Duration::from_secs(10);
const LONG: Duration = Duration::from_secs(20);
/// How long the user may take to sign in.
const SIGN_IN: Duration = Duration::from_secs(10 * 60);
const SENDING: Duration = Duration::from_secs(24 * 60 * 60);
/// A measured way to a device is good for so long.
const PING_LASTS: Duration = Duration::from_secs(60);

/// The connection is gone, or the exit node does not answer, for so long before it is told. In milliseconds.
const LOST_AFTER: u64 = 10_000;
const EXIT_LOST_AFTER: u64 = 5_000;
/// The end of the key is told from so long before it.
const KEY_SOON: u64 = 7 * DAY;

const MOST_ARRIVALS: usize = 30;
/// How often the web side is told how far a file is.
const TELL_EVERY: Duration = Duration::from_millis(150);
/// When the command that tells of changes ends, it is started again after this, longer each time up to the last.
const START_AGAIN: Duration = Duration::from_secs(5);
const START_LATEST: Duration = Duration::from_secs(120);

/// The ports that Funnel can use on the internet's side.
const OUTSIDE: [u16; 3] = [443, 8443, 10_000];
const NEW_CONSOLE: u32 = 0x10;
/// The app beside the clock; without it the service does not stay connected.
const APP: &str = "tailscale-ipn.exe";
const DOWNLOAD: &str = "https://tailscale.com/download/windows";

// --- What the web side knows -------------------------------------------------------------

/// What the program is doing for the user.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Doing {
    Connect,
    Disconnect,
    Exit,
    Lan,
    Switch,
    SignIn,
    Share,
    Ssh,
}

/// Something that did not work, with what the program said.
#[derive(Clone, Debug, PartialEq, Serialize)]
struct Trouble {
    what: Doing,
    said: String,
}

/// The same as in src/tailscale/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
struct ShownDevice {
    id: String,
    name: String,
    address: String,
    ip: String,
    /// Where SSH goes: the name where names work, else the IP.
    host: String,
    system: String,
    owner: String,
    /// It belongs to the user, too.
    mine: bool,
    tagged: bool,
    online: bool,
    way: Option<Way>,
    /// Of the last ping, in milliseconds.
    latency: Option<u32>,
    pinging: bool,
    seen: Option<u64>,
    expires: Option<u64>,
    exit: bool,
    used: bool,
    country: Option<String>,
    files: bool,
    pinned: bool,
    /// The user name for SSH, once it was given.
    user: Option<String>,
}

/// The exit node that was chosen.
#[derive(Clone, Debug, PartialEq, Serialize)]
struct Exit {
    id: String,
    name: String,
    /// It does not answer.
    down: bool,
}

/// Whether ports can be shared.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Sharing {
    #[default]
    Yes,
    /// The server of the tailnet does not know it.
    Server,
    /// The admin has not turned it on.
    Admin,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
struct ShownShare {
    #[serde(flatten)]
    share: Share,
    project: Option<String>,
    /// When it was shared, if it was from here.
    since: Option<u64>,
}

/// How far a file is on its way to a device.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "is", rename_all = "kebab-case")]
enum Sending {
    /// So many bytes of all.
    Going { sent: u64 },
    Sent,
    Failed,
}

/// What the user is about to send.
#[derive(Clone, Debug, PartialEq, Serialize)]
struct ShownOutbox {
    id: u32,
    names: Vec<String>,
    bytes: u64,
    /// The files are all there; a folder is made a zip first.
    ready: bool,
    /// They could not be read.
    broken: bool,
    /// By the id of the device.
    sends: BTreeMap<String, Sending>,
}

/// Sent to the web side as `island://tailscale`; the same as in src/tailscale/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Shown {
    phase: Phase,
    doing: Option<Doing>,
    trouble: Option<Trouble>,
    tailnet: String,
    domain: String,
    own: Option<ShownDevice>,
    devices: Vec<ShownDevice>,
    exit: Option<Exit>,
    lan: bool,
    accounts: Vec<Account>,
    sharing: Sharing,
    shares: Vec<ShownShare>,
    arrivals: Vec<Arrival>,
    outbox: Option<ShownOutbox>,
}

/// What the user does in the tab.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    /// The tab came on show, or left.
    Watch { on: bool },
    /// Looks again, for a program that was not there.
    Look,
    /// `plain`: without the exit node.
    Connect { plain: bool },
    Disconnect,
    /// None turns it off.
    Exit { device: Option<String> },
    Lan { on: bool },
    Switch { account: String },
    SignIn { server: String },
    /// Before the key of this device ends.
    SignInAgain,
    Cancel,
    Ping { device: String },
    Pin { device: String, on: bool },
    /// `user` is kept for the next time.
    Ssh { device: String, user: Option<String> },
    Share { port: u16, funnel: bool, project: Option<String> },
    Unshare { outside: u16 },
    Send { device: String },
    StopSending { device: String },
    CloseOutbox,
    OpenArrival { id: u64 },
    OpenApp,
    Download,
    Copy { text: String },
}

/// What is run to share a port, shown before the user agrees.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Plan {
    command: String,
    address: String,
}

/// Sent to the web side as `island://event`; the same as in src/events/catalogue.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
#[allow(clippy::enum_variant_names, reason = "events of every part of the app share their names")]
enum Event {
    TailscaleLost,
    /// The exit node in use does not answer.
    TailscaleExitDown { device: String },
    TailscaleFiles { arrival: u64, name: String, count: usize, bytes: u64 },
    TailscaleKey { device: String, tailnet: String, expires: u64 },
}

// --- The rules ---------------------------------------------------------------------------

/// A file that came with Taildrop.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Arrival {
    id: u64,
    name: String,
    bytes: u64,
    at: u64,
    /// Where the service put it. Without it, it is looked for among the downloads.
    #[serde(default)]
    path: Option<PathBuf>,
}

/// A port that was shared from here.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Made {
    outside: u16,
    port: u16,
    project: Option<String>,
    at: u64,
}

/// What lies in the file.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    /// By the address of the device, or its IP.
    users: BTreeMap<String, String>,
    pins: Vec<String>,
    /// The newest first.
    arrivals: Vec<Arrival>,
    shared: Vec<Made>,
    /// The day the end of the key was last told.
    key_told: Option<i64>,
}

/// What a device is kept under: its id is another one after it signs in again.
fn mark_of(device: &Device) -> &str {
    if device.address.is_empty() { &device.ip } else { &device.address }
}

/// The user name as `ssh` takes it. Nothing in it can become an option or another command.
fn is_user(user: &str) -> bool {
    let plain = |letter: char| letter.is_alphanumeric() || "._-@\\".contains(letter);
    !user.is_empty() && user.len() <= 64 && !user.starts_with(['-', '@', '.']) && user.chars().all(plain)
}

fn is_host(host: &str) -> bool {
    !host.is_empty() && !host.starts_with('-') && host.chars().all(|letter| letter.is_ascii_alphanumeric() || ".-:".contains(letter))
}

/// Windows has no SSH server of its own on, and phones have none.
fn takes_ssh(system: &str) -> bool {
    matches!(system.to_lowercase().as_str(), "linux" | "macos" | "freebsd" | "openbsd")
}

/// The outside port for a shared one. One that is shared in the same way already keeps its own; 443 needs no number in the address.
fn outside_for(shares: &[Share], port: u16, funnel: bool) -> Option<u16> {
    if let Some(share) = shares.iter().find(|share| share.port == port && share.funnel == funnel) {
        return Some(share.outside);
    }
    let is_free = |outside: &u16| !shares.iter().any(|share| share.outside == *outside);
    let more = (8444..8544).filter(|_| !funnel);
    OUTSIDE.into_iter().chain(more).find(is_free)
}

/// The arguments that share a port; what the user sees is made of them, too.
fn share_arguments(port: u16, outside: u16, funnel: bool) -> Vec<String> {
    let mut all = vec![if funnel { "funnel" } else { "serve" }.to_string(), "--bg".into()];
    if outside != 443 {
        all.push(format!("--https={outside}"));
    }
    all.push(port.to_string());
    all
}

/// What is wrong, compared with what was: it is told only once it lasts.
#[derive(Debug, Default)]
struct Watcher {
    was_up: bool,
    lost: Option<u64>,
    /// The exit node that does not answer, since when, and whether it was told.
    exit: Option<(String, u64, bool)>,
}

/// What the watcher looks at.
struct Look<'a> {
    now: u64,
    phase: Phase,
    /// The user wants to be connected.
    wanted: bool,
    /// The user has the app beside the clock open.
    open: bool,
    /// The computer itself is connected.
    online: bool,
    exit: Option<&'a Exit>,
}

impl Watcher {
    fn look(&mut self, look: &Look) -> Vec<Event> {
        let mut found = Vec::new();
        let up = look.phase == Phase::Running;
        let chosen = look.phase == Phase::Stopped && !look.wanted;
        if up || chosen || !look.open {
            (self.was_up, self.lost) = (up, None);
        } else if !look.online {
            // That is told on its own, and comes back together with it.
            self.lost = None;
        } else if self.was_up && look.phase != Phase::Unknown {
            let since = *self.lost.get_or_insert(look.now);
            if look.now.saturating_sub(since) >= LOST_AFTER {
                (self.was_up, self.lost) = (false, None);
                found.push(Event::TailscaleLost);
            }
        }
        match look.exit.filter(|exit| up && exit.down) {
            // Without the internet it cannot answer.
            _ if !look.online => {
                if let Some((_, _, false)) = self.exit {
                    self.exit = None;
                }
            }
            None => self.exit = None,
            Some(exit) => {
                if self.exit.as_ref().is_none_or(|(id, _, _)| *id != exit.id) {
                    self.exit = Some((exit.id.clone(), look.now, false));
                }
                if let Some((_, since, told)) = &mut self.exit
                    && !*told
                    && look.now.saturating_sub(*since) >= EXIT_LOST_AFTER
                {
                    *told = true;
                    found.push(Event::TailscaleExitDown { device: exit.name.clone() });
                }
            }
        }
        found
    }

    /// Something may be wrong, and has not been told.
    fn is_unsure(&self) -> bool {
        self.lost.is_some() || matches!(self.exit, Some((_, _, false)))
    }
}

/// The files that have come all the way, once none is on its way any more.
#[derive(Debug, Default)]
struct Arriving {
    /// Those of this group that are there, and those that were counted before.
    here: Vec<Incoming>,
    counted: Vec<(String, String)>,
}

impl Arriving {
    fn take(&mut self, files: Vec<Incoming>) -> Vec<Incoming> {
        let waiting = files.iter().any(|file| !file.done);
        // The app tells of one that is there for a while.
        let is_there = |key: &(String, String)| files.iter().any(|file| (&file.name, &file.started) == (&key.0, &key.1));
        self.counted.retain(is_there);
        for file in files.into_iter().filter(|file| file.done) {
            let key = (file.name.clone(), file.started.clone());
            if !self.counted.contains(&key) {
                self.counted.push(key);
                self.here.push(file);
            }
        }
        if waiting { Vec::new() } else { std::mem::take(&mut self.here) }
    }
}

#[derive(Debug)]
struct Pinged {
    at: Instant,
    found: Option<(Way, u32)>,
}

/// A folder that goes when nobody needs it any more.
#[derive(Debug)]
struct Folder(PathBuf);

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[derive(Debug)]
struct Outbox {
    shown: ShownOutbox,
    files: Arc<(Vec<PathBuf>, Folder)>,
}

#[derive(Default)]
struct All {
    kept: Kept,
    status: Status,
    prefs: Prefs,
    accounts: Vec<Account>,
    shares: Vec<Share>,
    /// A page said that the admin has to turn sharing on.
    refused: bool,
    doing: Option<(Doing, u32)>,
    trouble: Option<Trouble>,
    pings: HashMap<String, Pinged>,
    pinging: Vec<String>,
    outbox: Option<Outbox>,
    watched: bool,
}

impl All {
    fn device(&self, id: &str) -> Option<&Device> {
        self.status.devices.iter().chain(&self.status.own).find(|device| device.id == id)
    }

    fn host_of(&self, device: &Device) -> String {
        if self.status.names && is_host(&device.address) { device.address.clone() } else { device.ip.clone() }
    }

    fn show(&self, device: &Device) -> ShownDevice {
        let ping = self.pings.get(&device.id).filter(|_| device.online).and_then(|ping| ping.found);
        let mark = mark_of(device);
        ShownDevice {
            id: device.id.clone(),
            name: device.name.clone(),
            address: device.address.clone(),
            ip: device.ip.clone(),
            host: self.host_of(device),
            system: device.system.clone(),
            owner: device.owner.clone(),
            mine: !device.tagged && self.status.own.as_ref().is_some_and(|own| own.user == device.user),
            tagged: device.tagged,
            online: device.online,
            way: device.way.or(ping.map(|(way, _)| way)),
            latency: ping.map(|(_, took)| took),
            pinging: self.pinging.contains(&device.id),
            seen: device.seen,
            expires: device.expires,
            exit: device.is_exit,
            used: self.prefs.exit.as_ref() == Some(&device.id) || device.is_used,
            country: device.country.clone(),
            files: device.takes_files,
            pinned: self.kept.pins.iter().any(|pin| pin == mark),
            user: self.kept.users.get(mark).cloned(),
        }
    }

    fn exit(&self) -> Option<Exit> {
        let used = self.status.devices.iter().find(|device| device.is_used).map(|device| device.id.clone());
        let id = self.prefs.exit.clone().or(used)?;
        // It may have left the tailnet.
        let name = self.device(&id).map(|device| device.name.clone()).unwrap_or_default();
        Some(Exit { id, name, down: self.status.phase == Phase::Running && self.status.exit_answers == Some(false) })
    }

    fn shown(&self) -> Shown {
        let share = |share: &Share| {
            let made = self.kept.shared.iter().find(|made| (made.outside, made.port) == (share.outside, share.port));
            ShownShare { share: share.clone(), project: made.and_then(|made| made.project.clone()), since: made.map(|made| made.at) }
        };
        let account = self.accounts.iter().find(|account| account.current);
        let tailnet = [account.map(|account| account.name.as_str()), Some(self.status.tailnet.as_str()), account.map(|account| account.tailnet.as_str())];
        Shown {
            phase: self.status.phase,
            doing: self.doing.map(|(doing, _)| doing),
            trouble: self.trouble.clone(),
            tailnet: tailnet.into_iter().flatten().find(|name| !name.is_empty()).unwrap_or_default().into(),
            domain: self.status.domain.clone(),
            own: self.status.own.as_ref().map(|own| self.show(own)),
            devices: self.status.devices.iter().map(|device| self.show(device)).collect(),
            exit: self.exit(),
            lan: self.prefs.lan,
            accounts: self.accounts.clone(),
            sharing: if !self.prefs.own_server && self.status.phase == Phase::Running {
                Sharing::Server
            } else if self.refused {
                Sharing::Admin
            } else {
                Sharing::Yes
            },
            shares: self.shares.iter().map(share).collect(),
            arrivals: self.kept.arrivals.clone(),
            outbox: self.outbox.as_ref().map(|outbox| outbox.shown.clone()),
        }
    }

    /// The end of the key, if it is near and was not told today.
    fn key_event(&mut self, now: u64, today: i64) -> Option<Event> {
        let own = self.status.own.as_ref().filter(|_| self.status.phase == Phase::Running)?;
        let expires = own.expires.filter(|end| *end > now && end - now <= KEY_SOON)?;
        if self.kept.key_told.replace(today) == Some(today) {
            return None;
        }
        Some(Event::TailscaleKey { device: own.name.clone(), tailnet: self.shown().tailnet, expires })
    }

    fn plan(&self, port: u16, funnel: bool) -> Option<(Plan, u16)> {
        let outside = outside_for(&self.shares, port, funnel)?;
        let own = self.status.own.as_ref()?;
        let end = if outside == 443 { String::new() } else { format!(":{outside}") };
        let command = format!("tailscale {}", share_arguments(port, outside, funnel).join(" "));
        Some((Plan { command, address: format!("https://{}{end}", own.address) }, outside))
    }

    fn arrive(&mut self, files: &[Incoming], now: u64) -> Option<Event> {
        let first = files.first()?;
        for (at, file) in (now..).zip(files) {
            // Two can come in one moment, and each needs an id of its own.
            let id = self.kept.arrivals.first().map_or(at, |last| at.max(last.id + 1));
            self.kept.arrivals.insert(0, Arrival { id, name: file.name.clone(), bytes: file.bytes, at: now, path: file.path.clone() });
        }
        self.kept.arrivals.truncate(MOST_ARRIVALS);
        let newest = self.kept.arrivals[0].id;
        Some(Event::TailscaleFiles { arrival: newest, name: first.name.clone(), count: files.len(), bytes: files.iter().map(|file| file.bytes).sum() })
    }
}

/// How long to rest until the next reading.
fn rest(phase: Phase, watched: bool, hears: bool, unsure: bool) -> Duration {
    match phase {
        _ if unsure => LOOK_AGAIN,
        Phase::Unknown | Phase::Starting => LOOK_AGAIN,
        _ if watched => EVERY_WATCHED,
        Phase::Missing => EVERY,
        _ if hears => EVERY,
        _ => EVERY_ALONE,
    }
}

// --- Files -------------------------------------------------------------------------------

const FILE: &str = "tailscale.json";
/// Where what is sent is made ready.
const OUTBOX: &str = "Knoll outbox";

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64)
}

fn load(folder: &Path) -> Kept {
    let path = folder.join(FILE);
    let Ok(text) = fs::read_to_string(&path) else { return Kept::default() };
    serde_json::from_str(&text).unwrap_or_else(|error| {
        eprintln!("the Tailscale file could not be read: {error}");
        let _ = fs::rename(&path, folder.join("tailscale.broken.json"));
        Kept::default()
    })
}

/// Where a file that came lies among the downloads. Another of its name there has given it a number.
fn place_of(folder: &Path, name: &str, bytes: u64) -> Option<PathBuf> {
    // A name that leads elsewhere is none of Taildrop's.
    let name = Path::new(name).file_name()?.to_str()?;
    let (stem, ending) = name.rsplit_once('.').unwrap_or((name, ""));
    let found = fs::read_dir(folder).ok()?.flatten().filter_map(|one| {
        let (file, about) = (one.file_name().into_string().ok()?, one.metadata().ok()?);
        let (other, other_ending) = file.rsplit_once('.').unwrap_or((&file, ""));
        let fits = other.starts_with(stem) && other_ending == ending && about.is_file() && about.len() == bytes;
        fits.then(|| (about.modified().ok(), one.path()))
    });
    found.max().map(|(_, path)| path)
}

fn ssh_program() -> Option<PathBuf> {
    let usual = std::env::var_os("SystemRoot").map(|place| PathBuf::from(place).join(r"System32\OpenSSH\ssh.exe"));
    let path = std::env::var_os("PATH").unwrap_or_default();
    usual.into_iter().chain(std::env::split_paths(&path).filter(|folder| folder.is_absolute()).map(|folder| folder.join("ssh.exe"))).find(|file| file.is_file())
}

/// Opens it in Windows Terminal, or in a window of its own without that.
fn open_ssh(whom: &str) -> io::Result<()> {
    let ssh = ssh_program().ok_or(io::ErrorKind::NotFound)?;
    let wt = std::env::var_os("LOCALAPPDATA").map(|place| PathBuf::from(place).join(r"Microsoft\WindowsApps\wt.exe"));
    let run = |command: &mut Command| command.arg(whom).env_remove("CLAUDECODE").spawn().map(drop);
    match wt.map(|wt| run(Command::new(wt).arg(&ssh))) {
        Some(Ok(())) => Ok(()),
        _ => run(Command::new(&ssh).creation_flags(NEW_CONSOLE)),
    }
}

// --- The running app ---------------------------------------------------------------------

/// What wakes the thread that reads.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wake {
    /// The web side has begun to listen.
    Announce,
    /// The app tells of a change.
    Told,
    /// Something was done here, or the user wants to see it now.
    Look,
    Network,
    Resume,
}

/// The tailnet of the running app.
pub struct Keeper {
    all: Mutex<All>,
    folder: PathBuf,
    wake: Sender<Wake>,
    /// The web side listens.
    listening: AtomicBool,
    /// The command that tells of changes works.
    hears: AtomicBool,
    /// Counts what is done and what is sent.
    turn: AtomicU32,
    /// The program that waits for something the user can call off.
    waiting: Mutex<Option<Arc<Job>>>,
    /// Those that send, by the outbox and the device.
    sending: Mutex<HashMap<(u32, String), Arc<Job>>>,
}

impl Keeper {
    pub fn new(folder: PathBuf, wake: Sender<Wake>) -> Self {
        // What an earlier run has left.
        let _ = fs::remove_dir_all(std::env::temp_dir().join(OUTBOX));
        let all = All { kept: load(&folder), ..All::default() };
        Self {
            all: Mutex::new(all),
            folder,
            wake,
            listening: AtomicBool::new(false),
            hears: AtomicBool::new(false),
            turn: AtomicU32::new(0),
            waiting: Mutex::new(None),
            sending: Mutex::default(),
        }
    }

    pub fn shown(&self) -> Shown {
        self.all.lock().unwrap().shown()
    }

    pub fn wake(&self, wake: Wake) {
        // Fails only once the thread has ended, and then the app is ending too.
        let _ = self.wake.send(wake);
    }

    fn next_turn(&self) -> u32 {
        self.turn.fetch_add(1, Ordering::Relaxed) + 1
    }

    /// Changes what is known, keeps it in the file and tells the web side.
    fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut All) -> T) -> T {
        let mut all = self.all.lock().unwrap();
        let (kept, shown) = (all.kept.clone(), all.shown());
        let result = change(&mut all);
        if all.kept != kept {
            let written = serde_json::to_string(&all.kept).map_err(io::Error::from);
            if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                eprintln!("the Tailscale file could not be written: {error}");
            }
        }
        let after = all.shown();
        if after != shown {
            let _ = app.emit("island://tailscale", &after);
        }
        result
    }

    fn tell(app: &AppHandle, event: &Event) {
        let _ = app.emit("island://event", event);
        trace::mark("event", format_args!("{event:?}"));
    }

    /// Reads everything, and tells what is new. `rest`: the accounts and the shared ports too.
    fn read(&self, app: &AppHandle, watcher: &mut Watcher, online: bool, rest: bool) {
        let Some(program) = cli::find() else {
            self.change(app, |all| (all.status, all.prefs) = (Status { phase: Phase::Missing, ..Status::default() }, Prefs::default()));
            return;
        };
        let said = cli::ask(&program, &["status", "--json"], SHORT).ok();
        let mut status = said.as_deref().and_then(cli::parse_status).unwrap_or(Status { phase: Phase::Closed, ..Status::default() });
        let prefs = cli::ask(&program, &["debug", "prefs"], SHORT).ok().as_deref().and_then(cli::parse_prefs);
        let open = status.phase == Phase::Running || win32::processes().iter().any(|process| process.name.eq_ignore_ascii_case(APP));
        if !open {
            // The service alone does not stay connected.
            status.phase = Phase::Closed;
        }
        let asks = rest && !matches!(status.phase, Phase::Closed | Phase::Unknown);
        let accounts = asks.then(|| cli::ask(&program, &["switch", "--list", "--json"], SHORT).ok()).flatten().map(|said| cli::parse_accounts(&said));
        let shares = asks.then(|| cli::ask(&program, &["serve", "status", "--json"], SHORT).ok()).flatten().map(|said| cli::parse_shares(&said));
        let (at, today) = (now(), win32::local_minutes().div_euclid(24 * 60));
        let events = self.change(app, |all| {
            if let Some(accounts) = accounts {
                // Another tailnet may allow what this one did not.
                let current = |all: &[Account]| all.iter().find(|one| one.current).map(|one| one.id.clone());
                if current(&accounts) != current(&all.accounts) {
                    (all.refused, all.pings) = (false, HashMap::new());
                }
                all.accounts = accounts;
            }
            if let Some(shares) = shares {
                all.kept.shared.retain(|made| at.saturating_sub(made.at) < 60_000 || shares.iter().any(|share| (share.outside, share.port) == (made.outside, made.port)));
                all.shares = shares;
            }
            if let Some(prefs) = prefs {
                all.prefs = prefs;
            }
            // It says nothing for a moment while it starts; what was known stays.
            if status.phase == Phase::Unknown && all.status.phase != Phase::Unknown {
                all.status.phase = Phase::Starting;
            } else {
                all.status = status;
            }
            let exit = all.exit();
            let look = Look { now: at, phase: all.status.phase, wanted: all.prefs.wanted, open, online, exit: exit.as_ref() };
            let mut events = watcher.look(&look);
            events.extend(all.key_event(at, today));
            events
        });
        for event in events {
            Self::tell(app, &event);
        }
    }

    /// Does something with the program on a thread of its own, and then reads how things are.
    fn work(&self, app: &AppHandle, what: Doing, steps: impl FnOnce(&Self, &Path) -> Result<(), String> + Send + 'static) {
        let turn = self.next_turn();
        self.change(app, |all| (all.doing, all.trouble) = (Some((what, turn)), None));
        let app = app.clone();
        thread::spawn(move || {
            let keeper = app.state::<Self>();
            keeper.finish(&app, what, turn, |program| steps(&keeper, program));
        });
    }

    fn finish(&self, app: &AppHandle, what: Doing, turn: u32, steps: impl FnOnce(&Path) -> Result<(), String>) -> bool {
        let done = cli::find().ok_or_else(String::new).and_then(|program| steps(&program));
        trace::mark("tailscale", format_args!("{what:?} {}", done.is_ok()));
        // The button waits until what it did can be seen.
        self.wake(Wake::Look);
        self.change(app, |all| {
            if all.doing.is_some_and(|(_, last)| last == turn) {
                all.doing = None;
                all.trouble = done.as_ref().err().map(|said| Trouble { what, said: said.clone() });
            }
        });
        done.is_ok()
    }

    /// As `cli::ask`, but the user can call it off, and a page it names is opened: there they sign in.
    fn up(&self, program: &Path, arguments: &[String], limit: Duration) -> Result<(), String> {
        let asked = Asked::new(program, arguments).map_err(|error| error.to_string())?;
        let job = asked.job.clone();
        *self.waiting.lock().unwrap() = Some(job);
        let opened = AtomicBool::new(false);
        let answer = asked.answer(limit, |line| {
            if let Some(page) = cli::page_in(line)
                && !opened.swap(true, Ordering::Relaxed)
            {
                win32::open_address(page);
            }
        });
        *self.waiting.lock().unwrap() = None;
        // It may want all the choices of the user repeated.
        if !answer.done
            && let Some(wanted) = cli::wanted_line(&format!("{}\n{}", answer.error, answer.out))
            && wanted != arguments
        {
            return self.up(program, &wanted, limit);
        }
        answer.told().map(drop)
    }

    /// Ends what waits, for the user has changed their mind.
    fn call_off(&self, app: &AppHandle) {
        self.next_turn();
        self.change(app, |all| (all.doing, all.trouble) = (None, None));
        if let Some(job) = self.waiting.lock().unwrap().take() {
            job.end();
        }
    }

    /// Whether it was done; what takes long goes on after this.
    pub fn act(&self, app: &AppHandle, action: Action) -> bool {
        let short = |program: &Path, arguments: &[&str]| cli::ask(program, arguments, LONG).map(drop);
        match action {
            Action::Watch { on } => {
                self.change(app, |all| all.watched = on);
                if on {
                    self.wake(Wake::Look);
                }
            }
            Action::Look => self.wake(Wake::Look),
            Action::Connect { plain } => self.work(app, Doing::Connect, move |keeper, program| {
                if plain {
                    short(program, &["set", "--exit-node="])?;
                }
                keeper.up(program, &["up".into()], LONG)
            }),
            Action::Disconnect => {
                self.call_off(app);
                self.work(app, Doing::Disconnect, move |_, program| short(program, &["down"]));
            }
            Action::Exit { device } => {
                let ip = {
                    let all = self.all.lock().unwrap();
                    match &device {
                        None => String::new(),
                        Some(id) => match all.device(id).filter(|device| device.is_exit) {
                            Some(device) => device.ip.clone(),
                            None => return false,
                        },
                    }
                };
                self.work(app, Doing::Exit, move |_, program| short(program, &["set", &format!("--exit-node={ip}")]));
            }
            Action::Lan { on } => self.work(app, Doing::Lan, move |_, program| short(program, &["set", &format!("--exit-node-allow-lan-access={on}")])),
            Action::Switch { account } => {
                if !self.all.lock().unwrap().accounts.iter().any(|one| one.id == account) {
                    return false;
                }
                self.work(app, Doing::Switch, move |_, program| short(program, &["switch", &account]));
            }
            Action::SignIn { server } => {
                let server = server.trim().to_string();
                if !server.is_empty() && !is_link(&server) {
                    self.change(app, |all| all.trouble = Some(Trouble { what: Doing::SignIn, said: String::new() }));
                    return false;
                }
                let signed_out = self.all.lock().unwrap().status.phase == Phase::SignedOut;
                // `login` makes another account beside the one there is.
                let arguments = match server.as_str() {
                    "" if signed_out => vec!["up".into()],
                    "" => vec!["login".into()],
                    server => vec!["login".into(), format!("--login-server={server}")],
                };
                self.work(app, Doing::SignIn, move |keeper, program| keeper.up(program, &arguments, SIGN_IN));
            }
            Action::SignInAgain => self.work(app, Doing::SignIn, |keeper, program| keeper.up(program, &["up".into(), "--force-reauth".into()], SIGN_IN)),
            Action::Cancel => {
                self.call_off(app);
                self.wake(Wake::Look);
            }
            Action::Ping { device } => self.ping(app, device),
            Action::Pin { device, on } => self.change(app, |all| {
                let Some(mark) = all.device(&device).map(|device| mark_of(device).to_string()) else { return };
                all.kept.pins.retain(|pin| *pin != mark);
                if on {
                    all.kept.pins.push(mark);
                }
            }),
            Action::Ssh { device, user } => return self.ssh(app, &device, user),
            Action::Share { port, funnel, project } => return self.share(app, port, funnel, project),
            Action::Unshare { outside } => {
                let Some(funnel) = self.all.lock().unwrap().shares.iter().find(|share| share.outside == outside).map(|share| share.funnel) else { return false };
                let turn = self.next_turn();
                self.change(app, |all| (all.doing, all.trouble) = (Some((Doing::Share, turn)), None));
                return self.finish(app, Doing::Share, turn, |program| {
                    short(program, &[if funnel { "funnel" } else { "serve" }, &format!("--https={outside}"), "off"])?;
                    self.change(app, |all| all.shares.retain(|share| share.outside != outside));
                    Ok(())
                });
            }
            Action::Send { device } => self.send(app, device),
            Action::StopSending { device } => {
                let Some(id) = self.all.lock().unwrap().outbox.as_ref().map(|outbox| outbox.shown.id) else { return false };
                self.change(app, |all| {
                    if let Some(outbox) = &mut all.outbox {
                        outbox.shown.sends.remove(&device);
                    }
                });
                if let Some(job) = self.sending.lock().unwrap().remove(&(id, device)) {
                    job.end();
                }
            }
            // What is being sent goes on.
            Action::CloseOutbox => self.change(app, |all| all.outbox = None),
            Action::OpenArrival { id } => self.open_arrival(id),
            Action::OpenApp => {
                if let Some(file) = cli::find().and_then(|program| Some(program.parent()?.join(APP))).filter(|file| file.is_file()) {
                    win32::open_file(&file);
                }
            }
            Action::Download => win32::open_address(DOWNLOAD),
            Action::Copy { text } => {
                if let Err(error) = win32::copy(&text) {
                    eprintln!("an address could not be copied: {error}");
                    return false;
                }
            }
        }
        true
    }

    fn ping(&self, app: &AppHandle, device: String) {
        let ip = self.change(app, |all| {
            let ip = all.device(&device).filter(|device| device.online && all.status.phase == Phase::Running)?.ip.clone();
            if all.pinging.contains(&device) {
                return None;
            }
            all.pinging.push(device.clone());
            Some(ip)
        });
        let Some(ip) = ip else { return };
        let app = app.clone();
        thread::spawn(move || {
            let program = cli::find();
            // Without a direct way it ends with an error, and has an answer all the same.
            let asked = program.and_then(|program| Asked::new(&program, &["ping", "--c", "3", "--timeout", "3s", &ip]).ok());
            let found = asked.and_then(|asked| cli::parse_ping(&asked.answer(LONG, |_| {}).out));
            app.state::<Self>().change(&app, |all| {
                all.pinging.retain(|one| *one != device);
                all.pings.retain(|_, ping| ping.at.elapsed() < PING_LASTS * 10);
                all.pings.insert(device, Pinged { at: Instant::now(), found });
            });
        });
    }

    fn ssh(&self, app: &AppHandle, device: &str, user: Option<String>) -> bool {
        let whom = self.change(app, |all| {
            let device = all.device(device).filter(|device| takes_ssh(&device.system))?;
            let (mark, host) = (mark_of(device).to_string(), all.host_of(device));
            let user = user.map(|user| user.trim().to_string()).or_else(|| all.kept.users.get(&mark).cloned()).filter(|user| is_user(user))?;
            all.kept.users.insert(mark, user.clone());
            is_host(&host).then(|| format!("{user}@{host}"))
        });
        let done = whom.ok_or_else(String::new).and_then(|whom| open_ssh(&whom).map_err(|error| error.to_string()));
        self.change(app, |all| all.trouble = done.as_ref().err().map(|said| Trouble { what: Doing::Ssh, said: said.clone() }));
        done.is_ok()
    }

    /// What sharing a port would run, and where it could be found then.
    pub fn plan(&self, port: u16, funnel: bool) -> Option<Plan> {
        self.all.lock().unwrap().plan(port, funnel).map(|(plan, _)| plan)
    }

    fn share(&self, app: &AppHandle, port: u16, funnel: bool, project: Option<String>) -> bool {
        let Some((_, outside)) = self.all.lock().unwrap().plan(port, funnel).filter(|_| port > 0) else { return false };
        let turn = self.next_turn();
        self.change(app, |all| (all.doing, all.trouble) = (Some((Doing::Share, turn)), None));
        self.finish(app, Doing::Share, turn, |program| {
            let asked = Asked::new(program, &share_arguments(port, outside, funnel)).map_err(|error| error.to_string())?;
            let (job, refused) = (asked.job.clone(), AtomicBool::new(false));
            let answer = asked.answer(LONG, |line| {
                // It names a page where an admin can turn it on, and waits for that.
                if cli::page_in(line).is_some_and(|page| page.contains("login.tailscale.com/f/")) {
                    refused.store(true, Ordering::Relaxed);
                    job.end();
                }
            });
            let refused = refused.into_inner();
            self.change(app, |all| all.refused = refused);
            if refused {
                return Err(String::new());
            }
            answer.told()?;
            let said = cli::ask(program, &["serve", "status", "--json"], SHORT)?;
            self.change(app, |all| {
                all.kept.shared.retain(|made| made.outside != outside);
                all.kept.shared.push(Made { outside, port, project, at: now() });
                all.shares = cli::parse_shares(&said);
            });
            Ok(())
        })
    }

    /// Takes these for sending; the web side then lets the user choose the device.
    pub fn pack(&self, app: &AppHandle, load: impl FnOnce(&Path) -> Option<Load>) {
        let id = self.next_turn();
        let folder = Folder(std::env::temp_dir().join(OUTBOX).join(id.to_string()));
        let Some(load) = load(&folder.0) else { return };
        let names = match &load {
            Load::Files(paths) => paths.iter().filter_map(|path| Some(path.file_name()?.to_string_lossy().into_owned())).collect(),
            Load::Made(files) => files.iter().map(|(name, _)| name.clone()).collect(),
            Load::Link { address, .. } => vec![address.clone()],
            Load::Text(text) => vec![text.lines().next().unwrap_or_default().chars().take(80).collect()],
        };
        let shown = ShownOutbox { id, names, bytes: 0, ready: false, broken: false, sends: BTreeMap::new() };
        let made = folder.0.clone();
        self.change(app, |all| all.outbox = Some(Outbox { shown, files: Arc::new((Vec::new(), folder)) }));
        let is_on_show = || self.all.lock().unwrap().outbox.as_ref().is_some_and(|outbox| outbox.shown.id == id);
        let packed = shelf::pack(load, &made, &mut |_| is_on_show());
        self.change(app, |all| {
            let Some(outbox) = all.outbox.as_mut().filter(|outbox| outbox.shown.id == id) else { return };
            match packed {
                Ok(files) => {
                    let about = files.iter().map(|file| fs::metadata(file).map_or(0, |about| about.len()));
                    (outbox.shown.bytes, outbox.shown.ready) = (about.sum(), true);
                    outbox.shown.names = files.iter().filter_map(|path| Some(path.file_name()?.to_string_lossy().into_owned())).collect();
                    // Nobody else has it yet: nothing is sent before it is ready.
                    if let Some(all) = Arc::get_mut(&mut outbox.files) {
                        all.0 = files;
                    }
                }
                Err(error) => {
                    eprintln!("something could not be made ready for sending: {error}");
                    outbox.shown.broken = true;
                }
            }
        });
    }

    fn send(&self, app: &AppHandle, device: String) {
        let begun = self.change(app, |all| {
            let ip = all.device(&device).filter(|device| device.takes_files && device.online)?.ip.clone();
            let outbox = all.outbox.as_mut().filter(|outbox| outbox.shown.ready)?;
            if matches!(outbox.shown.sends.get(&device), Some(Sending::Going { .. } | Sending::Sent)) {
                return None;
            }
            outbox.shown.sends.insert(device.clone(), Sending::Going { sent: 0 });
            Some((ip, outbox.shown.id, outbox.files.clone()))
        });
        let Some((ip, id, files)) = begun else { return };
        let app = app.clone();
        thread::spawn(move || {
            let keeper = app.state::<Self>();
            let set = |sending: Sending| {
                keeper.change(&app, |all| {
                    let outbox = all.outbox.as_mut().filter(|outbox| outbox.shown.id == id);
                    // Called off, it is no longer there.
                    if let Some(there) = outbox.and_then(|outbox| outbox.shown.sends.get_mut(&device)) {
                        *there = sending;
                    }
                });
            };
            let done = keeper.send_all(&files.0, &ip, (id, device.clone()), |sent| set(Sending::Going { sent }));
            if let Err(said) = &done {
                eprintln!("a file could not be sent: {said}");
            }
            set(if done.is_ok() { Sending::Sent } else { Sending::Failed });
        });
    }

    /// One after the other, so that how far all of them are is known.
    fn send_all(&self, files: &[PathBuf], ip: &str, key: (u32, String), tell: impl Fn(u64) + Sync) -> Result<(), String> {
        let program = cli::find().ok_or_else(String::new)?;
        let mut before = 0;
        for file in files {
            let size = fs::metadata(file).map_err(|error| error.to_string())?.len();
            let asked = Asked::new(&program, &["file".as_ref(), "cp".as_ref(), file.as_os_str(), format!("{ip}:").as_ref()]).map_err(|error| error.to_string())?;
            self.sending.lock().unwrap().insert(key.clone(), asked.job.clone());
            let told = Mutex::new(Instant::now());
            let answer = asked.answer(SENDING, |line| {
                let Some(percent) = cli::percent_in(line) else { return };
                let mut told = told.lock().unwrap();
                if told.elapsed() >= TELL_EVERY {
                    *told = Instant::now();
                    tell(before + size * u64::from(percent) / 100);
                }
            });
            let mine = self.sending.lock().unwrap().remove(&key);
            answer.told()?;
            if mine.is_none() {
                return Err("called off".into());
            }
            before += size;
            tell(before);
        }
        Ok(())
    }

    fn open_arrival(&self, id: u64) {
        let Some(arrival) = self.all.lock().unwrap().kept.arrivals.iter().find(|one| one.id == id).cloned() else { return };
        let Some(downloads) = win32::downloads() else { return };
        let path = arrival.path.filter(|path| path.is_file()).or_else(|| place_of(&downloads, &arrival.name, arrival.bytes));
        match path {
            Some(path) if may_open(&arrival.name, win32::is_dangerous) => win32::open_file(&path),
            // What could do harm is only shown.
            Some(path) => win32::show_in_folder(&path),
            None => win32::open_file(&downloads),
        }
    }
}

/// Reads the tailnet whenever something changes, until the app ends. Rests until the web side listens.
pub fn follow(app: &AppHandle, wakes: &Receiver<Wake>) {
    let keeper = app.state::<Keeper>();
    let wake = |wake: Wake| {
        let sender = Mutex::new(keeper.wake.clone());
        move || {
            let _ = sender.lock().unwrap().send(wake);
        }
    };
    let network = win32::Network::new(wake(Wake::Network));
    win32::follow_resume(wake(Wake::Resume));
    while !matches!(wakes.recv(), Ok(Wake::Announce)) {}
    keeper.listening.store(true, Ordering::Relaxed);
    let mut watcher = Watcher::default();
    let (mut read, mut read_rest) = (None::<Instant>, None::<Instant>);
    // When something told of is read.
    let mut due = Some(Instant::now());
    loop {
        let (phase, watched) = {
            let all = keeper.all.lock().unwrap();
            (all.status.phase, all.watched)
        };
        let resting = match due {
            Some(due) => due.saturating_duration_since(Instant::now()),
            None => rest(phase, watched, keeper.hears.load(Ordering::Relaxed), watcher.is_unsure()),
        };
        let mut full = false;
        match wakes.recv_timeout(resting) {
            Ok(Wake::Told | Wake::Network) => {
                let gap = if watched { GAP_WATCHED } else { GAP };
                due = due.or(Some(read.map_or_else(Instant::now, |at| at + gap)));
                continue;
            }
            Ok(Wake::Announce | Wake::Look | Wake::Resume) => full = true,
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        let with_rest = full || read_rest.is_none_or(|at| at.elapsed() >= EVERY_REST);
        keeper.read(app, &mut watcher, network.online(), with_rest);
        (read, due) = (Some(Instant::now()), None);
        if with_rest {
            read_rest = read;
        }
    }
}

/// What `debug watch-ipn` tells, as far as it matters here.
#[derive(Deserialize)]
struct Told {
    #[serde(rename = "IncomingFiles")]
    incoming: Option<Vec<Value>>,
}

/// Listens to what the app tells of changes, until the island ends.
pub fn listen(app: &AppHandle) {
    let keeper = app.state::<Keeper>();
    let mut pause = START_AGAIN;
    loop {
        let begun = Instant::now();
        if keeper.listening.load(Ordering::Relaxed)
            && let Some(program) = cli::find()
            && let Ok(mut asked) = Asked::new(&program, &["debug", "watch-ipn", "--initial"])
            && let Some(output) = asked.output()
        {
            let mut output = BufReader::new(output);
            skip_words(&mut output);
            let mut arriving = Arriving::default();
            for told in serde_json::Deserializer::from_reader(output).into_iter::<Told>() {
                let Ok(told) = told else { break };
                keeper.hears.store(true, Ordering::Relaxed);
                let files = told.incoming.map(|files| arriving.take(cli::parse_incoming(&files))).unwrap_or_default();
                if let Some(event) = keeper.change(app, |all| all.arrive(&files, now())) {
                    Keeper::tell(app, &event);
                }
                keeper.wake(Wake::Told);
            }
            asked.job.end();
            keeper.hears.store(false, Ordering::Relaxed);
            keeper.wake(Wake::Told);
        }
        // One that worked for long is started again soon.
        pause = if begun.elapsed() > START_LATEST { START_AGAIN } else { (pause * 2).min(START_LATEST) };
        thread::sleep(if keeper.listening.load(Ordering::Relaxed) { pause } else { Duration::from_secs(1) });
    }
}

/// It greets before it begins with what it tells.
fn skip_words(from: &mut impl BufRead) {
    while let Ok(piece) = from.fill_buf() {
        let (length, at) = (piece.len(), piece.iter().position(|byte| *byte == b'{'));
        from.consume(at.unwrap_or(length));
        if at.is_some() || length == 0 {
            return;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn device(id: &str) -> Device {
        Device { id: id.into(), name: id.into(), address: format!("{id}.sirket.ts.net"), ip: "100.101.12.4".into(), system: "linux".into(), online: true, ..Device::default() }
    }

    fn running() -> All {
        let status = Status { phase: Phase::Running, names: true, own: Some(Device { user: 7, ..device("deniz-pc") }), devices: vec![device("prod-web")], ..Status::default() };
        All { status, prefs: Prefs { wanted: true, own_server: true, ..Prefs::default() }, ..All::default() }
    }

    fn look(now: u64, phase: Phase) -> Look<'static> {
        Look { now, phase, wanted: true, open: true, online: true, exit: None }
    }

    #[test]
    fn a_lost_connection_is_told_once_it_lasts() {
        let mut watcher = Watcher::default();
        // It was never there.
        assert!(watcher.look(&look(0, Phase::Closed)).is_empty() && !watcher.is_unsure());
        watcher.look(&look(0, Phase::Running));
        assert!(watcher.look(&look(1000, Phase::Starting)).is_empty() && watcher.is_unsure());
        assert!(watcher.look(&look(5000, Phase::Running)).is_empty() && !watcher.is_unsure());
        watcher.look(&look(6000, Phase::SignedOut));
        assert_eq!(watcher.look(&look(16_000, Phase::SignedOut)), [Event::TailscaleLost]);
        assert!(watcher.look(&look(40_000, Phase::SignedOut)).is_empty());
    }

    #[test]
    fn what_the_user_did_is_not_told() {
        let mut watcher = Watcher { was_up: true, ..Watcher::default() };
        for now in [0, 20_000] {
            assert!(watcher.look(&Look { wanted: false, ..look(now, Phase::Stopped) }).is_empty());
        }
        let mut watcher = Watcher { was_up: true, ..Watcher::default() };
        for now in [0, 20_000] {
            assert!(watcher.look(&Look { open: false, ..look(now, Phase::Closed) }).is_empty());
        }
    }

    #[test]
    fn without_the_internet_nothing_is_told() {
        let mut watcher = Watcher { was_up: true, ..Watcher::default() };
        for now in [0, 20_000] {
            assert!(watcher.look(&Look { online: false, ..look(now, Phase::Starting) }).is_empty());
        }
        // The time begins when the internet is back.
        assert!(watcher.look(&look(30_000, Phase::Starting)).is_empty());
        assert_eq!(watcher.look(&look(40_000, Phase::Starting)), [Event::TailscaleLost]);
    }

    #[test]
    fn an_exit_node_that_is_down_is_told_once() {
        let mut watcher = Watcher::default();
        let exit = Exit { id: "a".into(), name: "frankfurt-exit".into(), down: true };
        let mut at = |now: u64, exit: &Exit| watcher.look(&Look { exit: Some(exit), ..look(now, Phase::Running) });
        assert!(at(0, &exit).is_empty());
        assert_eq!(at(5000, &exit), [Event::TailscaleExitDown { device: "frankfurt-exit".into() }]);
        assert!(at(60_000, &exit).is_empty());
        assert!(at(61_000, &Exit { down: false, ..exit.clone() }).is_empty());
        assert!(at(62_000, &exit).is_empty());
        assert_eq!(at(70_000, &exit).len(), 1);
        // Another one has its own time.
        assert!(at(71_000, &Exit { id: "b".into(), ..exit.clone() }).is_empty());
    }

    #[test]
    fn the_end_of_the_key_is_told_once_a_day() {
        let mut all = running();
        assert_eq!(all.key_event(0, 1), None);
        all.status.own.as_mut().unwrap().expires = Some(8 * DAY);
        assert_eq!(all.key_event(0, 1), None);
        assert!(all.key_event(2 * DAY, 2).is_some());
        assert_eq!(all.key_event(2 * DAY, 2), None);
        assert!(all.key_event(3 * DAY, 3).is_some());
        // It has ended.
        assert_eq!(all.key_event(9 * DAY, 9), None);
    }

    fn incoming(name: &str, done: bool) -> Incoming {
        Incoming { name: name.into(), started: "s".into(), bytes: 10, done, path: None }
    }

    #[test]
    fn files_that_come_together_are_told_together() {
        let mut arriving = Arriving::default();
        assert!(arriving.take(vec![incoming("a.pdf", false)]).is_empty());
        assert!(arriving.take(vec![incoming("a.pdf", true), incoming("b.pdf", false)]).is_empty());
        let here = arriving.take(vec![incoming("a.pdf", true), incoming("b.pdf", true)]);
        assert_eq!(here.iter().map(|file| file.name.as_str()).collect::<Vec<_>>(), ["a.pdf", "b.pdf"]);
        assert!(arriving.take(vec![incoming("b.pdf", true)]).is_empty());
        let mut all = running();
        assert_eq!(all.arrive(&here, 1000), Some(Event::TailscaleFiles { arrival: 1001, name: "a.pdf".into(), count: 2, bytes: 20 }));
        all.arrive(&here, 1000);
        let ids = all.kept.arrivals.iter().map(|one| one.id).collect::<std::collections::HashSet<_>>();
        assert_eq!((ids.len(), all.arrive(&[], 1000)), (4, None));
    }

    #[test]
    fn where_a_file_that_came_lies() {
        let folder = Folder(std::env::temp_dir().join(format!("knoll-tailscale-{}", std::process::id())));
        fs::create_dir_all(&folder.0).unwrap();
        for (name, text) in [("rapor.pdf", "old one"), ("rapor (1).pdf", "new"), ("rapor.txt", "new")] {
            fs::write(folder.0.join(name), text).unwrap();
        }
        assert_eq!(place_of(&folder.0, "rapor.pdf", 3), Some(folder.0.join("rapor (1).pdf")));
        assert_eq!(place_of(&folder.0, "rapor.pdf", 4), None);
        assert_eq!(place_of(&folder.0, "..", 3), None);
    }

    #[test]
    fn who_goes_to_ssh() {
        assert!(["deploy", "deniz@sirket.com", "a.b-c_1", r"SIRKET\deniz"].into_iter().all(is_user));
        assert!(!["", "-oProxyCommand=calc", "a b", "a;b", "a\"b", "@x"].into_iter().any(is_user));
        assert!(is_host("prod-web.sirket.ts.net") && is_host("100.1.1.1") && !is_host("-x") && !is_host("a b") && !is_host(""));
        assert!(takes_ssh("linux") && takes_ssh("macOS") && !takes_ssh("windows") && !takes_ssh("iOS"));
    }

    #[test]
    fn what_shares_a_port() {
        let mut all = running();
        let plan = |all: &All, port, funnel| all.plan(port, funnel).map(|(plan, _)| (plan.command, plan.address)).unwrap();
        assert_eq!(plan(&all, 5173, false), ("tailscale serve --bg 5173".into(), "https://deniz-pc.sirket.ts.net".into()));
        assert_eq!(plan(&all, 3000, true).0, "tailscale funnel --bg 3000");
        all.shares = vec![Share { port: 5173, outside: 443, address: String::new(), funnel: false }];
        assert_eq!(plan(&all, 3000, true), ("tailscale funnel --bg --https=8443 3000".into(), "https://deniz-pc.sirket.ts.net:8443".into()));
        // The same one again changes nothing; another way of it is a share of its own.
        assert_eq!(plan(&all, 5173, false).0, "tailscale serve --bg 5173");
        assert_eq!(plan(&all, 5173, true).0, "tailscale funnel --bg --https=8443 5173");
        all.shares = OUTSIDE.map(|outside| Share { port: outside, outside, address: String::new(), funnel: true }).into();
        assert!(all.plan(3000, true).is_none());
        assert_eq!(plan(&all, 3000, false).0, "tailscale serve --bg --https=8444 3000");
    }

    #[test]
    fn what_shows_of_a_device() {
        let mut all = running();
        all.kept.pins.push("prod-web.sirket.ts.net".into());
        all.pings.insert("prod-web".into(), Pinged { at: Instant::now(), found: Some((Way::Relay, 32)) });
        let shown = all.shown();
        let web = &shown.devices[0];
        assert_eq!((web.pinned, web.way, web.latency, web.mine, web.host.as_str()), (true, Some(Way::Relay), Some(32), false, "prod-web.sirket.ts.net"));
        all.status.names = false;
        all.status.devices[0].online = false;
        let web = &all.shown().devices[0];
        assert_eq!((web.way, web.latency, web.host.as_str()), (None, None, "100.101.12.4"));
        all.prefs.exit = Some("gone".into());
        assert_eq!(all.shown().exit, Some(Exit { id: "gone".into(), name: String::new(), down: false }));
        all.prefs.own_server = false;
        assert_eq!(all.shown().sharing, Sharing::Server);
    }

    #[test]
    fn what_comes_before_the_first_message() {
        let mut from = BufReader::new("Connected.\n{\"a\":1}".as_bytes());
        skip_words(&mut from);
        let mut left = String::new();
        from.read_line(&mut left).unwrap();
        assert_eq!(left, "{\"a\":1}");
    }

    #[test]
    fn how_often_it_is_read() {
        assert_eq!(rest(Phase::Running, false, true, false), EVERY);
        assert_eq!(rest(Phase::Running, false, false, false), EVERY_ALONE);
        assert_eq!(rest(Phase::Running, true, true, false), EVERY_WATCHED);
        assert_eq!(rest(Phase::Running, false, true, true), LOOK_AGAIN);
    }
}
