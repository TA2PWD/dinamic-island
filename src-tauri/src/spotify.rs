//! What only Spotify knows: the queue, the playlists, and whether the song is in Liked Songs. The playing song
//! and the controls come from Windows (`music.rs`), so all of this works only once an account is connected.
//!
//! Each user brings the client ID of an app of their own (decision 035). Signing in is Spotify's page in the
//! browser, with PKCE; its answer comes to a port of this computer that is open only meanwhile. The permission
//! (refresh token) is kept in Windows Credential Manager. See docs/tabs/music.md.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::time::{Duration, Instant};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};

use crate::music::Volume;
use crate::playlists::{LIKED, NEXT, Playlist, SONGS, Track, choose, is_picture, same_title};
use crate::win32::{self, Answer, Request};
use crate::sign_in::{self, Ask, NotGranted, redirect};
use crate::{files, old_name, trace, web};

const ACCOUNTS: &str = "https://accounts.spotify.com";
const API: &str = "https://api.spotify.com/v1";
/// Reading the player, the playlists and Liked Songs, and changing the player and Liked Songs.
const SCOPES: &str = "user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative user-library-read user-library-modify";
/// The page where the user makes the app.
const DASHBOARD: &str = "https://developer.spotify.com/dashboard";
const SECRET: &str = "Knoll/Spotify";
/// The port in the address the user registers; Spotify asks for one, and then takes any.
const REGISTERED_PORT: u16 = 8000;
const PAGE: usize = 50;
/// At most this many playlists are read.
const MOST: usize = 200;
/// Spotify's servers may learn of a new song a moment after Windows: how long to wait before asking again.
const ASK_AGAIN: [Duration; 4] =
    [Duration::from_millis(300), Duration::from_millis(600), Duration::from_millis(1200), Duration::from_millis(2000)];
/// Just after the music has begun the queue may come with only some of its songs: how long to wait before reading it again.
const FILL_AGAIN: [Duration; 4] = [Duration::from_secs(1), Duration::from_secs(2), Duration::from_secs(4), Duration::from_secs(8)];

/// At least this long between two changes of the volume: too many requests, and Spotify answers none for a while.
const TURNS: Duration = Duration::from_millis(250);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Link {
    #[default]
    Off,
    /// The user is on Spotify's page.
    Waiting,
    On,
    /// The permission has run out: it lasts six months, or the user took it back.
    Ended,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Problem {
    /// The user said no, or the client ID or its redirect address is not right.
    Refused,
    /// No answer, or one that could not be read.
    Service,
    /// Spotify does not allow it: the owner of the app has no Premium, or the account is not a user of the app.
    Forbidden,
}

/// Sent to the web side as `island://spotify`; the same as in src/music/spotify.ts.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Spotify {
    client: String,
    link: Link,
    account: Option<String>,
    problem: Option<Problem>,
    /// Liked Songs first.
    playlists: Vec<Playlist>,
    /// The ids of the playlists shown in the tab, in order.
    chosen: Vec<String>,
    queue: Vec<Track>,
    /// The id of the playlist that plays.
    from: Option<String>,
    /// The title of the song that `liked` and the queue belong to.
    song: Option<String>,
    liked: Option<bool>,
}

/// Kept in the file. The permission is not in it.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    client: String,
    account: Option<String>,
    playlists: Vec<Playlist>,
    /// `None` until the user has changed it.
    chosen: Option<Vec<String>>,
}

/// What the user does in the tab.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    OpenDashboard,
    /// Puts the address the user has to register on the clipboard.
    CopyAddress,
    Connect {
        client: String,
    },
    /// Stops waiting for the user.
    Cancel,
    Disconnect,
    /// Reads the queue and the heart of the song that plays, by its title in Windows.
    Look {
        title: String,
    },
    ReadPlaylists,
    Like {
        on: bool,
    },
    Play {
        id: String,
    },
    Choose {
        chosen: Vec<String>,
    },
}

/// Why something was not done.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Fail {
    /// The permission has run out.
    Ended,
    Forbidden,
    NotFound,
    Service,
}

impl Fail {
    fn problem(self) -> Option<Problem> {
        match self {
            Self::Ended => None,
            Self::Forbidden => Some(Problem::Forbidden),
            Self::NotFound | Self::Service => Some(Problem::Service),
        }
    }
}

/// Spotify writes a client ID as 32 of these letters.
fn is_client(text: &str) -> bool {
    text.len() == 32 && text.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn is_playlist(id: &str) -> bool {
    id.strip_prefix("spotify:playlist:").is_some_and(|rest| !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_alphanumeric()))
}

/// The smallest picture that is still at least `size` wide, or else the first one.
fn picture_of(images: &Value, size: u64) -> Option<String> {
    let images = images.as_array()?;
    let wide = images.iter().filter(|image| image["width"].as_u64().is_some_and(|width| width >= size));
    let best = wide.min_by_key(|image| image["width"].as_u64()).or_else(|| images.first())?;
    best["url"].as_str().filter(|address| is_picture(address)).map(Into::into)
}

fn parse_track(track: &Value) -> Option<Track> {
    let artists: Vec<&str> = track["artists"].as_array().into_iter().flatten().filter_map(|artist| artist["name"].as_str()).collect();
    // An episode of a podcast has a show in place of artists and an album.
    let artist = if artists.is_empty() { track["show"]["name"].as_str().unwrap_or_default().into() } else { artists.join(", ") };
    let images = if track["album"]["images"].is_array() { &track["album"]["images"] } else { &track["images"] };
    Some(Track {
        id: None,
        title: track["name"].as_str()?.into(),
        artist,
        length: track["duration_ms"].as_u64().unwrap_or(0),
        picture: picture_of(images, 64),
    })
}

fn parse_queue(answer: &Value) -> Vec<Track> {
    answer["queue"].as_array().into_iter().flatten().filter_map(parse_track).take(NEXT).collect()
}

/// Tells whether the answer is of the song `title`.
fn is_at(answer: &Value, title: &str) -> bool {
    answer["currently_playing"]["name"].as_str().is_some_and(|name| same_title(name, title))
}

/// The queue once `title` plays: what comes after it, if it was among the next ones.
fn moved_on(queue: &[Track], title: &str) -> Option<Vec<Track>> {
    let at = queue.iter().position(|track| same_title(&track.title, title))?;
    Some(queue[at + 1..].to_vec())
}

fn parse_playlists(answer: &Value) -> Vec<Playlist> {
    let playlist = |one: &Value| {
        let songs = if one["items"].is_object() { &one["items"] } else { &one["tracks"] };
        Some(Playlist {
            id: one["uri"].as_str().filter(|id| is_playlist(id))?.into(),
            name: one["name"].as_str()?.into(),
            count: songs["total"].as_u64().and_then(|count| u32::try_from(count).ok()),
            picture: picture_of(&one["images"], 176),
        })
    };
    answer["items"].as_array().into_iter().flatten().filter_map(playlist).collect()
}

/// The id of what plays, if it is one of the playlists.
fn parse_from(answer: &Value) -> Option<String> {
    let context = &answer["context"];
    match (context["type"].as_str()?, context["uri"].as_str()) {
        ("collection", _) => Some(LIKED.into()),
        (_, Some(uri)) if uri.ends_with(":collection") => Some(LIKED.into()),
        (_, uri) => uri.filter(|id| is_playlist(id)).map(Into::into),
    }
}

/// The device to play on: the one in use, or else a computer, or else any.
fn parse_device(answer: &Value) -> Option<String> {
    let devices: Vec<&Value> = answer["devices"].as_array()?.iter().filter(|device| device["is_restricted"] != true).collect();
    let active = devices.iter().find(|device| device["is_active"] == true);
    let chosen = active.or_else(|| devices.iter().find(|device| device["type"] == "Computer")).or_else(|| devices.first())?;
    chosen["id"].as_str().map(Into::into)
}

/// The user registers the address with `REGISTERED_PORT`; Spotify takes any port of it with PKCE.
/// How loud the device that plays is; nothing for one whose volume cannot be changed, like some phones.
fn parse_volume(player: &Value) -> Option<u8> {
    let device = &player["device"];
    if device["supports_volume"] == false {
        return None;
    }
    device["volume_percent"].as_u64().map(|volume| volume.min(100) as u8)
}

fn sign_in_address(client: &str, ask: &Ask) -> String {
    let values = [
        ("client_id", client),
        ("response_type", "code"),
        ("redirect_uri", ask.redirect),
        ("state", ask.state),
        ("scope", SCOPES),
        ("code_challenge_method", "S256"),
        ("code_challenge", ask.challenge),
    ];
    format!("{ACCOUNTS}/authorize?{}", web::form(&values))
}

const FILE: &str = "spotify.json";
/// A file that could not be read is moved here, not lost.
const BROKEN: &str = "spotify.broken.json";

fn load(dir: &Path) -> Kept {
    let file = dir.join(FILE);
    let Ok(text) = fs::read_to_string(&file) else { return Kept::default() };
    serde_json::from_str(&text).unwrap_or_else(|_| {
        let _ = fs::rename(&file, dir.join(BROKEN));
        Kept::default()
    })
}

/// What lets the island in for an hour.
struct Access {
    token: String,
    until: Instant,
}

/// Spotify of the running app.
pub struct Keeper {
    spotify: Mutex<Spotify>,
    kept: Mutex<Kept>,
    access: Mutex<Option<Access>>,
    /// Held while the permission is renewed or deleted, so that a deleted one does not come back.
    renewing: Mutex<()>,
    /// Spotify asked to be left alone until then.
    quiet_until: Mutex<Option<Instant>>,
    /// The address of the song that `liked` belongs to.
    track: Mutex<Option<String>>,
    /// Liked Songs plays song by song: Spotify does not say then where they come from.
    one_by_one: AtomicBool,
    /// How loud it was made last, and when.
    volume: Mutex<Option<(u8, Instant)>>,
    /// Spotify does not let this account change it: it has no Premium.
    volume_is_fixed: AtomicBool,
    /// Which sign-in is the running one; a newer one or Cancel ends it.
    sign_in: AtomicU32,
    /// Which reading of the queue is the newest; an older one is not shown.
    looked: AtomicU32,
    folder: PathBuf,
}

impl Keeper {
    pub fn new(folder: PathBuf) -> Self {
        let kept = load(&folder);
        let on = kept.account.is_some();
        let link = match (on, on && win32::secret(SECRET).is_some()) {
            (_, true) => Link::On,
            (true, false) => Link::Ended,
            (false, false) => Link::Off,
        };
        let spotify = Spotify {
            client: kept.client.clone(),
            link,
            account: kept.account.clone(),
            chosen: choose(&kept.playlists, kept.chosen.as_deref()),
            playlists: kept.playlists.clone(),
            ..Spotify::default()
        };
        Self {
            spotify: Mutex::new(spotify),
            kept: Mutex::new(kept),
            access: Mutex::new(None),
            renewing: Mutex::new(()),
            quiet_until: Mutex::new(None),
            track: Mutex::new(None),
            one_by_one: AtomicBool::new(false),
            volume: Mutex::new(None),
            volume_is_fixed: AtomicBool::new(false),
            sign_in: AtomicU32::new(0),
            looked: AtomicU32::new(0),
            folder,
        }
    }

    pub fn spotify(&self) -> Spotify {
        self.spotify.lock().unwrap().clone()
    }

    fn change(&self, app: &AppHandle, change: impl FnOnce(&mut Spotify)) {
        let mut spotify = self.spotify.lock().unwrap();
        let before = spotify.clone();
        change(&mut spotify);
        if *spotify != before {
            let _ = app.emit("island://spotify", &*spotify);
        }
    }

    fn keep(&self, change: impl FnOnce(&mut Kept)) {
        let mut kept = self.kept.lock().unwrap();
        let before = kept.clone();
        change(&mut kept);
        if *kept != before {
            let written = serde_json::to_string(&*kept).map_err(io::Error::from);
            if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                eprintln!("the Spotify settings could not be written: {error}");
            }
        }
    }

    /// `done`: what the browser says after the sign-in.
    pub fn act(&self, app: &AppHandle, action: Action, done: String) {
        match action {
            Action::OpenDashboard => win32::open_address(DASHBOARD),
            Action::CopyAddress => {
                if let Err(error) = win32::copy(&redirect(REGISTERED_PORT)) {
                    eprintln!("the address could not be copied: {error}");
                }
            }
            Action::Connect { client } => {
                let client = client.trim().to_lowercase();
                if !is_client(&client) {
                    self.change(app, |spotify| spotify.problem = Some(Problem::Refused));
                    return;
                }
                // Waiting for the user must not hold up what comes next.
                let app = app.clone();
                thread::spawn(move || app.state::<Self>().connect(&app, &client, &done));
            }
            Action::Cancel => {
                self.sign_in.fetch_add(1, Ordering::Relaxed);
                self.stop_waiting(app, None);
            }
            Action::Disconnect => self.disconnect(app),
            // It may wait for Spotify to notice the song; what the user presses meanwhile must not wait too.
            Action::Look { title } => {
                let app = app.clone();
                thread::spawn(move || app.state::<Self>().look(&app, &title));
            }
            Action::ReadPlaylists => {
                let app = app.clone();
                thread::spawn(move || {
                    let keeper = app.state::<Self>();
                    let result = keeper.read_playlists(&app);
                    keeper.told(&app, result);
                });
            }
            Action::Like { on } => self.like(app, on),
            Action::Play { id } => self.play(app, &id),
            Action::Choose { chosen } => {
                self.keep(|kept| kept.chosen = Some(choose(&kept.playlists, Some(&chosen))));
                self.change(app, |spotify| spotify.chosen = choose(&spotify.playlists, Some(&chosen)));
            }
        }
    }

    /// Shows how a request ended.
    fn told(&self, app: &AppHandle, result: Result<(), Fail>) {
        if let Err(fail) = result {
            trace::mark("spotify", format_args!("{fail:?}"));
        }
        self.change(app, |spotify| {
            spotify.problem = result.err().and_then(Fail::problem);
            if result == Err(Fail::Ended) && spotify.link == Link::On {
                spotify.link = Link::Ended;
            }
        });
    }

    fn stop_waiting(&self, app: &AppHandle, problem: Option<Problem>) {
        let link = match (self.kept.lock().unwrap().account.is_some(), win32::secret(SECRET).is_some()) {
            (true, true) => Link::On,
            (true, false) => Link::Ended,
            _ => Link::Off,
        };
        self.change(app, |spotify| (spotify.link, spotify.problem) = (link, problem));
    }

    fn connect(&self, app: &AppHandle, client: &str, done: &str) {
        let turn = self.sign_in.fetch_add(1, Ordering::Relaxed) + 1;
        self.change(app, |spotify| (spotify.link, spotify.problem, spotify.client) = (Link::Waiting, None, client.into()));
        self.keep(|kept| kept.client = client.into());
        let result = self.sign_in(client, turn, done);
        if self.sign_in.load(Ordering::Relaxed) != turn {
            return;
        }
        let result = result.and_then(|()| self.read_account(app).map_err(|fail| fail.problem().unwrap_or(Problem::Refused)));
        match result {
            Ok(()) => {
                self.volume_is_fixed.store(false, Ordering::Relaxed);
                self.change(app, |spotify| (spotify.link, spotify.problem) = (Link::On, None));
                let result = self.read_playlists(app);
                self.told(app, result);
            }
            Err(problem) => self.stop_waiting(app, Some(problem)),
        }
    }

    /// Opens Spotify's page and waits for its answer.
    fn sign_in(&self, client: &str, turn: u32, done: &str) -> Result<(), Problem> {
        let stopped = || self.sign_in.load(Ordering::Relaxed) != turn;
        let granted = sign_in::ask(|ask| sign_in_address(client, &ask), done, stopped).map_err(|not| match not {
            NotGranted::Refused => Problem::Refused,
            NotGranted::Failed => Problem::Service,
        })?;
        self.ask_token(&[
            ("grant_type", "authorization_code"),
            ("code", &granted.code),
            ("redirect_uri", &granted.redirect),
            ("client_id", client),
            ("code_verifier", &granted.verifier),
        ])
        .map_err(|fail| if fail == Fail::Ended { Problem::Refused } else { Problem::Service })
    }

    /// Asks for an access token, and keeps the refresh token that may come with it.
    fn ask_token(&self, values: &[(&str, &str)]) -> Result<(), Fail> {
        let answer = win32::request(Request {
            method: "POST",
            address: &format!("{ACCOUNTS}/api/token"),
            headers: &["Content-Type: application/x-www-form-urlencoded".into()],
            body: web::form(values).as_bytes(),
            stay: false,
        })
        .map_err(|_| Fail::Service)?;
        match answer.status {
            200 => {}
            400 | 401 => return Err(Fail::Ended),
            _ => return Err(Fail::Service),
        }
        let all: Value = serde_json::from_slice(&answer.body).map_err(|_| Fail::Service)?;
        let token = all["access_token"].as_str().ok_or(Fail::Service)?.to_string();
        let seconds = all["expires_in"].as_u64().unwrap_or(3600).saturating_sub(60);
        if let Some(refresh) = all["refresh_token"].as_str() {
            // The old one no longer works, so without this the user would have to sign in again.
            win32::keep_secret(SECRET, refresh).map_err(|error| {
                eprintln!("the permission of Spotify could not be kept: {error}");
                Fail::Service
            })?;
        }
        *self.access.lock().unwrap() = Some(Access { token, until: Instant::now() + Duration::from_secs(seconds) });
        Ok(())
    }

    /// One at a time: a refresh token may work only once.
    fn token(&self, renew: bool) -> Result<String, Fail> {
        let _alone = self.renewing.lock().unwrap();
        let valid = |access: &Option<Access>| access.as_ref().filter(|a| a.until > Instant::now()).map(|a| a.token.clone());
        if renew {
            *self.access.lock().unwrap() = None;
        }
        if let Some(token) = valid(&self.access.lock().unwrap()) {
            return Ok(token);
        }
        let refresh = win32::secret(SECRET).ok_or(Fail::Ended)?;
        let client = self.kept.lock().unwrap().client.clone();
        let result = self.ask_token(&[("grant_type", "refresh_token"), ("refresh_token", &refresh), ("client_id", &client)]);
        if result == Err(Fail::Ended) {
            let _ = old_name::forget_secret(SECRET);
        }
        result?;
        valid(&self.access.lock().unwrap()).ok_or(Fail::Service)
    }

    /// Asks the API. An empty answer is `Null`.
    fn call(&self, method: &str, path: &str, body: Option<Value>) -> Result<Value, Fail> {
        if self.quiet_until.lock().unwrap().is_some_and(|until| until > Instant::now()) {
            return Err(Fail::Service);
        }
        let mut answer = self.send(method, path, &body, false)?;
        if answer.status == 401 {
            answer = self.send(method, path, &body, true)?;
        }
        match answer.status {
            200..=299 => Ok(serde_json::from_slice(&answer.body).unwrap_or(Value::Null)),
            401 => Err(Fail::Ended),
            403 => Err(Fail::Forbidden),
            404 => Err(Fail::NotFound),
            429 => {
                let rest = Duration::from_secs(answer.retry_after.unwrap_or(30));
                *self.quiet_until.lock().unwrap() = Some(Instant::now() + rest);
                Err(Fail::Service)
            }
            _ => Err(Fail::Service),
        }
    }

    fn send(&self, method: &str, path: &str, body: &Option<Value>, renew: bool) -> Result<Answer, Fail> {
        let mut headers = vec![format!("Authorization: Bearer {}", self.token(renew)?)];
        let body = body.as_ref().map(Value::to_string).unwrap_or_default();
        if !body.is_empty() {
            headers.push("Content-Type: application/json".into());
        }
        let address = format!("{API}{path}");
        win32::request(Request { method, address: &address, headers: &headers, body: body.as_bytes(), stay: false }).map_err(|_| Fail::Service)
    }

    fn read_account(&self, app: &AppHandle) -> Result<(), Fail> {
        let me = self.call("GET", "/me", None)?;
        let name = ["display_name", "id"].iter().find_map(|key| me[key].as_str()).unwrap_or("Spotify").to_string();
        self.keep(|kept| kept.account = Some(name.clone()));
        self.change(app, |spotify| spotify.account = Some(name));
        Ok(())
    }

    fn read_playlists(&self, app: &AppHandle) -> Result<(), Fail> {
        let liked = self.call("GET", "/me/tracks?limit=1", None)?;
        let count = liked["total"].as_u64().and_then(|count| u32::try_from(count).ok());
        let mut playlists = vec![Playlist { id: LIKED.into(), name: String::new(), count, picture: None }];
        for offset in (0..MOST).step_by(PAGE) {
            let answer = self.call("GET", &format!("/me/playlists?limit={PAGE}&offset={offset}"), None)?;
            playlists.extend(parse_playlists(&answer));
            if answer["next"].is_null() {
                break;
            }
        }
        if self.spotify().link != Link::On {
            return Ok(());
        }
        let mut chosen = Vec::new();
        self.keep(|kept| {
            kept.playlists = playlists.clone();
            chosen = choose(&playlists, kept.chosen.as_deref());
        });
        self.change(app, |spotify| (spotify.playlists, spotify.chosen) = (playlists, chosen));
        Ok(())
    }

    /// Reads the queue and the heart. What is known already shows at once.
    fn look(&self, app: &AppHandle, title: &str) {
        let turn = self.looked.fetch_add(1, Ordering::Relaxed) + 1;
        self.change(app, |spotify| {
            let known = spotify.song.as_deref().is_some_and(|song| same_title(song, title));
            if !known && let Some(queue) = moved_on(&spotify.queue, title) {
                (spotify.queue, spotify.song, spotify.liked) = (queue, Some(title.into()), None);
            }
        });
        let mut result = self.look_once(app, title, turn);
        for rest in ASK_AGAIN {
            if result != Ok(false) {
                break;
            }
            thread::sleep(rest);
            if self.looked.load(Ordering::Relaxed) != turn {
                return;
            }
            result = self.look_once(app, title, turn);
        }
        self.told(app, result.map(|_| ()));
        if result == Ok(true) {
            self.fill(app, title, turn);
        }
    }

    /// Reads the queue again while it is shorter than what is shown of it. A playlist near its end stays short.
    fn fill(&self, app: &AppHandle, title: &str, turn: u32) {
        let is_newest = || self.looked.load(Ordering::Relaxed) == turn;
        for rest in FILL_AGAIN {
            if self.spotify().queue.len() >= SONGS {
                return;
            }
            thread::sleep(rest);
            if !is_newest() {
                return;
            }
            // What is there already stays when Spotify does not answer.
            let Ok(answer) = self.call("GET", "/me/player/queue", None) else { return };
            let queue = parse_queue(&answer);
            if is_newest() && is_at(&answer, title) && queue.len() > self.spotify().queue.len() {
                self.change(app, |spotify| spotify.queue = queue);
            }
        }
    }

    /// Tells whether Spotify was at this song.
    fn look_once(&self, app: &AppHandle, title: &str, turn: u32) -> Result<bool, Fail> {
        let answer = self.call("GET", "/me/player/queue", None)?;
        if !is_at(&answer, title) {
            return Ok(false);
        }
        let playing = &answer["currently_playing"];
        let newest = || self.looked.load(Ordering::Relaxed) == turn;
        if !newest() {
            return Ok(true);
        }
        // The queue does not wait for the rest.
        self.change(app, |spotify| {
            if spotify.song.as_deref() != Some(title) {
                spotify.liked = None;
            }
            (spotify.queue, spotify.song) = (parse_queue(&answer), Some(title.into()));
        });
        // A song from the user's own files has no address that can be liked.
        let track = playing["uri"].as_str().filter(|uri| uri.starts_with("spotify:track:"));
        let (from, liked) = thread::scope(|scope| {
            let from = scope.spawn(|| self.call("GET", "/me/player", None));
            let liked = track.map(|uri| self.call("GET", &format!("/me/library/contains?uris={}", web::escape(uri)), None));
            (from.join().unwrap_or(Err(Fail::Service)), liked.transpose())
        });
        let mut from = parse_from(&from?);
        if from.is_none() && self.one_by_one.load(Ordering::Relaxed) {
            from = Some(LIKED.into());
        }
        let liked = liked?.and_then(|answer| answer[0].as_bool());
        if newest() {
            *self.track.lock().unwrap() = track.map(Into::into);
            self.change(app, |spotify| (spotify.from, spotify.liked) = (from, liked));
        }
        Ok(true)
    }

    fn like(&self, app: &AppHandle, on: bool) {
        let Some(track) = self.track.lock().unwrap().clone() else { return };
        // The heart answers at once, and goes back when Spotify does not take it.
        self.change(app, |spotify| spotify.liked = Some(on));
        let result = self.call(if on { "PUT" } else { "DELETE" }, &format!("/me/library?uris={}", web::escape(&track)), None);
        if result.is_err() && *self.track.lock().unwrap() == Some(track) {
            self.change(app, |spotify| spotify.liked = Some(!on));
        }
        self.told(app, result.map(|_| ()));
    }

    /// Changes the volume inside Spotify, and gives the new one; `None` when it cannot be changed.
    pub fn turn(&self, app: &AppHandle, change: Volume) -> Option<u8> {
        if self.spotify().link != Link::On || self.volume_is_fixed.load(Ordering::Relaxed) {
            return None;
        }
        // One after the other, each from where the one before ended.
        let mut last = self.volume.lock().unwrap();
        let result = self.turn_from(&mut last, change);
        drop(last);
        match result {
            Err(Fail::Forbidden) => self.volume_is_fixed.store(true, Ordering::Relaxed),
            Err(Fail::Ended) => self.told(app, Err(Fail::Ended)),
            _ => {}
        }
        result.ok()
    }

    fn turn_from(&self, last: &mut Option<(u8, Instant)>, change: Volume) -> Result<u8, Fail> {
        let known = last.filter(|(_, at)| at.elapsed() < Duration::from_secs(5)).map(|(volume, _)| volume);
        let now = match (known, change) {
            // Spotify may still tell of the one before.
            (Some(volume), _) => volume,
            (None, Volume::To(_)) => 0,
            (None, Volume::By(_)) => parse_volume(&self.call("GET", "/me/player", None)?).ok_or(Fail::NotFound)?,
        };
        if change == Volume::By(0) {
            return Ok(now);
        }
        if let Some((_, at)) = last {
            thread::sleep(TURNS.saturating_sub(at.elapsed()));
        }
        let new = change.after(now.into()) as u8;
        self.call("PUT", &format!("/me/player/volume?volume_percent={new}"), None)?;
        *last = Some((new, Instant::now()));
        Ok(new)
    }

    fn play(&self, app: &AppHandle, id: &str) {
        if id != LIKED && !is_playlist(id) {
            return;
        }
        // The playlist is marked at once, and what is being read now is of the one before.
        self.looked.fetch_add(1, Ordering::Relaxed);
        let before = self.spotify().from;
        self.change(app, |spotify| spotify.from = Some(id.into()));
        let started = self.start(id);
        if started.is_err() {
            self.change(app, |spotify| spotify.from = before);
        }
        let result = match started {
            Ok(()) => Ok(()),
            // Without Premium, or with Spotify closed: the user can start it there.
            Err(Fail::Forbidden | Fail::NotFound) => {
                win32::open_address(if id == LIKED { "spotify:collection:tracks" } else { id });
                Ok(())
            }
            Err(fail) => Err(fail),
        };
        self.told(app, result);
    }

    fn start(&self, id: &str) -> Result<(), Fail> {
        let device = parse_device(&self.call("GET", "/me/player/devices", None)?).ok_or(Fail::NotFound)?;
        let path = format!("/me/player/play?device_id={}", web::escape(&device));
        self.one_by_one.store(false, Ordering::Relaxed);
        if id != LIKED {
            return self.call("PUT", &path, Some(json!({ "context_uri": id }))).map(|_| ());
        }
        // Not in Spotify's documents, but it plays all of them; else the first ones, one by one.
        let me = self.call("GET", "/me", None)?;
        let all = me["id"].as_str().map(|user| json!({ "context_uri": format!("spotify:user:{user}:collection") }));
        if let Some(all) = all
            && self.call("PUT", &path, Some(all)).is_ok()
        {
            return Ok(());
        }
        let songs = self.call("GET", &format!("/me/tracks?limit={PAGE}"), None)?;
        let uris: Vec<&str> = songs["items"].as_array().into_iter().flatten().filter_map(|item| item["track"]["uri"].as_str()).collect();
        if uris.is_empty() {
            return Err(Fail::NotFound);
        }
        self.call("PUT", &path, Some(json!({ "uris": uris })))?;
        self.one_by_one.store(true, Ordering::Relaxed);
        Ok(())
    }

    fn disconnect(&self, app: &AppHandle) {
        self.sign_in.fetch_add(1, Ordering::Relaxed);
        // What is being read now is not shown any more.
        self.looked.fetch_add(1, Ordering::Relaxed);
        let _alone = self.renewing.lock().unwrap();
        if let Err(error) = old_name::forget_secret(SECRET) {
            eprintln!("the permission of Spotify could not be deleted: {error}");
            self.change(app, |spotify| spotify.problem = Some(Problem::Service));
            return;
        }
        *self.access.lock().unwrap() = None;
        *self.track.lock().unwrap() = None;
        // The client ID stays, so that connecting again is one press.
        self.keep(|kept| *kept = Kept { client: kept.client.clone(), ..Kept::default() });
        self.change(app, |spotify| *spotify = Spotify { client: spotify.client.clone(), ..Spotify::default() });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_client_id_and_an_address() {
        assert!(is_client("0123456789abcdef0123456789abcdef"));
        assert!(!is_client("0123456789abcdef"));
        assert!(!is_client("0123456789abcdef0123456789abcdeg"));
        assert!(is_playlist("spotify:playlist:37i9dQZF1DX"));
        assert!(!is_playlist("spotify:playlist:"));
        assert!(!is_playlist("https://example.com"));
    }

    #[test]
    fn the_sign_in_page_is_asked_with_pkce() {
        let address = sign_in_address("abc", &Ask { redirect: &redirect(5000), challenge: "challenge", state: "state" });
        assert!(address.starts_with("https://accounts.spotify.com/authorize?client_id=abc&response_type=code"));
        assert!(address.contains("redirect_uri=http%3A%2F%2F127.0.0.1%3A5000%2Fcallback"));
        assert!(address.contains("code_challenge_method=S256&code_challenge=challenge"));
    }

    #[test]
    fn the_queue() {
        let song = |name: &str| {
            json!({ "name": name, "duration_ms": 207_000, "artists": [{ "name": "Ezhel" }, { "name": "Ceza" }],
                "album": { "images": [{ "url": "https://i.scdn.co/a", "width": 640 }, { "url": "https://i.scdn.co/b", "width": 64 }] } })
        };
        let songs: Vec<Value> = (0..12).map(|i| song(&format!("Şarkı {i}"))).collect();
        let queue = parse_queue(&json!({ "queue": songs }));
        assert_eq!(queue.len(), NEXT);
        let picture = Some("https://i.scdn.co/b".into());
        assert_eq!(queue[0], Track { id: None, title: "Şarkı 0".into(), artist: "Ezhel, Ceza".into(), length: 207_000, picture });
        let episode = json!({ "name": "Bölüm", "duration_ms": 1, "show": { "name": "Yayın" }, "images": [] });
        assert_eq!(parse_track(&episode).unwrap().artist, "Yayın");
        assert_eq!(parse_queue(&Value::Null), []);
        let answer = json!({ "currently_playing": song("Şarkı 0"), "queue": [] });
        assert!(is_at(&answer, "şarkı 0") && !is_at(&answer, "Şarkı 1") && !is_at(&Value::Null, "Şarkı 0"));
        // The third one plays now: skipped twice.
        assert_eq!(moved_on(&queue, "şarkı 2").unwrap()[0].title, "Şarkı 3");
        assert_eq!(moved_on(&queue, "Başka"), None);
    }

    #[test]
    fn the_playlists_in_the_old_and_the_new_form() {
        let answer = json!({ "items": [
            { "uri": "spotify:playlist:a", "name": "Odak", "items": { "total": 96 }, "images": null },
            { "uri": "spotify:playlist:b", "name": "Spor", "tracks": { "total": 60 }, "images": [{ "url": "https://mosaic.scdn.co/x", "width": null }] },
            { "uri": "spotify:playlist:c", "name": "Başkasının" },
            null,
        ] });
        let found = parse_playlists(&answer);
        assert_eq!(found.iter().map(|one| one.count).collect::<Vec<_>>(), [Some(96), Some(60), None]);
        assert_eq!(found[1].picture.as_deref(), Some("https://mosaic.scdn.co/x"));
    }

    #[test]
    fn where_the_song_comes_from() {
        let from = |kind: &str, uri: &str| parse_from(&json!({ "context": { "type": kind, "uri": uri } }));
        assert_eq!(from("playlist", "spotify:playlist:a").as_deref(), Some("spotify:playlist:a"));
        assert_eq!(from("collection", "spotify:user:x:collection").as_deref(), Some(LIKED));
        assert_eq!(from("album", "spotify:album:a"), None);
        assert_eq!(parse_from(&Value::Null), None);
    }

    #[test]
    fn the_device_to_play_on() {
        let device = |id: &str, kind: &str, active: bool| json!({ "id": id, "type": kind, "is_active": active, "is_restricted": false });
        let pick = |devices: Vec<Value>| parse_device(&json!({ "devices": devices }));
        assert_eq!(pick(vec![device("pc", "Computer", false), device("phone", "Smartphone", true)]).as_deref(), Some("phone"));
        assert_eq!(pick(vec![device("phone", "Smartphone", false), device("pc", "Computer", false)]).as_deref(), Some("pc"));
        assert_eq!(pick(vec![]), None);
    }

    #[test]
    fn the_volume_of_the_device_that_plays() {
        let player = |supports: bool, volume: Value| json!({ "device": { "supports_volume": supports, "volume_percent": volume } });
        assert_eq!(parse_volume(&player(true, json!(59))), Some(59));
        assert_eq!(parse_volume(&player(false, json!(59))), None);
        assert_eq!(parse_volume(&player(true, Value::Null)), None);
        // Nothing plays.
        assert_eq!(parse_volume(&Value::Null), None);
    }

    #[test]
    fn a_secret_there_and_back() {
        let name = format!("Knoll/test {}", std::process::id());
        assert_eq!(win32::secret(&name), None);
        win32::keep_secret(&name, "gizli").unwrap();
        assert_eq!(win32::secret(&name).as_deref(), Some("gizli"));
        win32::forget_secret(&name).unwrap();
        assert_eq!(win32::secret(&name), None);
        win32::forget_secret(&name).unwrap();
    }

    /// By hand: `cargo test --lib the_service_refuses -- --ignored`.
    #[test]
    #[ignore = "asks the real service"]
    fn the_service_refuses_a_made_up_client() {
        let keeper = Keeper::new(std::env::temp_dir().join("knoll-no-spotify"));
        let values = [("grant_type", "refresh_token"), ("refresh_token", "x"), ("client_id", "0123456789abcdef0123456789abcdef")];
        assert_eq!(keeper.ask_token(&values), Err(Fail::Ended));
        let refused = win32::request(Request { method: "PUT", address: &format!("{API}/me/library?uris=x"), ..Request::default() });
        assert_eq!(refused.map(|answer| answer.status), Ok(401));
        assert_eq!(crate::playlists::picture("https://i.scdn.co/image/none"), None);
    }
}
