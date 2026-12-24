//! What only Spotify knows: the queue, the playlists, and whether the song is in Liked Songs. The playing song
//! and the controls come from Windows (`music.rs`), so all of this works only once an account is connected.
//!
//! Each user brings the client ID of an app of their own (decision 035). Signing in is Spotify's page in the
//! browser, with PKCE; its answer comes to a port of this computer that is open only meanwhile. The permission
//! (refresh token) is kept in Windows Credential Manager. See docs/tabs/music.md.

use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::time::{Duration, Instant};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};

use crate::win32::{self, Answer, Request};
use crate::{files, trace, web};

const ACCOUNTS: &str = "https://accounts.spotify.com";
const API: &str = "https://api.spotify.com/v1";
/// Reading the player, the playlists and Liked Songs, and changing the player and Liked Songs.
const SCOPES: &str = "user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative user-library-read user-library-modify";
/// The page where the user makes the app.
const DASHBOARD: &str = "https://developer.spotify.com/dashboard";
const SECRET: &str = "Dinamic Island/Spotify";
/// How long the island waits for the user to finish on Spotify's page.
const SIGN_IN: Duration = Duration::from_secs(5 * 60);
/// The port in the address the user registers; Spotify asks for one, and then takes any.
const REGISTERED_PORT: u16 = 8000;
/// Stands for Liked Songs among the playlists.
const LIKED: &str = "liked";
/// The playlists shown in the tab.
const SHOWN: usize = 6;
const PAGE: usize = 50;
/// At most this many playlists are read.
const MOST: usize = 200;
/// The songs kept of the queue: those shown, and a few to move up when the first ones have played.
const NEXT: usize = 9;
/// Spotify's servers may learn of a new song a moment after Windows: how long to wait before asking again.
const ASK_AGAIN: [Duration; 4] =
    [Duration::from_millis(300), Duration::from_millis(600), Duration::from_millis(1200), Duration::from_millis(2000)];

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

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Playlist {
    /// Its address in Spotify, like "spotify:playlist:...", or `LIKED`.
    id: String,
    /// Empty for Liked Songs: the web side names it in its own language.
    name: String,
    count: Option<u32>,
    picture: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Track {
    title: String,
    artist: String,
    /// In milliseconds.
    length: u64,
    picture: Option<String>,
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

/// Only Spotify's own pictures are fetched.
fn is_picture(address: &str) -> bool {
    let host = address.strip_prefix("https://").and_then(|rest| rest.split('/').next()).unwrap_or_default();
    [".scdn.co", ".spotifycdn.com"].iter().any(|end| host.ends_with(end))
        && host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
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
        title: track["name"].as_str()?.into(),
        artist,
        length: track["duration_ms"].as_u64().unwrap_or(0),
        picture: picture_of(images, 64),
    })
}

fn parse_queue(answer: &Value) -> Vec<Track> {
    answer["queue"].as_array().into_iter().flatten().filter_map(parse_track).take(NEXT).collect()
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

/// Those that are still there, at most six; without a choice Liked Songs and the first five.
fn choose(playlists: &[Playlist], chosen: Option<&[String]>) -> Vec<String> {
    let known = |id: &&String| playlists.iter().any(|playlist| playlist.id == **id);
    match chosen {
        Some(chosen) => chosen.iter().filter(known).take(SHOWN).cloned().collect(),
        None => playlists.iter().take(SHOWN).map(|playlist| playlist.id.clone()).collect(),
    }
}

/// The two sources may write a title a little differently.
fn same_title(a: &str, b: &str) -> bool {
    let plain = |text: &str| text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect::<String>();
    plain(a) == plain(b)
}

fn sign_in_address(client: &str, port: u16, challenge: &str, state: &str) -> String {
    let values = [
        ("client_id", client),
        ("response_type", "code"),
        ("redirect_uri", &*redirect(port)),
        ("state", state),
        ("scope", SCOPES),
        ("code_challenge_method", "S256"),
        ("code_challenge", challenge),
    ];
    format!("{ACCOUNTS}/authorize?{}", web::form(&values))
}

/// The user registers it with `REGISTERED_PORT`; Spotify takes any port of this address with PKCE.
fn redirect(port: u16) -> String {
    format!("http://127.0.0.1:{port}/callback")
}

/// What the browser brought back: the code, or that the user said no. `None` when it is not Spotify's answer
/// to this sign-in, such as the browser asking for an icon.
fn parse_callback(request: &str, state: &str) -> Option<Result<String, Problem>> {
    let query = request.strip_prefix("GET /callback?")?.split_whitespace().next()?;
    if web::value(query, "state").as_deref() != Some(state) {
        return None;
    }
    Some(web::value(query, "code").ok_or(Problem::Refused))
}

/// The answer the browser shows. `text` is one of our own.
fn page(text: &str) -> String {
    let body = format!(
        "<!doctype html><meta charset=\"utf-8\"><title>Dinamic Island</title>\
         <body style=\"background:#131417;color:#f5f5f7;font:600 20px system-ui;display:grid;place-content:center;height:100vh;margin:0\">{text}"
    );
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

fn answer_browser(mut stream: TcpStream, state: &str, text: &str) -> Option<Result<String, Problem>> {
    // Accepted from a listener that does not wait; the stream has to.
    stream.set_nonblocking(false).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    let mut request = [0u8; 4096];
    let length = stream.read(&mut request).ok()?;
    let found = parse_callback(&String::from_utf8_lossy(&request[..length]), state);
    let answer =
        if found.is_some() { page(text) } else { "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".into() };
    let _ = stream.write_all(answer.as_bytes());
    found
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
                self.change(app, |spotify| (spotify.link, spotify.problem) = (Link::On, None));
                let result = self.read_playlists(app);
                self.told(app, result);
            }
            Err(problem) => self.stop_waiting(app, Some(problem)),
        }
    }

    /// Opens Spotify's page and waits for its answer.
    fn sign_in(&self, client: &str, turn: u32, done: &str) -> Result<(), Problem> {
        let failed = |_: io::Error| Problem::Service;
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(failed)?;
        listener.set_nonblocking(true).map_err(failed)?;
        let port = listener.local_addr().map_err(failed)?.port();
        let verifier = web::base64url(&win32::random::<48>().ok_or(Problem::Service)?);
        let state = web::base64url(&win32::random::<16>().ok_or(Problem::Service)?);
        let challenge = web::base64url(&win32::sha256(verifier.as_bytes()).ok_or(Problem::Service)?);
        win32::open_address(&sign_in_address(client, port, &challenge, &state));
        let end = Instant::now() + SIGN_IN;
        let code = loop {
            if Instant::now() > end || self.sign_in.load(Ordering::Relaxed) != turn {
                return Err(Problem::Refused);
            }
            match listener.accept() {
                Ok((stream, _)) => {
                    if let Some(found) = answer_browser(stream, &state, done) {
                        break found?;
                    }
                }
                Err(_) => thread::sleep(Duration::from_millis(200)),
            }
        };
        let redirect = redirect(port);
        self.ask_token(&[
            ("grant_type", "authorization_code"),
            ("code", &code),
            ("redirect_uri", &redirect),
            ("client_id", client),
            ("code_verifier", &verifier),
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
            let _ = win32::forget_secret(SECRET);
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
        win32::request(Request { method, address: &address, headers: &headers, body: body.as_bytes() }).map_err(|_| Fail::Service)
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
    }

    /// Tells whether Spotify was at this song.
    fn look_once(&self, app: &AppHandle, title: &str, turn: u32) -> Result<bool, Fail> {
        let answer = self.call("GET", "/me/player/queue", None)?;
        let playing = &answer["currently_playing"];
        if !playing["name"].as_str().is_some_and(|name| same_title(name, title)) {
            return Ok(false);
        }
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
        if let Err(error) = win32::forget_secret(SECRET) {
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

/// A cover from Spotify; the web side itself has no way to the internet.
pub fn picture(address: &str) -> Option<Vec<u8>> {
    if !is_picture(address) {
        return None;
    }
    let answer = win32::request(Request { method: "GET", address, ..Request::default() }).ok()?;
    (answer.status == 200).then_some(answer.body)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn playlist(id: &str) -> Playlist {
        Playlist { id: id.into(), name: id.into(), count: Some(1), picture: None }
    }

    #[test]
    fn a_client_id_and_an_address() {
        assert!(is_client("0123456789abcdef0123456789abcdef"));
        assert!(!is_client("0123456789abcdef"));
        assert!(!is_client("0123456789abcdef0123456789abcdeg"));
        assert!(is_playlist("spotify:playlist:37i9dQZF1DX"));
        assert!(!is_playlist("spotify:playlist:"));
        assert!(!is_playlist("https://example.com"));
        assert!(is_picture("https://i.scdn.co/image/ab67"));
        assert!(is_picture("https://image-cdn-ak.spotifycdn.com/image/ab"));
        assert!(!is_picture("https://example.com/i.scdn.co/x"));
        assert!(!is_picture("https://x@evil.com:1.scdn.co/x"));
        assert!(!is_picture("http://i.scdn.co/image/ab67"));
    }

    #[test]
    fn the_sign_in_page_is_asked_with_pkce() {
        let address = sign_in_address("abc", 5000, "challenge", "state");
        assert!(address.starts_with("https://accounts.spotify.com/authorize?client_id=abc&response_type=code"));
        assert!(address.contains("redirect_uri=http%3A%2F%2F127.0.0.1%3A5000%2Fcallback"));
        assert!(address.contains("code_challenge_method=S256&code_challenge=challenge"));
    }

    #[test]
    fn only_the_answer_to_this_sign_in_counts() {
        let request = |query: &str| format!("GET /callback?{query} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert_eq!(parse_callback(&request("code=a%2Bb&state=s"), "s"), Some(Ok("a+b".into())));
        assert_eq!(parse_callback(&request("error=access_denied&state=s"), "s"), Some(Err(Problem::Refused)));
        assert_eq!(parse_callback(&request("code=ab&state=other"), "s"), None);
        assert_eq!(parse_callback("GET /favicon.ico HTTP/1.1", "s"), None);
    }

    #[test]
    fn the_browser_is_answered() {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let address = listener.local_addr().unwrap();
        let browser = thread::spawn(move || {
            let mut stream = TcpStream::connect(address).unwrap();
            stream.write_all(b"GET /callback?code=abc&state=s HTTP/1.1\r\n\r\n").unwrap();
            let mut text = String::new();
            stream.read_to_string(&mut text).unwrap();
            text
        });
        let (stream, _) = listener.accept().unwrap();
        assert_eq!(answer_browser(stream, "s", "Bağlandı"), Some(Ok("abc".into())));
        let text = browser.join().unwrap();
        assert!(text.starts_with("HTTP/1.1 200 OK") && text.ends_with("Bağlandı"));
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
        assert_eq!(queue[0], Track { title: "Şarkı 0".into(), artist: "Ezhel, Ceza".into(), length: 207_000, picture });
        let episode = json!({ "name": "Bölüm", "duration_ms": 1, "show": { "name": "Yayın" }, "images": [] });
        assert_eq!(parse_track(&episode).unwrap().artist, "Yayın");
        assert_eq!(parse_queue(&Value::Null), []);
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
    fn the_chosen_playlists() {
        let all: Vec<Playlist> = [LIKED, "a", "b", "c", "d", "e", "f"].map(playlist).into();
        assert_eq!(choose(&all, None), [LIKED, "a", "b", "c", "d", "e"]);
        let chosen = ["f", "gone", "a"].map(String::from);
        assert_eq!(choose(&all, Some(&chosen)), ["f", "a"]);
        assert!(choose(&all, Some(&[])).is_empty());
    }

    #[test]
    fn titles_are_compared_by_their_letters() {
        assert!(same_title("Şarkı – (Live)", "şarkı - live"));
        assert!(!same_title("Aya", "Nefret"));
    }

    #[test]
    fn a_secret_there_and_back() {
        let name = format!("Dinamic Island/test {}", std::process::id());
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
        let keeper = Keeper::new(std::env::temp_dir().join("dinamic-island-no-spotify"));
        let values = [("grant_type", "refresh_token"), ("refresh_token", "x"), ("client_id", "0123456789abcdef0123456789abcdef")];
        assert_eq!(keeper.ask_token(&values), Err(Fail::Ended));
        let refused = win32::request(Request { method: "PUT", address: &format!("{API}/me/library?uris=x"), ..Request::default() });
        assert_eq!(refused.map(|answer| answer.status), Ok(401));
        assert_eq!(picture("https://i.scdn.co/image/none"), None);
    }

    #[test]
    fn the_hash_of_pkce() {
        // The example of RFC 7636.
        let hash = win32::sha256(b"dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk").unwrap();
        assert_eq!(web::base64url(&hash), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }
}
