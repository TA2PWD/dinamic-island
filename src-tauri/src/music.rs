//! What is playing, in every player Windows knows of: which one is shown, the song and its cover, and when
//! the closed island tells of it. Kept here and not by the tab, because the notch shows it too.
//!
//! `win32.rs` asks the players; the rules are here. See docs/tabs/music.md.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::in_front::{self, Front};
use crate::win32::{Media, MediaNews};
use crate::youtube::{self, Own};
use crate::{files, trace, win32};

/// A change is told once it has lasted this long: skipping quickly tells only of the last song, and the
/// pause some players make between two songs is not told.
const LASTS: Duration = Duration::from_millis(700);
/// A player tells of one change with several events; they are read together.
const GATHER: Duration = Duration::from_millis(60);
/// A position told anew that is this close to the counted one changes nothing, in milliseconds.
const STEADY: u64 = 700;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Repeat {
    #[default]
    Off,
    One,
    All,
}

/// What the player lets others do.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Can {
    pub toggle: bool,
    pub next: bool,
    pub previous: bool,
    pub seek: bool,
    pub shuffle: bool,
    pub repeat: bool,
}

/// One player, as Windows tells of it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Reading {
    pub id: String,
    /// The app's id in Windows, like "Spotify.exe".
    pub app: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub video: bool,
    pub playing: bool,
    /// Of the song, in milliseconds; 0 when it is not known.
    pub length: u64,
    /// In milliseconds, as it was at `at`, in milliseconds since the Unix epoch.
    pub position: u64,
    pub at: u64,
    pub rate: f64,
    pub shuffle: bool,
    pub repeat: Repeat,
    pub can: Can,
    /// Its cover is as wide as it is high.
    pub square: bool,
    /// The island plays it itself (`youtube.rs`).
    pub own: bool,
    /// An advertisement in the island's own player. Its title and artist are then those of the song after it.
    pub ad: bool,
}

/// The app Windows names for whatever plays in WebView2, unless its window was given a name.
const WEBVIEW: &str = "msedgewebview2.exe";

/// The app Windows names for the island's own player: `id`, the island's, given by `win32::name_player`. If that did not
/// work, it is among those of WebView2.
fn name_of_own<'a>(players: &[Reading], id: &'a str) -> &'a str {
    if players.iter().any(|player| player.app == id) { id } else { WEBVIEW }
}

/// Marks the island's own player among the others, and adds what its page tells. Without its name, another program may use
/// WebView2 too, so it is known by its title, and between two songs by `known`, its id until now. It is left out until its
/// page has told whether a song or an advertisement plays.
fn mark_own(players: &mut Vec<Reading>, id: &str, own: Option<&Own>, known: &mut Option<String>) {
    let Some(own) = own else {
        // Windows tells of it for a moment after its window has closed. Taken for a player of someone else, its song would
        // lose its service, and could not go on.
        let there = players.len();
        players.retain(|player| player.app != id && known.as_ref() != Some(&player.id));
        if players.len() == there {
            *known = None;
        }
        return;
    };
    let name = name_of_own(players, id);
    let ours = |player: &Reading| player.app.eq_ignore_ascii_case(name);
    if !own.known {
        players.retain(|player| !ours(player));
        return;
    }
    let find = |is: &dyn Fn(&Reading) -> bool| players.iter().position(|player| ours(player) && is(player));
    let at = find(&|player| own.told.as_ref() == Some(&player.title))
        .or_else(|| find(&|player| known.as_ref() == Some(&player.id)))
        .or_else(|| find(&|_| true));
    let Some(player) = at.map(|at| &mut players[at]) else { return };
    *known = Some(player.id.clone());
    player.own = true;
    (player.shuffle, player.repeat) = (own.shuffle, own.repeat);
    if let Some((title, artist)) = &own.ad {
        player.ad = true;
        (player.title, player.artist, player.album) = (title.clone(), artist.clone(), String::new());
        // Jumping or skipping would end the advertisement, and only YouTube may do that.
        player.can = Can { toggle: player.can.toggle, ..Can::default() };
    } else {
        (player.can.shuffle, player.can.repeat) = (true, true);
    }
}

/// A program that makes a sound.
#[derive(Clone, Debug, PartialEq)]
pub struct Sound {
    /// Its file, like "Spotify.exe".
    pub program: String,
    /// Its id in Windows, for an app from the Store.
    pub app: Option<String>,
}

/// The programs of the browsers. Firefox gives Windows a number in place of its name.
const BROWSERS: [&str; 7] = ["chrome", "msedge", "firefox", "brave", "opera", "vivaldi", "arc"];
const FIREFOX_ID: &str = "308046b0af4a39cb";

fn browser(app: &str) -> Option<&'static str> {
    let app = app.to_lowercase();
    if app.contains(FIREFOX_ID) {
        return Some("firefox");
    }
    BROWSERS.into_iter().find(|name| app.contains(name))
}

impl Reading {
    /// Not a video: only music makes a capsule and a trace. A browser marks everything alike, so there a song is
    /// known by its album or by its cover: that of a song is square, that of a video wide.
    fn is_music(&self) -> bool {
        !self.ad && !self.video && (self.own || browser(&self.app).is_none() || !self.album.is_empty() || self.square)
    }

    fn service(&self) -> Option<Service> {
        if self.own {
            return Some(Service::Youtube);
        }
        self.app.to_lowercase().contains("spotify").then_some(Service::Spotify)
    }

    /// Whether the sound is this player's.
    fn makes(&self, sound: &Sound) -> bool {
        if sound.app.as_ref().is_some_and(|app| *app == self.app) {
            return true;
        }
        let program = sound.program.to_lowercase();
        let program = program.strip_suffix(".exe").unwrap_or(&program);
        browser(&self.app).map_or_else(|| !program.is_empty() && self.app.to_lowercase().contains(program), |name| program == name)
    }
}

impl Reading {
    /// Whether the user looks at it. Of a browser's pages, the one on show is known by its title.
    fn is_watched(&self, front: &Front) -> bool {
        let sound = Sound { program: front.program.clone(), app: front.app.clone() };
        self.makes(&sound) && (browser(&self.app).is_none() || front.shows(&self.title))
    }
}

/// A player whose queue, playlists and heart the island knows.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Service {
    Spotify,
    /// Only when the island plays it itself.
    Youtube,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Song {
    pub title: String,
    pub artist: String,
    pub album: String,
    /// In milliseconds; 0 when it is not known.
    pub length: u64,
}

/// The tab's settings.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Choices {
    /// Lyrics from the internet.
    lyrics: bool,
    glow: bool,
}

impl Default for Choices {
    fn default() -> Self {
        Self { lyrics: true, glow: true }
    }
}

/// Sent to the web side as `island://music`; the same as in src/music/state.ts.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Music {
    /// Without a player, the last one played.
    song: Option<Song>,
    /// Its player is there.
    here: bool,
    playing: bool,
    /// When it was paused, in milliseconds since the Unix epoch.
    paused_at: Option<u64>,
    /// In milliseconds, as it was at `at`, in milliseconds since the Unix epoch.
    position: u64,
    at: u64,
    rate: f64,
    shuffle: bool,
    repeat: Repeat,
    can: Can,
    /// Not a video, and not an advertisement.
    is_music: bool,
    /// `song` is the one after the advertisement, with the length of the advertisement.
    ad: bool,
    service: Option<Service>,
    /// Names the cover, for `music_cover`; `None` without one.
    cover: Option<u32>,
    choices: Choices,
}

impl Music {
    pub fn plays(&self) -> bool {
        self.here && self.playing
    }
}

/// What a player is asked to do.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Command {
    Play,
    Pause,
    Next,
    Previous,
    /// In milliseconds.
    Seek {
        to: u64,
    },
    Shuffle {
        on: bool,
    },
    Repeat {
        mode: Repeat,
    },
}

/// How a volume changes, in percent. By nothing only asks how it is.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Volume {
    By(i32),
    To(i32),
}

impl Volume {
    pub fn after(self, now: i32) -> i32 {
        match self {
            Self::By(by) => now.saturating_add(by),
            Self::To(to) => to,
        }
        .clamp(0, 100)
    }
}

/// What the user does in the tab.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(untagged)]
pub enum Action {
    Command(Command),
    Choose { choices: Choices },
}

/// Sent to the web side as `island://event`; see `IslandEvent` in src/events/catalogue.ts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Event {
    MusicStarted { title: String, artist: String },
    MusicPaused { title: String },
}

/// Picks the player to show: the one that began to play last, and when it stops, one that still plays.
#[derive(Default)]
struct Chooser {
    /// The players that play, the last to begin at the end.
    playing: Vec<String>,
    shown: Option<String>,
}

impl Chooser {
    fn choose<'a>(&mut self, players: &'a [Reading]) -> Option<&'a Reading> {
        self.playing.retain(|id| players.iter().any(|player| player.id == *id && player.playing));
        // Windows gives the one in use first, so of several new ones that one is put last.
        for player in players.iter().rev().filter(|player| player.playing) {
            if !self.playing.contains(&player.id) {
                self.playing.push(player.id.clone());
            }
        }
        let find = |id: &String| players.iter().find(|player| player.id == *id);
        let chosen = self.playing.last().and_then(find).or_else(|| self.shown.as_ref().and_then(find)).or_else(|| players.first());
        self.shown = chosen.map(|player| player.id.clone());
        chosen
    }
}

/// The song and whether it plays; `None` without music.
type Heard = Option<(String, String, bool)>;

/// Decides what is told of. What was there at the start is not news.
#[derive(Default)]
struct Teller {
    told: Option<Heard>,
    waiting: Option<(Heard, Instant)>,
}

impl Teller {
    fn hear(&mut self, heard: Heard, now: Instant) {
        match &self.told {
            None => self.told = Some(heard),
            Some(told) if *told == heard => self.waiting = None,
            Some(_) if self.waiting.as_ref().is_some_and(|(waiting, _)| *waiting == heard) => {}
            Some(_) => self.waiting = Some((heard, now)),
        }
    }

    fn rest(&self, now: Instant) -> Option<Duration> {
        self.waiting.as_ref().map(|(_, since)| (*since + LASTS).saturating_duration_since(now))
    }

    fn tell(&mut self, now: Instant) -> Option<Event> {
        let (heard, _) = self.waiting.take_if(|(_, since)| now >= *since + LASTS)?;
        let before = self.told.replace(heard.clone()).flatten();
        let (title, artist, playing) = heard?;
        if playing {
            return Some(Event::MusicStarted { title, artist });
        }
        // Another song that is only chosen, not played, is not a pause.
        before.is_some_and(|(old, by, played)| played && old == title && by == artist).then_some(Event::MusicPaused { title })
    }
}

fn counted(position: u64, at: u64, rate: f64, playing: bool, now: u64) -> u64 {
    if playing { position + (now.saturating_sub(at) as f64 * rate) as u64 } else { position }
}

impl Music {
    /// Takes over what the chosen player tells. Without one, the last song stays.
    fn follow(&mut self, player: Option<&Reading>, last: &Option<Song>, now: u64) {
        let Some(player) = player else {
            let same = self.song == *last;
            *self = Self {
                song: last.clone(),
                position: if same { counted(self.position, self.at, self.rate, self.playing, now) } else { 0 },
                at: now,
                rate: 1.0,
                is_music: true,
                service: self.service.filter(|_| same),
                cover: self.cover.filter(|_| same),
                choices: self.choices,
                ..Self::default()
            };
            return;
        };
        let song = Song { title: player.title.clone(), artist: player.artist.clone(), album: player.album.clone(), length: player.length };
        // Some players never say when.
        let at = if player.at == 0 || player.at > now { now } else { player.at };
        let same = self.here && self.ad == player.ad && self.song.as_ref().is_some_and(|old| old.title == song.title && old.artist == song.artist);
        let ours = counted(self.position, self.at, self.rate, self.playing, now);
        let theirs = counted(player.position, at, player.rate, player.playing, now);
        let steady = same && self.playing == player.playing && self.rate == player.rate && ours.abs_diff(theirs) < STEADY;
        if !steady {
            (self.position, self.at) = (player.position, at);
        }
        self.paused_at = if player.playing { None } else { self.paused_at.or(Some(now)) };
        self.song = Some(song);
        self.here = true;
        self.playing = player.playing;
        self.rate = player.rate;
        self.shuffle = player.shuffle;
        self.repeat = player.repeat;
        self.can = player.can;
        self.is_music = player.is_music();
        self.ad = player.ad;
        self.service = player.service();
    }
}

/// Kept in the file.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    choices: Choices,
    last: Option<Song>,
    /// What played the last song.
    service: Option<Service>,
}

const FILE: &str = "music.json";
/// A file that could not be read is moved here, not lost.
const BROKEN: &str = "music.broken.json";
/// The cover of the last song.
const COVER: &str = "last-cover";

fn load(dir: &Path) -> Kept {
    let file = dir.join(FILE);
    let Ok(text) = fs::read_to_string(&file) else { return Kept::default() };
    serde_json::from_str(&text).unwrap_or_else(|_| {
        let _ = fs::rename(&file, dir.join(BROKEN));
        Kept::default()
    })
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64)
}

/// A short name for some bytes, always the same for the same ones (FNV-1a).
pub fn name_of(bytes: &[u8]) -> u32 {
    bytes.iter().fold(0x811c_9dc5, |hash, byte| (hash ^ u32::from(*byte)).wrapping_mul(0x0100_0193))
}

/// The width and the height of a PNG or a JPEG, from its first bytes.
fn size_of(picture: &[u8]) -> Option<(u32, u32)> {
    if picture.starts_with(b"\x89PNG\r\n\x1a\n") {
        let side = |at: usize| Some(u32::from_be_bytes(picture.get(at..at + 4)?.try_into().ok()?));
        return Some((side(16)?, side(20)?));
    }
    let mut rest = picture.strip_prefix(b"\xff\xd8")?;
    // One part after the other: its mark, its length, and what is in it.
    while let [0xff, mark, high, low, inside @ ..] = rest {
        let side = |at: usize| Some(u32::from(u16::from_be_bytes([*inside.get(at)?, *inside.get(at + 1)?])));
        // The parts that begin a picture, and three that have a number between theirs.
        if matches!(mark, 0xc0..=0xcf) && !matches!(mark, 0xc4 | 0xc8 | 0xcc) {
            return Some((side(3)?, side(1)?));
        }
        rest = rest.get(2 + usize::from(u16::from_be_bytes([*high, *low]))..)?;
    }
    None
}

/// Smaller than this, a picture is the sign of a page and not a cover.
const SMALLEST_COVER: u32 = 100;

fn is_square(picture: &[u8]) -> bool {
    size_of(picture).is_some_and(|(width, height)| width >= SMALLEST_COVER && width.abs_diff(height) * 20 <= width)
}

/// What wakes the music's thread.
pub enum Wake {
    Media(MediaNews),
    Do(Command),
    /// The new volume goes back.
    Turn(Volume, Sender<Option<u8>>),
    /// The island's own player is about to play: the others pause.
    Quiet,
}

/// The music of the running app.
pub struct Keeper {
    music: Mutex<Music>,
    kept: Mutex<Kept>,
    cover: Mutex<Option<Vec<u8>>>,
    folder: PathBuf,
    wake: Sender<Wake>,
}

impl Keeper {
    pub fn new(folder: PathBuf, wake: Sender<Wake>) -> Self {
        let kept = load(&folder);
        let cover = kept.last.as_ref().and_then(|_| fs::read(folder.join(COVER)).ok());
        let music = Music {
            song: kept.last.clone(),
            rate: 1.0,
            is_music: true,
            service: kept.service,
            cover: cover.as_deref().map(name_of),
            choices: kept.choices,
            ..Music::default()
        };
        Self { music: Mutex::new(music), kept: Mutex::new(kept), cover: Mutex::new(cover), folder, wake }
    }

    pub fn music(&self) -> Music {
        self.music.lock().unwrap().clone()
    }

    pub fn shows_spotify(&self) -> bool {
        let music = self.music.lock().unwrap();
        music.here && music.service == Some(Service::Spotify)
    }

    pub fn cover(&self) -> Option<Vec<u8>> {
        self.cover.lock().unwrap().clone()
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        match action {
            // Fails only once the music's thread has ended, and then no player can be asked.
            Action::Command(command) => {
                // Shown at once: some players tell of a jump only a moment later.
                if let Command::Seek { to } = command {
                    self.change(app, |music| (music.position, music.at) = (to, now()));
                }
                let _ = self.wake.send(Wake::Do(command));
            }
            Action::Choose { choices } => {
                self.keep(|kept| kept.choices = choices);
                self.change(app, |music| music.choices = choices);
            }
        }
    }

    /// Turns the player's own volume, and gives the new one.
    pub fn turn(&self, volume: Volume) -> Option<u8> {
        let (answer, answers) = mpsc::channel();
        self.wake.send(Wake::Turn(volume, answer)).ok()?;
        answers.recv_timeout(Duration::from_secs(3)).ok()?
    }

    /// What the island's own player tells of itself has changed.
    pub fn look_again(&self) {
        let _ = self.wake.send(Wake::Media(MediaNews::Playback));
    }

    pub fn quiet(&self) {
        let _ = self.wake.send(Wake::Quiet);
    }

    fn change(&self, app: &AppHandle, change: impl FnOnce(&mut Music)) {
        let mut music = self.music.lock().unwrap();
        let before = music.clone();
        change(&mut music);
        if *music != before {
            let _ = app.emit("island://music", &*music);
        }
    }

    fn keep(&self, change: impl FnOnce(&mut Kept)) {
        let mut kept = self.kept.lock().unwrap();
        let before = kept.clone();
        change(&mut kept);
        if *kept != before {
            let written = serde_json::to_string(&*kept).map_err(io::Error::from);
            if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                eprintln!("the music could not be written: {error}");
            }
        }
    }

    /// Takes over what the player shows; `with_cover` reads its cover too. Tells the player the shape of its cover.
    fn show(&self, app: &AppHandle, media: &Media, mut player: Option<&mut Reading>, with_cover: bool) {
        let before = self.music();
        let last = self.kept.lock().unwrap().last.clone();
        // Set before the state is told, so that the web side asks for the right one.
        let cover = match &player {
            Some(player) if with_cover => Some(media.cover(&player.id)),
            None if before.here => Some(last.as_ref().and_then(|_| fs::read(self.folder.join(COVER)).ok())),
            _ => None,
        };
        let name = cover.as_ref().map(|bytes| bytes.as_deref().map(name_of));
        if let Some(bytes) = cover {
            *self.cover.lock().unwrap() = bytes;
        }
        if let Some(player) = &mut player {
            player.square = self.cover.lock().unwrap().as_deref().is_some_and(is_square);
        }
        let player = player.as_deref();
        self.change(app, |music| {
            music.follow(player, &last, now());
            if let Some(name) = name {
                music.cover = name;
            }
        });
        let music = self.music();
        if player.is_some_and(Reading::is_music) {
            self.keep(|kept| (kept.last, kept.service) = (music.song.clone(), music.service));
            if music.cover != before.cover || music.song != before.song {
                let kept = match &*self.cover.lock().unwrap() {
                    Some(bytes) => fs::create_dir_all(&self.folder).and_then(|()| fs::write(self.folder.join(COVER), bytes)),
                    None => fs::remove_file(self.folder.join(COVER)).or(Ok(())),
                };
                if let Err(error) = kept {
                    eprintln!("the cover could not be written: {error}");
                }
            }
        }
    }
}

/// Follows the players until the app ends. Rests until Windows tells of a change or the user asks for something.
pub fn follow(app: AppHandle, wakes: Receiver<Wake>) {
    let keeper = app.state::<Keeper>();
    let sender = Mutex::new(keeper.wake.clone());
    let media = Media::new(move |news| {
        let _ = sender.lock().unwrap().send(Wake::Media(news));
    });
    let mut media = match media {
        Ok(media) => media,
        Err(error) => {
            eprintln!("Windows does not tell of the players: {error}");
            return;
        }
    };
    let youtube = app.state::<youtube::Keeper>();
    let id = app.config().identifier.clone();
    let (mut chooser, mut teller) = (Chooser::default(), Teller::default());
    let mut shown: Option<Reading> = None;
    let (mut own, mut other): (Option<String>, Option<String>) = (None, None);
    let mut is_bridged = false;
    let mut news = Some(MediaNews::Song);
    loop {
        if let Some(what) = news.take() {
            // A player between two songs has none for a moment.
            let mut players: Vec<Reading> = media.players().into_iter().filter(|player| !player.title.is_empty()).collect();
            // A song and an advertisement look alike to Windows, and the page tells which one a new title is.
            let name = name_of_own(&players, &id);
            let is_new = |told: String| {
                let mut titles = players.iter().filter(|player| player.app.eq_ignore_ascii_case(name)).map(|player| &player.title).peekable();
                titles.peek().is_some() && titles.all(|title| *title != told)
            };
            if youtube.own().and_then(|own| own.told).is_some_and(is_new) {
                youtube.look_now();
            }
            let page = youtube.own();
            mark_own(&mut players, &id, page.as_ref(), &mut own);
            // Windows forgets the island's own player for a second between two songs. It is still there.
            let bridged = page.is_some_and(|page| page.known) && !players.iter().any(|player| player.own);
            let bridged = shown.as_ref().filter(|player| bridged && player.own).cloned();
            let was_bridged = std::mem::replace(&mut is_bridged, bridged.is_some());
            players.extend(bridged);
            let mut chosen = chooser.choose(&players).cloned();
            let another = chosen.as_ref().map(|player| (&player.id, &player.title)) != shown.as_ref().map(|old| (&old.id, &old.title));
            trace::mark("music", format_args!("{what:?}"));
            keeper.show(&app, &media, chosen.as_mut(), !is_bridged && (what == MediaNews::Song || another || was_bridged));
            let heard = chosen.as_ref().filter(|player| player.is_music());
            teller.hear(heard.map(|player| (player.title.clone(), player.artist.clone(), player.playing)), Instant::now());
            // The island's own player makes way for music that begins elsewhere, not for a video.
            let elsewhere = heard.filter(|player| player.playing && !player.own).map(|player| player.id.clone());
            if elsewhere.is_some() && elsewhere != other {
                youtube.wake(youtube::Wake::OtherPlays);
            }
            other = elsewhere;
            shown = chosen;
        }
        if let Some(event) = teller.tell(Instant::now()) {
            let player = shown.clone();
            in_front::keeper(&app).tell(&app, &event, move |front| player.as_ref().is_some_and(|player| player.is_watched(front)));
        }
        let first = match teller.rest(Instant::now()) {
            Some(rest) => match wakes.recv_timeout(rest) {
                Err(RecvTimeoutError::Timeout) => continue,
                other => other.ok(),
            },
            None => wakes.recv().ok(),
        };
        let Some(first) = first else { return };
        if matches!(first, Wake::Media(_)) {
            thread::sleep(GATHER);
        }
        for wake in std::iter::once(first).chain(wakes.try_iter()) {
            match wake {
                Wake::Media(MediaNews::Song) => news = Some(MediaNews::Song),
                Wake::Media(MediaNews::Playback) => news = news.or(Some(MediaNews::Playback)),
                Wake::Do(command) => {
                    if let Some(player) = &shown {
                        match command {
                            Command::Shuffle { on } if player.own => youtube.wake(youtube::Wake::Shuffle(on)),
                            Command::Repeat { mode } if player.own => youtube.wake(youtube::Wake::Repeat(mode)),
                            _ => media.command(&player.id, command),
                        }
                    }
                }
                Wake::Turn(volume, answer) => {
                    let turn = |player: &Reading| match player.own {
                        true => youtube.turn(volume),
                        false => win32::turn_volume(volume, |sound| player.makes(sound)),
                    };
                    let _ = answer.send(shown.as_ref().and_then(turn));
                }
                Wake::Quiet => {
                    // A browser's other pages stay: of them only the one on show is known to be music.
                    let is_shown = |player: &Reading| shown.as_ref().is_some_and(|shown| shown.id == player.id && shown.is_music());
                    for player in media.players().iter().filter(|player| player.playing) {
                        if (player.is_music() || is_shown(player)) && own.as_ref() != Some(&player.id) {
                            media.command(&player.id, Command::Pause);
                        }
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_800_000_000_000;

    const ID: &str = "com.knoll.desktop";

    fn player(id: &str, playing: bool) -> Reading {
        Reading {
            id: id.into(),
            app: id.into(),
            title: "Sürahi".into(),
            artist: "Sagopa Kajmer".into(),
            playing,
            length: 238_000,
            position: 10_000,
            at: NOW,
            rate: 1.0,
            ..Reading::default()
        }
    }

    fn chosen(chooser: &mut Chooser, players: &[Reading]) -> Option<String> {
        chooser.choose(players).map(|player| player.id.clone())
    }

    #[test]
    fn the_player_that_began_last_is_shown() {
        let mut chooser = Chooser::default();
        assert_eq!(chosen(&mut chooser, &[]), None);
        assert_eq!(chosen(&mut chooser, &[player("a", true), player("b", false)]).as_deref(), Some("a"));
        assert_eq!(chosen(&mut chooser, &[player("a", true), player("b", true)]).as_deref(), Some("b"));
        // It stops while another plays.
        assert_eq!(chosen(&mut chooser, &[player("a", true), player("b", false)]).as_deref(), Some("a"));
        // Nothing plays: the one on show stays.
        assert_eq!(chosen(&mut chooser, &[player("b", false), player("a", false)]).as_deref(), Some("a"));
        assert_eq!(chosen(&mut chooser, &[player("b", false)]).as_deref(), Some("b"));
    }

    #[test]
    fn a_song_is_watched_in_its_own_app_or_on_the_page_on_show() {
        let front = |program: &str, title: &str| Front { program: program.into(), title: title.into(), ..Front::default() };
        let spotify = player("Spotify.exe", true);
        assert!(spotify.is_watched(&front("Spotify.exe", "Spotify Premium")));
        assert!(!spotify.is_watched(&front("chrome.exe", "Sürahi - YouTube - Google Chrome")));
        let page = player("Chrome", true);
        assert!(page.is_watched(&front("chrome.exe", "Sürahi - YouTube - Google Chrome")));
        assert!(!page.is_watched(&front("chrome.exe", "deniz/web - Google Chrome")));
        assert!(!page.is_watched(&front("msedge.exe", "Sürahi - YouTube - Microsoft Edge")));
        assert!(!page.is_watched(&Front::default()));
    }

    #[test]
    fn of_several_at_the_start_the_one_in_use_is_shown() {
        assert_eq!(chosen(&mut Chooser::default(), &[player("a", true), player("b", true)]).as_deref(), Some("a"));
    }

    #[test]
    fn the_size_of_a_picture() {
        let png = |width: u32, height: u32| [&b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR"[..], &width.to_be_bytes(), &height.to_be_bytes()].concat();
        assert_eq!(size_of(&png(544, 544)), Some((544, 544)));
        assert!(is_square(&png(544, 544)) && is_square(&png(300, 298)));
        assert!(!is_square(&png(1280, 720)) && !is_square(&png(32, 32)));
        // A part to pass over, then the one with the height and the width.
        let jpeg = b"\xff\xd8\xff\xe0\0\x04ab\xff\xc2\0\x0b\x08\x02\xd0\x05\0\x03";
        assert_eq!(size_of(jpeg), Some((1280, 720)));
        for end in 0..jpeg.len() - 1 {
            assert_eq!(size_of(&jpeg[..end]), None, "cut short at {end}");
        }
        assert_eq!(size_of(b"RIFF    WEBP"), None);
    }

    #[test]
    fn a_video_in_a_browser_is_not_music() {
        assert!(player("Spotify.exe", true).is_music());
        let mut tab = player("MSEdge", true);
        assert!(!tab.is_music());
        tab.album = "Kötü İnsanları Tanıma Senesi".into();
        assert!(tab.is_music());
        // As on YouTube Music, which tells no album.
        (tab.album, tab.square) = (String::new(), true);
        assert!(tab.is_music());
        tab.video = true;
        assert!(!tab.is_music());
        assert!(!player("308046B0AF4A39CB", true).is_music());
    }

    #[test]
    fn a_sound_belongs_to_its_player() {
        let sound = |program: &str, app: Option<&str>| Sound { program: program.into(), app: app.map(Into::into) };
        assert!(player("Spotify.exe", true).makes(&sound("Spotify.exe", None)));
        assert!(!player("Spotify.exe", true).makes(&sound("chrome.exe", None)));
        assert!(player("MSEdge", true).makes(&sound("msedge.exe", None)));
        assert!(!player("MSEdge", true).makes(&sound("msedgewebview2.exe", None)));
        assert!(player("308046B0AF4A39CB", true).makes(&sound("firefox.exe", None)));
        let store = player("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", true);
        assert!(store.makes(&sound("x.exe", Some("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"))));
    }

    fn heard(title: &str, playing: bool) -> Heard {
        Some((title.into(), "Ezhel".into(), playing))
    }

    fn started(title: &str) -> Option<Event> {
        Some(Event::MusicStarted { title: title.into(), artist: "Ezhel".into() })
    }

    #[test]
    fn a_song_is_told_once_it_has_lasted() {
        let (mut teller, start) = (Teller::default(), Instant::now());
        teller.hear(heard("Nefret", true), start);
        assert_eq!(teller.tell(start + LASTS), None, "it played already");
        teller.hear(heard("Geceler", true), start);
        assert_eq!(teller.tell(start + LASTS / 2), None);
        // Skipped before it was told.
        teller.hear(heard("Aya", true), start + LASTS / 2);
        assert_eq!(teller.tell(start + LASTS), None);
        assert_eq!(teller.tell(start + LASTS * 2), started("Aya"));
        assert_eq!(teller.tell(start + LASTS * 3), None);
    }

    #[test]
    fn a_pause_is_told_but_not_between_two_songs() {
        let (mut teller, start) = (Teller::default(), Instant::now());
        teller.hear(heard("Nefret", true), start);
        teller.hear(heard("Nefret", false), start);
        teller.hear(heard("Aya", true), start + LASTS / 4);
        assert_eq!(teller.tell(start + LASTS * 2), started("Aya"));
        teller.hear(heard("Aya", false), start);
        assert_eq!(teller.tell(start + LASTS), Some(Event::MusicPaused { title: "Aya".into() }));
        teller.hear(heard("Geceler", false), start);
        assert_eq!(teller.tell(start + LASTS), None, "chosen, not played");
        teller.hear(None, start);
        assert_eq!(teller.tell(start + LASTS), None);
        teller.hear(heard("Geceler", true), start);
        assert_eq!(teller.tell(start + LASTS), started("Geceler"));
    }

    #[test]
    fn a_position_told_anew_changes_nothing_unless_it_jumps() {
        let mut music = Music::default();
        music.follow(Some(&player("a", true)), &None, NOW);
        let before = music.clone();
        let mut later = player("a", true);
        (later.position, later.at) = (15_200, NOW + 5_000);
        music.follow(Some(&later), &None, NOW + 5_000);
        assert_eq!(music, before);
        later.position = 60_000;
        music.follow(Some(&later), &None, NOW + 5_000);
        assert_eq!((music.position, music.at), (60_000, NOW + 5_000));
    }

    #[test]
    fn the_last_song_stays_when_the_player_closes() {
        let mut music = Music { choices: Choices { lyrics: false, glow: true }, ..Music::default() };
        music.follow(Some(&player("Spotify.exe", true)), &None, NOW);
        let last = music.song.clone();
        music.follow(None, &last, NOW + 1_000);
        assert_eq!((music.here, music.playing, music.position), (false, false, 11_000));
        assert_eq!(music.song, last);
        assert!(music.service == Some(Service::Spotify) && !music.choices.lyrics);
    }

    #[test]
    fn the_islands_own_player_is_known_among_others() {
        let all = || vec![player("Spotify.exe", false), Reading { title: "Bir video".into(), ..player("MSEdgeWebView2.exe", true) }, Reading { id: "ours".into(), title: "Sürahi".into(), ..player(WEBVIEW, true) }];
        let own = |players: &[Reading]| players.iter().position(|player| player.own);
        let (mut players, mut known) = (all(), None);
        mark_own(&mut players, ID, None, &mut known);
        assert_eq!(own(&players), None);
        // Its page is still loading.
        mark_own(&mut players, ID, Some(&Own::default()), &mut known);
        assert_eq!(players.len(), 1);
        let mut players = all();
        let told = Own { known: true, told: Some("Sürahi".into()), repeat: Repeat::All, ..Own::default() };
        mark_own(&mut players, ID, Some(&told), &mut known);
        assert_eq!((own(&players), known.as_deref()), (Some(2), Some("ours")));
        assert_eq!((players[2].service(), players[2].repeat, players[2].is_music()), (Some(Service::Youtube), Repeat::All, true));
        // The next song plays, and the page has not told of it yet.
        let mut players = all();
        players[2].title = "Nefret".into();
        mark_own(&mut players, ID, Some(&told), &mut known);
        assert_eq!(own(&players), Some(2));
    }

    #[test]
    fn the_name_of_the_island_tells_its_own_player() {
        // Another program plays a song of the same title in WebView2.
        let all = || vec![Reading { title: "Sürahi".into(), ..player(WEBVIEW, true) }, Reading { title: "Sürahi".into(), ..player(ID, true) }];
        let told = Own { known: true, told: Some("Sürahi".into()), ..Own::default() };
        let mut players = all();
        mark_own(&mut players, ID, Some(&told), &mut None);
        assert_eq!(players.iter().map(|player| player.own).collect::<Vec<_>>(), [false, true]);
        assert!(players[1].is_music());
        // While its page loads, and after its window has closed, only the island's own is left out.
        for own in [Some(&Own::default()), None] {
            let mut players = all();
            mark_own(&mut players, ID, own, &mut None);
            assert_eq!(players.iter().map(|player| player.app.as_str()).collect::<Vec<_>>(), [WEBVIEW]);
        }
    }

    #[test]
    fn the_song_of_the_closed_player_can_go_on() {
        let told = Own { known: true, told: Some("Sürahi".into()), ..Own::default() };
        let ours = || Reading { id: "ours".into(), ..player(WEBVIEW, true) };
        let (mut players, mut known, mut music) = (vec![ours()], None, Music::default());
        mark_own(&mut players, ID, Some(&told), &mut known);
        music.follow(players.first(), &None, NOW);
        // Its window has closed, and Windows still tells of it, beside one of another program.
        let mut players = vec![ours(), Reading { id: "other".into(), ..player(WEBVIEW, false) }];
        mark_own(&mut players, ID, None, &mut known);
        assert_eq!(players.iter().map(|player| player.id.as_str()).collect::<Vec<_>>(), ["other"]);
        let last = music.song.clone();
        music.follow(None, &last, NOW + 1_000);
        assert_eq!((music.here, music.service), (false, Some(Service::Youtube)));
        // Once it is gone, its name is free for another.
        mark_own(&mut Vec::new(), ID, None, &mut known);
        assert_eq!(known, None);
    }

    #[test]
    fn a_volume_stays_between_nothing_and_all() {
        assert_eq!([Volume::By(5), Volume::By(-90), Volume::By(90), Volume::By(0), Volume::To(30), Volume::To(170)].map(|volume| volume.after(40)), [45, 0, 100, 40, 30, 100]);
        assert_eq!(serde_json::from_str::<Volume>(r#"{"to":30}"#).unwrap(), Volume::To(30));
    }

    #[test]
    fn an_advertisement_is_not_music_and_only_pauses() {
        let can = Can { toggle: true, next: true, seek: true, ..Can::default() };
        let mut players = vec![Reading { can, title: "Bir reklam".into(), ..player(WEBVIEW, true) }];
        let own = Own { known: true, told: Some("Bir reklam".into()), ad: Some(("Sürahi".into(), "Sagopa Kajmer".into())), ..Own::default() };
        mark_own(&mut players, ID, Some(&own), &mut None);
        assert!(!players[0].is_music());
        assert_eq!(players[0].can, Can { toggle: true, ..Can::default() });
        let mut music = Music::default();
        music.follow(Some(&players[0]), &None, NOW);
        assert_eq!((music.ad, music.song.unwrap().title.as_str()), (true, "Sürahi"));
    }

    #[test]
    fn a_pause_keeps_its_time() {
        let mut music = Music::default();
        music.follow(Some(&player("a", false)), &None, NOW);
        music.follow(Some(&player("a", false)), &None, NOW + 9_000);
        assert_eq!(music.paused_at, Some(NOW));
        music.follow(Some(&player("a", true)), &None, NOW + 9_000);
        assert_eq!(music.paused_at, None);
    }

    #[test]
    fn what_the_web_side_sends() {
        let read = |text: &str| serde_json::from_str::<Action>(text).unwrap();
        assert_eq!(read(r#"{"do":"seek","to":1500}"#), Action::Command(Command::Seek { to: 1500 }));
        assert_eq!(read(r#"{"do":"repeat","mode":"one"}"#), Action::Command(Command::Repeat { mode: Repeat::One }));
        assert_eq!(read(r#"{"do":"pause"}"#), Action::Command(Command::Pause));
        let choices = Choices { lyrics: false, glow: true };
        assert_eq!(read(r#"{"do":"choose","choices":{"lyrics":false,"glow":true}}"#), Action::Choose { choices });
    }

    #[test]
    fn the_names_of_the_events() {
        let text = serde_json::to_string(&Event::MusicPaused { title: "Aya".into() }).unwrap();
        assert_eq!(text, r#"{"kind":"music-paused","title":"Aya"}"#);
    }

    /// By hand, with a player open: `cargo test --lib the_players_answer -- --ignored --nocapture`.
    #[test]
    #[ignore = "asks the real players"]
    fn the_players_answer() {
        let mut media = Media::new(|_| {}).unwrap();
        for player in media.players() {
            let cover = media.cover(&player.id);
            println!("{player:#?}\ncover: {:?} bytes, {:?}", cover.as_ref().map(Vec::len), cover.as_deref().and_then(size_of));
            println!("volume: {:?}", win32::turn_volume(Volume::By(0), |sound| player.makes(sound)));
        }
    }
}
