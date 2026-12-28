//! YouTube Music, which the island plays itself: its page is open in a hidden window of its own, but only while it is
//! needed, because it costs about 450 MB (decision 048).
//!
//! `youtube.js` runs in the page and tells what it shows; Windows tells of the song and takes the controls, as with any
//! other player (`music.rs`). One thread owns the window. The page has none of the island's commands: it is not in
//! `capabilities/`. The session is WebView2's own, in a folder that signing out deletes. See docs/tabs/music.md.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::music::{self, Repeat, Volume};
use crate::playlists::{LIKED, NEXT, Playlist, Track, choose, is_picture};
use crate::{files, trace, win32};

const SCRIPT: &str = include_str!("youtube.js");
const HOME: &str = "https://music.youtube.com/";
/// Google's own page, which goes on to YouTube Music.
const SIGN_IN: &str = "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26next%3Dhttps%253A%252F%252Fmusic.youtube.com%252F";
/// It plays without a click, as nobody can click in a hidden window. The rest is what Tauri asks for by itself.
const BROWSER: &str = "--autoplay-policy=no-user-gesture-required --disable-features=msWebOOUI,msPdfOOUI";
/// What the page calls the playlist of the liked songs.
const LIKED_LIST: &str = "LM";
/// The player is closed after this long without a sound.
const REST: Duration = Duration::from_secs(5 * 60);
/// A page that has not done its work by then never will.
const PATIENCE: Duration = Duration::from_secs(30);
/// How long the island tells that a playlist did not start.
const TELLS: Duration = Duration::from_secs(6);
/// How often the page is asked: until it plays, and after that.
const SOON: Duration = Duration::from_millis(250);
const CALM: Duration = Duration::from_secs(1);
const ANSWER: Duration = Duration::from_secs(3);
/// The playlists are read again, when a song plays or the user chooses among them, this long after the last time.
const OLD: Duration = Duration::from_secs(10 * 60);
/// The page is asked for them once it plays, so that they do not hold up the song. In seconds.
const PLAYS_WELL: f64 = 2.0;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum Link {
    #[default]
    Off,
    /// The window for signing in is open.
    Waiting,
    On,
    /// Google ended the session.
    Ended,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Player {
    #[default]
    Closed,
    /// A playlist or a song was asked for, and does not play yet.
    Opening,
    Open,
    /// It did not start.
    Failed,
}

/// Sent to the web side as `island://youtube`; the same as in src/music/youtube.ts.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YouTube {
    link: Link,
    account: Option<String>,
    /// The playlists could not be read.
    problem: bool,
    /// The liked songs first.
    playlists: Vec<Playlist>,
    /// The ids of the playlists shown in the tab, in order.
    chosen: Vec<String>,
    player: Player,
    /// A song was left, and can go on where it was.
    resumes: bool,
    /// The id of the playlist that plays, or was asked for.
    from: Option<String>,
    queue: Vec<Track>,
    /// The title of the song that `liked` and the queue belong to.
    song: Option<String>,
    liked: Option<bool>,
    /// The picture of a song that does not play yet: it was asked for, or comes after an advertisement.
    cover: Option<String>,
}

/// The song that was left.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Last {
    id: String,
    list: Option<String>,
    /// In seconds.
    position: f64,
}

/// Kept in the file. The session is not in it.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    link: Link,
    account: Option<String>,
    playlists: Vec<Playlist>,
    /// `None` until the user has changed it.
    chosen: Option<Vec<String>>,
    last: Option<Last>,
    /// What the user made it, in percent: a new window does not know.
    volume: Option<u8>,
}

/// What the user does in the tab.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    SignIn,
    /// Stops waiting for the user.
    Cancel,
    SignOut,
    ReadPlaylists,
    Play { id: String },
    /// Goes on with the song that was left.
    Resume,
    /// Plays a song of the queue.
    Jump { id: String },
    Like { on: bool },
    Choose { chosen: Vec<String> },
}

/// What the page adds to what Windows tells of the island's own player.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Own {
    /// The page has told of itself. Before that nobody knows whether a song or an advertisement comes.
    pub known: bool,
    /// The title the page gave Windows.
    pub told: Option<String>,
    /// An advertisement plays; the title and the artist of the song after it.
    pub ad: Option<(String, String)>,
    pub shuffle: bool,
    pub repeat: Repeat,
}

/// What wakes the player's thread.
pub enum Wake {
    Do(Action),
    Shuffle(bool),
    Repeat(Repeat),
    /// The new volume goes back.
    Turn(Volume, Sender<Option<u8>>),
    /// Music began in another player.
    OtherPlays,
    /// Windows tells of something new: the page is asked at once, and it is said when that is done.
    Look(Sender<()>),
}

/// A song of the page's queue.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(default)]
struct Row {
    id: Option<String>,
    title: Option<String>,
    artist: Option<String>,
    /// Like "3:58".
    length: Option<String>,
    picture: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(default)]
struct List {
    id: String,
    name: Option<String>,
    /// The end of the line under its name, like "48 songs".
    about: Option<String>,
    picture: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(default)]
struct Library {
    failed: bool,
    playlists: Vec<List>,
    /// Of the liked songs, like "312 songs".
    liked: Option<String>,
    account: Option<String>,
}

/// What `youtube.js` tells.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Page {
    signed_in: Option<bool>,
    told: Option<String>,
    id: Option<String>,
    list: Option<String>,
    paused: Option<bool>,
    /// In seconds.
    position: Option<f64>,
    ad: bool,
    liked: Option<bool>,
    shuffle: bool,
    repeat: Option<String>,
    volume: Option<f64>,
    now: Option<Row>,
    next: Vec<Option<Row>>,
    reading: bool,
    library: Option<Library>,
}

/// The names YouTube gives songs and playlists. They go into an address.
fn is_id(text: &str) -> bool {
    (1..=80).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// "3:58" and "1:02:03", in milliseconds.
fn length_of(text: &str) -> u64 {
    text.split(':').try_fold(0, |all, part| Some(all * 60 + part.trim().parse::<u64>().ok()?)).unwrap_or(0) * 1000
}

/// The number in "48 songs" or "1.234 şarkı", in any language; nothing in "Auto playlist" or "1.2M views".
fn count_of(text: &str) -> Option<u32> {
    let number = text.split_whitespace().find(|word| word.starts_with(|c: char| c.is_ascii_digit()))?;
    if !number.chars().all(|c| c.is_ascii_digit() || matches!(c, '.' | ',')) {
        return None;
    }
    number.chars().filter(char::is_ascii_digit).collect::<String>().parse().ok()
}

fn picture_of(address: &Option<String>) -> Option<String> {
    address.clone().filter(|address| is_picture(address))
}

impl Row {
    fn track(&self) -> Option<Track> {
        Some(Track {
            id: self.id.clone().filter(|id| is_id(id)),
            title: self.title.clone()?,
            artist: self.artist.clone().unwrap_or_default(),
            length: self.length.as_deref().map_or(0, length_of),
            picture: picture_of(&self.picture),
        })
    }
}

impl Library {
    fn playlists(&self) -> Vec<Playlist> {
        let count = self.liked.as_deref().and_then(count_of);
        let liked = Playlist { id: LIKED.into(), name: String::new(), count, picture: None };
        let playlist = |list: &List| {
            // The liked songs are in the list too, under the name of the page's language.
            (is_id(&list.id) && list.id != LIKED_LIST).then_some(())?;
            Some(Playlist {
                id: list.id.clone(),
                name: list.name.clone()?,
                count: list.about.as_deref().and_then(count_of),
                picture: picture_of(&list.picture),
            })
        };
        std::iter::once(liked).chain(self.playlists.iter().filter_map(playlist)).collect()
    }
}

impl Page {
    /// Sound comes out, of a song or of an advertisement.
    fn plays(&self) -> bool {
        self.paused == Some(false) && self.position.is_some_and(|position| position > 0.0)
    }

    /// The playlist it plays from, if it is one of these.
    fn from(&self, playlists: &[Playlist]) -> Option<String> {
        let list = self.list.as_deref()?;
        let id = if list == LIKED_LIST { LIKED } else { list };
        playlists.iter().any(|playlist| playlist.id == id).then(|| id.into())
    }

    fn own(&self) -> Own {
        let after = || self.now.as_ref().and_then(Row::track).map_or_else(Default::default, |now| (now.title, now.artist));
        Own {
            known: true,
            told: self.told.clone(),
            ad: self.ad.then(after),
            shuffle: self.shuffle,
            repeat: match self.repeat.as_deref() {
                Some("ONE") => Repeat::One,
                Some("ALL") => Repeat::All,
                _ => Repeat::Off,
            },
        }
    }

    fn last(&self) -> Option<Last> {
        let id = self.id.clone().filter(|id| !self.ad && is_id(id))?;
        Some(Last { id, list: self.list.clone().filter(|list| is_id(list)), position: self.position.unwrap_or(0.0) })
    }
}

fn list_address(id: &str) -> String {
    format!("{HOME}watch?list={}", if id == LIKED { LIKED_LIST } else { id })
}

fn song_address(id: &str, list: Option<&str>) -> String {
    format!("{HOME}watch?v={id}{}", list.map(|list| format!("&list={list}")).unwrap_or_default())
}

/// What a window is open for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Goal {
    SignIn,
    /// The account and the playlists.
    Read,
    Play,
}

/// Why a window is closed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum End {
    Done,
    /// Long without a sound.
    Rest,
    /// The session is over.
    SignedOut,
    Failed,
}

/// What follows from what the page tells.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Step {
    /// The user has signed in: the window is not theirs any more.
    SignedIn,
    /// Asks the page for the playlists.
    Read,
    /// The playlists are there.
    Take,
    /// To this second.
    Seek(f64),
    Close(End),
}

/// How far an open window is.
#[derive(Clone, Debug)]
struct Life {
    goal: Goal,
    since: Instant,
    /// It has played.
    began: bool,
    /// Since when there is no sound.
    silent: Option<Instant>,
    /// The playlists are known.
    read: bool,
    /// The song that goes on, and from which second.
    seek: Option<(String, f64)>,
}

impl Life {
    fn new(goal: Goal, now: Instant) -> Self {
        Self { goal, since: now, began: false, silent: None, read: false, seek: None }
    }

    fn rest(&self) -> Duration {
        if self.goal == Goal::Play && !self.began { SOON } else { CALM }
    }

    /// `page`: nothing on another site, or while the page loads.
    fn hear(&mut self, page: Option<&Page>, now: Instant) -> Vec<Step> {
        let late = now >= self.since + PATIENCE;
        let signed_in = page.and_then(|page| page.signed_in);
        let mut steps = Vec::new();
        if self.goal == Goal::SignIn {
            // The user may take as long as they like.
            if signed_in != Some(true) {
                return steps;
            }
            *self = Self::new(Goal::Read, now);
            steps.push(Step::SignedIn);
        } else if signed_in == Some(false) {
            return vec![Step::Close(End::SignedOut)];
        }
        let Some(page) = page else {
            let silent = *self.silent.get_or_insert(now);
            if late && !self.began {
                steps.push(Step::Close(End::Failed));
            } else if self.began && now >= silent + REST {
                steps.push(Step::Close(End::Rest));
            }
            return steps;
        };
        if !self.read {
            let ready = signed_in == Some(true) && (self.goal == Goal::Read || page.position.is_some_and(|at| self.began && at > PLAYS_WELL));
            if let Some(library) = &page.library {
                self.read = true;
                steps.push(Step::Take);
                if self.goal == Goal::Read {
                    steps.push(Step::Close(if library.failed { End::Failed } else { End::Done }));
                }
            } else if ready && !page.reading {
                steps.push(Step::Read);
            } else if self.goal == Goal::Read && now >= self.since + PATIENCE {
                steps.push(Step::Close(End::Failed));
            }
        }
        if self.goal == Goal::Play {
            if page.plays() {
                (self.began, self.silent) = (true, None);
            } else {
                let silent = *self.silent.get_or_insert(now);
                if !self.began && late {
                    steps.push(Step::Close(End::Failed));
                } else if self.began && now >= silent + REST {
                    steps.push(Step::Close(End::Rest));
                }
            }
            if self.began
                && !page.ad
                && let Some((_, to)) = self.seek.take_if(|(id, _)| page.id.as_ref() == Some(id))
            {
                steps.push(Step::Seek(to));
            }
        }
        steps
    }
}

const FILE: &str = "youtube.json";
/// A file that could not be read is moved here, not lost.
const BROKEN: &str = "youtube.broken.json";
/// WebView2's own files, with the session.
const SESSION: &str = "YouTube Music";

fn load(dir: &Path) -> Kept {
    let file = dir.join(FILE);
    let Ok(text) = fs::read_to_string(&file) else { return Kept::default() };
    serde_json::from_str(&text).unwrap_or_else(|_| {
        let _ = fs::rename(&file, dir.join(BROKEN));
        Kept::default()
    })
}

struct Open {
    window: WebviewWindow,
    life: Life,
    last: Option<Last>,
}

impl Open {
    /// Has the page do something, and gives what it shows then.
    fn ask(&self, what: &str, value: Value) -> Option<Page> {
        // The words above the function are not a part of it.
        let script = &SCRIPT[SCRIPT.find("(ask, value)")?..];
        let (done, answer) = mpsc::channel();
        let call = format!("({})({}, {value})", script.trim_end(), json!(what));
        self.window
            .eval_with_callback(call, move |told| {
                let _ = done.send(told);
            })
            .ok()?;
        serde_json::from_str::<Option<Page>>(&answer.recv_timeout(ANSWER).ok()?).ok()?
    }
}

/// YouTube Music of the running app.
pub struct Keeper {
    youtube: Mutex<YouTube>,
    kept: Mutex<Kept>,
    own: Mutex<Option<Own>>,
    /// When the playlists were read last.
    read_at: Mutex<Option<Instant>>,
    /// Each window has a name of its own: the one before may still be closing.
    windows: AtomicU32,
    folder: PathBuf,
    wake: Sender<Wake>,
}

impl Keeper {
    pub fn new(folder: PathBuf, wake: Sender<Wake>) -> Self {
        let kept = load(&folder);
        let youtube = YouTube {
            link: kept.link,
            account: kept.account.clone(),
            chosen: choose(&kept.playlists, kept.chosen.as_deref()),
            playlists: kept.playlists.clone(),
            resumes: kept.link == Link::On && kept.last.is_some(),
            ..YouTube::default()
        };
        Self { youtube: Mutex::new(youtube), kept: Mutex::new(kept), own: Mutex::new(None), read_at: Mutex::new(None), windows: AtomicU32::new(0), folder, wake }
    }

    pub fn youtube(&self) -> YouTube {
        self.youtube.lock().unwrap().clone()
    }

    /// `None` while the player is closed.
    pub fn own(&self) -> Option<Own> {
        self.own.lock().unwrap().clone()
    }

    pub fn wake(&self, wake: Wake) {
        // Fails only once the player's thread has ended, and then there is no player.
        let _ = self.wake.send(wake);
    }

    /// Turns the player's own volume, and gives the new one.
    pub fn turn(&self, volume: Volume) -> Option<u8> {
        let (answer, answers) = mpsc::channel();
        self.wake.send(Wake::Turn(volume, answer)).ok()?;
        answers.recv_timeout(Duration::from_secs(2)).ok()?
    }

    /// Asks the page how it is now, and waits for it.
    pub fn look_now(&self) {
        let (done, looked) = mpsc::channel();
        self.wake(Wake::Look(done));
        let _ = looked.recv_timeout(Duration::from_secs(1));
    }

    fn change(&self, app: &AppHandle, change: impl FnOnce(&mut YouTube)) {
        let mut youtube = self.youtube.lock().unwrap();
        let before = youtube.clone();
        change(&mut youtube);
        if *youtube != before {
            let _ = app.emit("island://youtube", &*youtube);
        }
    }

    fn keep(&self, change: impl FnOnce(&mut Kept)) {
        let mut kept = self.kept.lock().unwrap();
        let before = kept.clone();
        change(&mut kept);
        if *kept != before {
            let written = serde_json::to_string(&*kept).map_err(io::Error::from);
            if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                eprintln!("the YouTube Music settings could not be written: {error}");
            }
        }
    }

    fn set_own(&self, app: &AppHandle, own: Option<Own>) {
        let before = std::mem::replace(&mut *self.own.lock().unwrap(), own.clone());
        if before != own {
            app.state::<music::Keeper>().look_again();
        }
    }

    fn open(&self, app: &AppHandle, address: &str, life: Life) -> Option<Open> {
        let seen = life.goal == Goal::SignIn;
        let label = format!("youtube-{}", self.windows.fetch_add(1, Ordering::Relaxed));
        let size = if seen { (520.0, 720.0) } else { (1000.0, 700.0) };
        let built = address.parse::<Url>().map_err(|error| error.to_string()).and_then(|address| {
            WebviewWindowBuilder::new(app, label, WebviewUrl::External(address))
                .title("YouTube Music")
                .inner_size(size.0, size.1)
                .center()
                .visible(seen)
                .focused(seen)
                .skip_taskbar(!seen)
                .data_directory(self.folder.join(SESSION))
                .additional_browser_args(BROWSER)
                .on_navigation(|to| matches!(to.scheme(), "https" | "about"))
                .on_new_window(|_, _| NewWindowResponse::Deny)
                .on_download(|_, _| false)
                .build()
                .map_err(|error| error.to_string())
        });
        trace::mark("youtube", format_args!("open {:?}", life.goal));
        match built {
            Ok(window) => {
                let id = app.config().identifier.clone();
                let named = window.with_webview(move |page| {
                    if let Err(error) = win32::name_player(&page, &id) {
                        eprintln!("Windows does not call the player by the island's name: {error}");
                    }
                });
                if let Err(error) = named {
                    eprintln!("the page of YouTube Music could not be named: {error}");
                }
                Some(Open { window, life, last: None })
            }
            Err(error) => {
                eprintln!("the window of YouTube Music could not open: {error}");
                None
            }
        }
    }

    /// Closes the window, and with it everything of the page: its memory is free a moment later.
    fn close(&self, app: &AppHandle, open: &mut Option<Open>, end: End) {
        let Some(closed) = open.take() else { return };
        trace::mark("youtube", format_args!("close {end:?}"));
        let _ = closed.window.destroy();
        let played = closed.life.goal == Goal::Play;
        self.keep(|kept| {
            if let Some(last) = closed.last {
                kept.last = Some(last);
            }
            if end == End::SignedOut {
                kept.link = Link::Ended;
            }
        });
        let (link, resumes) = {
            let kept = self.kept.lock().unwrap();
            (kept.link, kept.link == Link::On && kept.last.is_some())
        };
        self.change(app, |youtube| {
            youtube.link = link;
            youtube.resumes = resumes;
            youtube.player = if played && end == End::Failed { Player::Failed } else { Player::Closed };
            youtube.liked = None;
            youtube.cover = None;
            if closed.life.goal == Goal::Read {
                youtube.problem = end == End::Failed;
            }
            if played && end == End::Failed {
                youtube.queue.clear();
            }
        });
        self.set_own(app, None);
    }

    /// Deletes the session. The page's programs end a moment after their window, and hold its files until then.
    fn forget_session(&self) -> bool {
        let session = self.folder.join(SESSION);
        for _ in 0..40 {
            match fs::remove_dir_all(&session) {
                Err(error) if error.kind() != io::ErrorKind::NotFound => thread::sleep(Duration::from_millis(250)),
                _ => return true,
            }
        }
        eprintln!("the session of YouTube Music could not be deleted");
        false
    }

    fn play(&self, app: &AppHandle, open: &mut Option<Open>, address: &str, seek: Option<(String, f64)>) {
        if self.youtube().link != Link::On {
            return;
        }
        // Two songs at once would only be noise.
        app.state::<music::Keeper>().quiet();
        self.change(app, |youtube| {
            (youtube.player, youtube.liked, youtube.cover) = (Player::Opening, None, None);
        });
        let life = Life { seek, ..Life::new(Goal::Play, Instant::now()) };
        let went = match (open.as_mut(), address.parse()) {
            (Some(open), Ok(address)) => {
                (open.life, open.last) = (life, None);
                open.window.navigate(address).is_ok()
            }
            _ => {
                *open = self.open(app, address, life);
                open.is_some()
            }
        };
        self.set_own(app, went.then(Own::default));
        if !went {
            self.close(app, open, End::Failed);
            self.change(app, |youtube| youtube.player = Player::Failed);
        }
    }

    fn act(&self, app: &AppHandle, open: &mut Option<Open>, action: Action) {
        let goal = open.as_ref().map(|open| open.life.goal);
        match action {
            Action::SignIn => {
                if let Some(open) = open.as_ref().filter(|open| open.life.goal == Goal::SignIn) {
                    let _ = open.window.set_focus();
                    return;
                }
                self.close(app, open, End::Done);
                *open = self.open(app, SIGN_IN, Life::new(Goal::SignIn, Instant::now()));
                let link = if open.is_some() { Link::Waiting } else { self.kept.lock().unwrap().link };
                self.change(app, |youtube| (youtube.link, youtube.problem) = (link, false));
            }
            Action::Cancel if goal == Some(Goal::SignIn) => {
                self.close(app, open, End::Done);
                self.tidy();
            }
            Action::Cancel => {}
            Action::SignOut => {
                self.close(app, open, End::Done);
                // Shown until it is deleted: a session that nobody sees would be worse.
                if self.forget_session() {
                    self.keep(|kept| *kept = Kept::default());
                    *self.read_at.lock().unwrap() = None;
                    self.change(app, |youtube| *youtube = YouTube::default());
                }
            }
            Action::ReadPlaylists => {
                let YouTube { link, problem, .. } = self.youtube();
                let new = !problem && self.read_at.lock().unwrap().is_some_and(|at| at.elapsed() < OLD);
                if open.is_none() && link == Link::On && !new {
                    self.change(app, |youtube| youtube.problem = false);
                    *open = self.open(app, HOME, Life::new(Goal::Read, Instant::now()));
                    if open.is_none() {
                        self.change(app, |youtube| youtube.problem = true);
                    }
                }
            }
            Action::Play { id } if id == LIKED || is_id(&id) => {
                // The playlist is marked at once.
                self.change(app, |youtube| (youtube.from, youtube.queue, youtube.song) = (Some(id.clone()), Vec::new(), None));
                self.play(app, open, &list_address(&id), None);
            }
            Action::Play { .. } => {}
            Action::Resume => {
                let last = self.kept.lock().unwrap().last.clone();
                if let Some(last) = last.filter(|last| is_id(&last.id)) {
                    self.play(app, open, &song_address(&last.id, last.list.as_deref()), Some((last.id.clone(), last.position)));
                }
            }
            Action::Jump { id } if is_id(&id) => match open {
                Some(open) if open.life.goal == Goal::Play => {
                    // An advertisement plays to its end.
                    if !self.own().is_some_and(|own| own.ad.is_some()) {
                        open.ask("jump", json!(id));
                    }
                }
                _ => {
                    let list = self.kept.lock().unwrap().last.as_ref().and_then(|last| last.list.clone()).filter(|list| is_id(list));
                    self.play(app, open, &song_address(&id, list.as_deref()), None);
                    self.change(app, |youtube| {
                        let track = youtube.queue.iter().find(|track| track.id.as_ref() == Some(&id));
                        if let Some(Track { title, picture, .. }) = track.cloned() {
                            (youtube.song, youtube.cover) = (Some(title), picture);
                        }
                    });
                }
            },
            Action::Jump { .. } => {}
            Action::Like { on } => {
                if let Some(open) = open.as_ref().filter(|open| open.life.goal == Goal::Play) {
                    self.change(app, |youtube| youtube.liked = Some(on));
                    open.ask("like", json!(on));
                }
            }
            Action::Choose { chosen } => {
                self.keep(|kept| kept.chosen = Some(choose(&kept.playlists, Some(&chosen))));
                self.change(app, |youtube| youtube.chosen = choose(&youtube.playlists, Some(&chosen)));
            }
        }
    }

    fn take_up(&self, app: &AppHandle, open: &mut Option<Open>, wake: Wake) {
        let player = open.as_ref().filter(|open| open.life.goal == Goal::Play);
        match wake {
            Wake::Do(action) => self.act(app, open, action),
            Wake::Shuffle(on) => {
                player.map(|player| player.ask("shuffle", json!(on)));
            }
            Wake::Repeat(mode) => {
                let mode = match mode {
                    Repeat::Off => "NONE",
                    Repeat::One => "ONE",
                    Repeat::All => "ALL",
                };
                player.map(|player| player.ask("repeat", json!(mode)));
            }
            Wake::Turn(volume, answer) => {
                let page = player.and_then(|player| player.ask("volume", json!(volume)));
                let loud = page.and_then(|page| page.volume).map(|volume| volume.clamp(0.0, 100.0) as u8);
                if loud.is_some() && volume != Volume::By(0) {
                    // Written with the next song, or once the player closes: a drag changes it many times.
                    self.kept.lock().unwrap().volume = loud;
                }
                let _ = answer.send(loud);
            }
            Wake::OtherPlays if player.is_some() => self.close(app, open, End::Done),
            Wake::OtherPlays | Wake::Look(_) => {}
        }
    }

    /// Asks the page how it is, and does what follows.
    fn look(&self, app: &AppHandle, open: &mut Option<Open>) {
        let Some(now_open) = open.as_mut() else { return };
        if app.get_webview_window(now_open.window.label()).is_none() {
            // The user closed the window for signing in.
            self.close(app, open, End::Done);
            self.tidy();
            return;
        }
        if now_open.life.goal == Goal::SignIn && now_open.window.url().is_ok_and(|at| at.host_str() == Some("www.youtube.com") && at.path() == "/") {
            // Google may lead to YouTube itself, which has the same session.
            let _ = now_open.window.navigate(HOME.parse().expect("a plain address"));
        }
        if now_open.life.goal == Goal::Play && self.read_at.lock().unwrap().is_some_and(|at| at.elapsed() < OLD) {
            now_open.life.read = true;
        }
        let page = now_open.ask("", Value::Null);
        // Before it is heard.
        if now_open.life.goal == Goal::Play
            && !now_open.life.began
            && let Some(kept) = self.kept.lock().unwrap().volume
            && page.as_ref().and_then(|page| page.volume).is_some_and(|volume| volume as u8 != kept)
        {
            now_open.ask("volume", json!(Volume::To(kept.into())));
        }
        for step in now_open.life.hear(page.as_ref(), Instant::now()) {
            match step {
                Step::SignedIn => {
                    let _ = now_open.window.hide();
                    self.keep(|kept| kept.link = Link::On);
                    self.change(app, |youtube| (youtube.link, youtube.problem) = (Link::On, false));
                }
                Step::Read => {
                    now_open.ask("read", Value::Null);
                }
                Step::Take => {
                    if let Some(library) = page.as_ref().and_then(|page| page.library.as_ref()).filter(|library| !library.failed) {
                        *self.read_at.lock().unwrap() = Some(Instant::now());
                        self.show_library(app, library);
                    }
                }
                Step::Seek(to) => {
                    now_open.ask("seek", json!(to));
                }
                Step::Close(end) => {
                    self.close(app, open, end);
                    return;
                }
            }
        }
        if let Some(page) = page.filter(|_| now_open.life.goal == Goal::Play && now_open.life.began) {
            self.show_page(app, now_open, &page);
        }
    }

    fn show_library(&self, app: &AppHandle, library: &Library) {
        let playlists = library.playlists();
        let mut chosen = Vec::new();
        self.keep(|kept| {
            kept.playlists = playlists.clone();
            kept.account = library.account.clone().or(kept.account.take());
            chosen = choose(&playlists, kept.chosen.as_deref());
        });
        let account = self.kept.lock().unwrap().account.clone();
        self.change(app, |youtube| {
            (youtube.playlists, youtube.chosen, youtube.account, youtube.problem) = (playlists, chosen, account, false);
        });
    }

    fn show_page(&self, app: &AppHandle, open: &mut Open, page: &Page) {
        if let Some(last) = page.last().filter(|_| open.life.seek.is_none()) {
            // Written with each song, and with its second once the player closes.
            if open.last.as_ref().is_none_or(|before| before.id != last.id) {
                self.keep(|kept| kept.last = Some(last.clone()));
            }
            open.last = Some(last);
        }
        let own = page.own();
        self.change(app, |youtube| {
            youtube.player = Player::Open;
            // After its end the playlist goes on with songs that YouTube picks.
            youtube.from = page.from(&youtube.playlists);
            youtube.queue = page.next.iter().flatten().filter_map(Row::track).take(NEXT).collect();
            youtube.song = own.ad.as_ref().map(|(title, _)| title.clone()).or_else(|| own.told.clone());
            youtube.liked = page.liked.filter(|_| !page.ad);
            youtube.cover = page.now.as_ref().filter(|_| page.ad).and_then(|now| picture_of(&now.picture));
        });
        self.set_own(app, Some(own));
    }

    /// Without an account there is nothing to keep of the page.
    fn tidy(&self) {
        if self.kept.lock().unwrap().link == Link::Off && self.folder.join(SESSION).exists() {
            self.forget_session();
        }
    }
}

/// Owns the player until the app ends. Rests until the user asks for something, or a window is open.
pub fn follow(app: AppHandle, wakes: Receiver<Wake>) {
    let keeper = app.state::<Keeper>();
    keeper.tidy();
    let mut open: Option<Open> = None;
    loop {
        let failed = keeper.youtube().player == Player::Failed;
        let rest = open.as_ref().map(|open| open.life.rest()).or(failed.then_some(TELLS));
        let wake = match rest {
            None => match wakes.recv() {
                Ok(wake) => Some(wake),
                Err(_) => return,
            },
            Some(rest) => match wakes.recv_timeout(rest) {
                Ok(wake) => Some(wake),
                Err(RecvTimeoutError::Timeout) => None,
                Err(RecvTimeoutError::Disconnected) => return,
            },
        };
        let asked = if let Some(Wake::Look(done)) = &wake { Some(done.clone()) } else { None };
        match wake {
            Some(wake) => keeper.take_up(&app, &mut open, wake),
            None if failed && open.is_none() => keeper.change(&app, |youtube| (youtube.player, youtube.from) = (Player::Closed, None)),
            None => {}
        }
        keeper.look(&app, &mut open);
        if let Some(done) = asked {
            let _ = done.send(());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn page(change: impl FnOnce(&mut Page)) -> Page {
        let mut page = Page { signed_in: Some(true), id: Some("a".into()), ..Page::default() };
        change(&mut page);
        page
    }

    fn playing(position: f64) -> Page {
        page(|page| (page.paused, page.position, page.reading) = (Some(false), Some(position), true))
    }

    #[test]
    fn numbers_in_the_words_of_the_page() {
        assert_eq!(length_of("3:58"), 238_000);
        assert_eq!(length_of("1:02:03"), 3_723_000);
        assert_eq!(length_of("canlı"), 0);
        assert_eq!(count_of("48 songs"), Some(48));
        assert_eq!(count_of("1.234 şarkı"), Some(1234));
        assert_eq!(count_of("Oynatma listesi"), None);
        assert_eq!(count_of("1.2M views"), None);
    }

    #[test]
    fn only_names_of_youtube_go_into_an_address() {
        assert!(is_id("PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI"));
        assert!(!is_id("") && !is_id("a&b") && !is_id("https://example.com"));
        assert_eq!(list_address(LIKED), "https://music.youtube.com/watch?list=LM");
        assert_eq!(song_address("a-b", Some("PL1")), "https://music.youtube.com/watch?v=a-b&list=PL1");
        assert_eq!(song_address("a-b", None), "https://music.youtube.com/watch?v=a-b");
    }

    #[test]
    fn what_the_page_tells() {
        let told = r#"{"signedIn":true,"told":"Sürahi","id":"x1","list":"PL1","paused":false,"position":92.5,"ad":false,
            "liked":true,"shuffle":true,"repeat":"ALL","volume":100,"reading":false,"library":null,
            "now":{"id":"x1","title":"Sürahi","artist":"Sagopa Kajmer","length":"3:58","picture":null,"selected":true},
            "next":[null,{"id":"x2","title":"Nefret","artist":"Ezhel","length":"3:27","picture":"https://i.ytimg.com/vi/x2/a.jpg","selected":false}]}"#;
        let page = serde_json::from_str::<Option<Page>>(told).unwrap().unwrap();
        assert!(page.plays());
        assert_eq!(page.last(), Some(Last { id: "x1".into(), list: Some("PL1".into()), position: 92.5 }));
        assert_eq!(page.own(), Own { known: true, told: Some("Sürahi".into()), ad: None, shuffle: true, repeat: Repeat::All });
        let next: Vec<Track> = page.next.iter().flatten().filter_map(Row::track).collect();
        assert_eq!((next[0].id.as_deref(), next[0].length), (Some("x2"), 207_000));
        assert!(serde_json::from_str::<Option<Page>>("null").unwrap().is_none());
        let ad = Page { ad: true, ..page };
        assert_eq!(ad.own().ad, Some(("Sürahi".into(), "Sagopa Kajmer".into())));
        assert_eq!(ad.last(), None);
    }

    #[test]
    fn the_playlists() {
        let list = |id: &str, picture: &str| List { id: id.into(), name: Some(id.into()), about: Some("48 songs".into()), picture: Some(picture.into()) };
        let library = Library {
            liked: Some("312 songs".into()),
            playlists: vec![list("LM", ""), list("PL1", "https://yt3.googleusercontent.com/a"), list("PL2", "https://example.com/a"), list("a&b", "")],
            ..Library::default()
        };
        let found = library.playlists();
        assert_eq!(found.iter().map(|one| (one.id.as_str(), one.count)).collect::<Vec<_>>(), [(LIKED, Some(312)), ("PL1", Some(48)), ("PL2", Some(48))]);
        assert!(found[1].picture.is_some() && found[2].picture.is_none());
        assert_eq!(page(|page| page.list = Some("LM".into())).from(&found).as_deref(), Some(LIKED));
        assert_eq!(page(|page| page.list = Some("PL2".into())).from(&found).as_deref(), Some("PL2"));
        assert_eq!(page(|page| page.list = Some("RDAMVMx".into())).from(&found), None);
    }

    #[test]
    fn signing_in_waits_for_the_user_and_then_reads() {
        let start = Instant::now();
        let mut life = Life::new(Goal::SignIn, start);
        let later = start + Duration::from_secs(600);
        assert_eq!(life.hear(None, later), []);
        assert_eq!(life.hear(Some(&page(|page| page.signed_in = Some(false))), later), []);
        assert_eq!(life.hear(Some(&page(|_| {})), later), [Step::SignedIn, Step::Read]);
        assert_eq!(life.hear(Some(&page(|page| page.reading = true)), later), []);
        let library = |failed| page(|page| page.library = Some(Library { failed, ..Library::default() }));
        assert_eq!(life.clone().hear(Some(&library(false)), later), [Step::Take, Step::Close(End::Done)]);
        assert_eq!(life.clone().hear(Some(&library(true)), later), [Step::Take, Step::Close(End::Failed)]);
        assert_eq!(life.hear(None, later + PATIENCE), [Step::Close(End::Failed)]);
    }

    #[test]
    fn a_long_pause_closes_the_player() {
        let start = Instant::now();
        let mut life = Life::new(Goal::Play, start);
        assert_eq!(life.rest(), SOON);
        assert_eq!(life.hear(Some(&playing(1.0)), start), []);
        assert_eq!(life.rest(), CALM);
        let paused = Page { paused: Some(true), ..playing(1.0) };
        assert_eq!(life.hear(Some(&paused), start + PATIENCE), []);
        assert_eq!(life.hear(Some(&playing(2.0)), start + PATIENCE + CALM), []);
        let again = start + PATIENCE * 2;
        assert_eq!(life.hear(Some(&paused), again), []);
        assert_eq!(life.hear(Some(&paused), again + REST - CALM), []);
        assert_eq!(life.hear(Some(&paused), again + REST), [Step::Close(End::Rest)]);
    }

    #[test]
    fn what_never_plays_is_closed() {
        let start = Instant::now();
        let mut life = Life::new(Goal::Play, start);
        assert_eq!(life.hear(None, start), []);
        assert_eq!(life.hear(Some(&page(|page| page.paused = Some(true))), start + CALM), []);
        assert_eq!(life.hear(None, start + PATIENCE), [Step::Close(End::Failed)]);
        assert_eq!(life.hear(Some(&page(|page| page.signed_in = Some(false))), start + CALM), [Step::Close(End::SignedOut)]);
    }

    #[test]
    fn a_song_goes_on_where_it_was_but_after_the_ad() {
        let start = Instant::now();
        let mut life = Life { seek: Some(("a".into(), 92.5)), ..Life::new(Goal::Play, start) };
        assert_eq!(life.hear(Some(&Page { ad: true, ..playing(1.0) }), start), []);
        assert_eq!(life.hear(Some(&playing(0.2)), start), [Step::Seek(92.5)]);
        assert_eq!(life.hear(Some(&playing(93.0)), start), []);
    }

    #[test]
    fn the_playlists_are_read_once_the_song_plays_well() {
        let start = Instant::now();
        let mut life = Life::new(Goal::Play, start);
        let unread = |position| Page { reading: false, ..playing(position) };
        assert_eq!(life.hear(Some(&unread(1.0)), start), []);
        assert_eq!(life.hear(Some(&unread(3.0)), start), [Step::Read]);
        life.read = true;
        assert_eq!(life.hear(Some(&unread(4.0)), start), []);
    }

    #[test]
    fn what_the_web_side_sends() {
        let action = |text: &str| serde_json::from_str::<Action>(text).unwrap();
        assert_eq!(action(r#"{"do":"sign-in"}"#), Action::SignIn);
        assert_eq!(action(r#"{"do":"play","id":"liked"}"#), Action::Play { id: LIKED.into() });
        assert_eq!(action(r#"{"do":"jump","id":"x1"}"#), Action::Jump { id: "x1".into() });
    }
}
