//! The user's Google accounts, for every tab that needs Google. Each user brings a Google project of their own
//! (decision 038): its client ID and secret serve all of their accounts. The secret and each account's permission
//! (refresh token) are kept in Windows Credential Manager. See docs/tabs/calendar.md.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{Duration, Instant};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::sign_in::{self, Ask, NotGranted};
use crate::win32::{self, Answer, Request};
use crate::{files, trace, web};

const SIGN_IN: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN: &str = "https://oauth2.googleapis.com/token";
const REVOKE: &str = "https://oauth2.googleapis.com/revoke";
const ME: &str = "https://openidconnect.googleapis.com/v1/userinfo";
/// Without these nothing works; on Google's page the user can leave each of them out.
const NEEDED: [&str; 2] =
    ["https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.calendarlist.readonly"];
/// Asked for only of the account where the notes live: calendars and files the island made itself.
const NOTES: [&str; 2] = ["https://www.googleapis.com/auth/calendar.app.created", "https://www.googleapis.com/auth/drive.file"];
const CLIENT_SECRET: &str = "Dinamic Island/Google";

fn secret_of(account: &str) -> String {
    format!("{CLIENT_SECRET}/{account}")
}

/// The pages of the three steps to a project; the same names as in src/google/state.ts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Page {
    Api,
    Consent,
    Client,
    Drive,
}

impl Page {
    fn address(self) -> &'static str {
        match self {
            Self::Api => "https://console.cloud.google.com/apis/library/calendar-json.googleapis.com",
            Self::Drive => "https://console.cloud.google.com/apis/library/drive.googleapis.com",
            Self::Consent => "https://console.cloud.google.com/auth/audience",
            Self::Client => "https://console.cloud.google.com/auth/clients",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Problem {
    /// The user said no, or did not answer.
    Refused,
    /// The client ID or its secret is not right.
    Client,
    /// The user did not allow everything that is needed.
    Partial,
    /// No answer, or one that could not be read.
    Service,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Account {
    /// Google's own number for it.
    pub id: String,
    pub address: String,
    /// Of a company or a school.
    pub work: bool,
    /// The notes may live in it.
    #[serde(default)]
    pub notes: bool,
    /// The permission has run out, or was taken back.
    #[serde(skip_deserializing)]
    pub ended: bool,
}

/// Sent to the web side as `island://google`; the same as in src/google/state.ts.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Google {
    client: String,
    /// The client's secret is kept, so an account can be added with one press.
    ready: bool,
    /// The user is on Google's page.
    waiting: bool,
    problem: Option<Problem>,
    accounts: Vec<Account>,
}

/// Kept in the file. No secret is in it.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    client: String,
    accounts: Vec<Account>,
}

/// What the user does.
#[derive(Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    OpenPage {
        page: Page,
    },
    /// The first account, with the project's client.
    Connect {
        client: String,
        secret: String,
    },
    /// One more account, or a lost one again: `address` says which.
    Add {
        address: Option<String>,
        /// The notes are to live in it.
        #[serde(default)]
        notes: bool,
    },
    /// Stops waiting for the user.
    Cancel,
    Remove {
        id: String,
    },
}

/// Why something was not done.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fail {
    /// The permission has run out.
    Ended,
    Forbidden,
    /// The service is not turned on in the user's project.
    TurnedOff,
    /// Drive has no room left.
    Full,
    NotFound,
    /// No answer, or one that says to try later.
    Service,
}

/// Google writes a client ID like "123-abc.apps.googleusercontent.com".
fn is_client(text: &str) -> bool {
    text.strip_suffix(".apps.googleusercontent.com")
        .is_some_and(|name| !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'))
}

fn is_secret(text: &str) -> bool {
    !text.is_empty() && text.bytes().all(|byte| byte.is_ascii_graphic())
}

fn sign_in_address(client: &str, address: Option<&str>, notes: bool, ask: &Ask) -> String {
    let mut scope = format!("openid email {}", NEEDED.join(" "));
    if notes {
        scope = format!("{scope} {}", NOTES.join(" "));
    }
    let mut values = vec![
        ("client_id", client),
        ("response_type", "code"),
        ("redirect_uri", ask.redirect),
        ("state", ask.state),
        ("scope", &scope),
        ("code_challenge_method", "S256"),
        ("code_challenge", ask.challenge),
        ("access_type", "offline"),
        // Asked for again each time: only then does a permission that lasts come with it.
        ("prompt", if address.is_some() { "consent" } else { "consent select_account" }),
    ];
    values.extend(address.map(|address| ("login_hint", address)));
    format!("{SIGN_IN}?{}", web::form(&values))
}

/// Whether the permissions that came include all of these.
fn is_enough(scope: &str, needed: &[&str]) -> bool {
    needed.iter().all(|needed| scope.split(' ').any(|one| one == *needed))
}

fn parse_account(me: &Value) -> Option<Account> {
    Some(Account {
        id: me["sub"].as_str().filter(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_alphanumeric()))?.into(),
        address: me["email"].as_str()?.into(),
        work: me["hd"].is_string(),
        notes: false,
        ended: false,
    })
}

/// What an answer that is not a success means.
fn parse_fail(status: u32, body: &Value) -> Fail {
    let reason = body["error"]["errors"][0]["reason"].as_str().unwrap_or_default();
    match (status, reason) {
        (401, _) => Fail::Ended,
        (403, "accessNotConfigured") => Fail::TurnedOff,
        (403, "storageQuotaExceeded") => Fail::Full,
        (403, "rateLimitExceeded" | "userRateLimitExceeded" | "quotaExceeded") => Fail::Service,
        (403, _) => Fail::Forbidden,
        (404 | 410, _) => Fail::NotFound,
        _ => Fail::Service,
    }
}

const FILE: &str = "google.json";
/// A file that could not be read is moved here, not lost.
const BROKEN: &str = "google.broken.json";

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

/// What came for a code or a refresh token.
struct Tokens {
    access: Access,
    refresh: Option<String>,
    scope: String,
}

/// The accounts of the running app.
pub struct Keeper {
    google: Mutex<Google>,
    access: Mutex<HashMap<String, Access>>,
    /// Held while a permission is renewed or deleted, so that a deleted one does not come back.
    renewing: Mutex<()>,
    /// Which sign-in is the running one; a newer one or Cancel ends it.
    turn: AtomicU32,
    folder: PathBuf,
    /// Told whenever an account came, went or was lost.
    changed: fn(&AppHandle),
}

impl Keeper {
    pub fn new(folder: PathBuf, changed: fn(&AppHandle)) -> Self {
        let Kept { client, mut accounts } = load(&folder);
        for account in &mut accounts {
            account.ended = win32::secret(&secret_of(&account.id)).is_none();
        }
        let ready = !client.is_empty() && win32::secret(CLIENT_SECRET).is_some();
        Self {
            google: Mutex::new(Google { client, ready, accounts, ..Google::default() }),
            access: Mutex::default(),
            renewing: Mutex::new(()),
            turn: AtomicU32::new(0),
            folder,
            changed,
        }
    }

    pub fn google(&self) -> Google {
        self.google.lock().unwrap().clone()
    }

    pub fn accounts(&self) -> Vec<Account> {
        self.google.lock().unwrap().accounts.clone()
    }

    fn change(&self, app: &AppHandle, change: impl FnOnce(&mut Google)) {
        let mut google = self.google.lock().unwrap();
        let before = google.clone();
        change(&mut google);
        if *google == before {
            return;
        }
        if (&google.client, &google.accounts) != (&before.client, &before.accounts) {
            let kept = Kept { client: google.client.clone(), accounts: google.accounts.clone() };
            let written = serde_json::to_string(&kept).map_err(io::Error::from);
            if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                eprintln!("the Google accounts could not be written: {error}");
            }
        }
        let _ = app.emit("island://google", &*google);
        let accounts_changed = google.accounts != before.accounts;
        drop(google);
        if accounts_changed {
            (self.changed)(app);
        }
    }

    /// `done`: what the browser says after the sign-in.
    pub fn act(&self, app: &AppHandle, action: Action, done: String) {
        match action {
            Action::OpenPage { page } => win32::open_address(page.address()),
            Action::Connect { client, secret } => {
                let (client, secret) = (client.trim().to_string(), secret.trim().to_string());
                let kept = is_client(&client) && is_secret(&secret) && {
                    // Not while a permission is renewed with the old one.
                    let _alone = self.renewing.lock().unwrap();
                    win32::keep_secret(CLIENT_SECRET, &secret).map_err(|error| eprintln!("the secret could not be kept: {error}")).is_ok()
                };
                if !kept {
                    return self.change(app, |google| google.problem = Some(Problem::Client));
                }
                self.change(app, |google| (google.client, google.ready) = (client, true));
                self.start_adding(app, None, false, done);
            }
            Action::Add { address, notes } => self.start_adding(app, address, notes, done),
            Action::Cancel => {
                self.turn.fetch_add(1, Ordering::Relaxed);
                self.change(app, |google| (google.waiting, google.problem) = (false, None));
            }
            Action::Remove { id } => self.remove(app, &id),
        }
    }

    /// Waiting for the user must not hold up what comes next.
    fn start_adding(&self, app: &AppHandle, address: Option<String>, notes: bool, done: String) {
        let turn = self.turn.fetch_add(1, Ordering::Relaxed) + 1;
        self.change(app, |google| (google.waiting, google.problem) = (true, None));
        let app = app.clone();
        thread::spawn(move || {
            let keeper = app.state::<Self>();
            let result = keeper.add(&app, address.as_deref(), notes, turn, &done);
            trace::mark("google", format_args!("sign-in {result:?}"));
            if keeper.turn.load(Ordering::Relaxed) == turn {
                keeper.change(&app, |google| (google.waiting, google.problem) = (false, result.err()));
            }
        });
    }

    fn add(&self, app: &AppHandle, address: Option<&str>, notes: bool, turn: u32, done: &str) -> Result<(), Problem> {
        let Google { client, accounts, .. } = self.google();
        // Connected again, the account of the notes keeps its permissions.
        let ask_notes = notes || accounts.iter().any(|known| known.notes && Some(&*known.address) == address);
        let stopped = || self.turn.load(Ordering::Relaxed) != turn;
        let granted = sign_in::ask(|ask| sign_in_address(&client, address, ask_notes, &ask), done, stopped).map_err(|not| match not {
            NotGranted::Refused => Problem::Refused,
            NotGranted::Failed => Problem::Service,
        })?;
        let tokens = self.ask_token(&[
            ("grant_type", "authorization_code"),
            ("code", &granted.code),
            ("redirect_uri", &granted.redirect),
            ("code_verifier", &granted.verifier),
        ])?;
        let has_notes = is_enough(&tokens.scope, &NOTES);
        if !is_enough(&tokens.scope, &NEEDED) || (notes && !has_notes) {
            return Err(Problem::Partial);
        }
        let refresh = tokens.refresh.ok_or(Problem::Service)?;
        let me = send(&tokens.access.token, "GET", ME).ok().filter(|answer| answer.status == 200).ok_or(Problem::Service)?;
        let account = serde_json::from_slice(&me.body).ok().and_then(|me| parse_account(&me)).ok_or(Problem::Service)?;
        let account = Account { notes: has_notes, ..account };
        let _alone = self.renewing.lock().unwrap();
        if stopped() {
            return Err(Problem::Refused);
        }
        win32::keep_secret(&secret_of(&account.id), &refresh).map_err(|error| {
            eprintln!("the permission of Google could not be kept: {error}");
            Problem::Service
        })?;
        self.access.lock().unwrap().insert(account.id.clone(), tokens.access);
        self.change(app, |google| match google.accounts.iter_mut().find(|known| known.id == account.id) {
            Some(known) => *known = account,
            None => google.accounts.push(account),
        });
        Ok(())
    }

    /// Asks for an access token, with a code or a refresh token.
    fn ask_token(&self, values: &[(&str, &str)]) -> Result<Tokens, Problem> {
        let client = self.google().client;
        let secret = win32::secret(CLIENT_SECRET).ok_or(Problem::Client)?;
        let values = [values, &[("client_id", &client), ("client_secret", &secret)]].concat();
        let answer = win32::request(Request {
            method: "POST",
            address: TOKEN,
            headers: &["Content-Type: application/x-www-form-urlencoded".into()],
            body: web::form(&values).as_bytes(),
            stay: false,
        })
        .map_err(|_| Problem::Service)?;
        let all: Value = serde_json::from_slice(&answer.body).map_err(|_| Problem::Service)?;
        if answer.status != 200 {
            return Err(match all["error"].as_str() {
                Some("invalid_grant") => Problem::Refused,
                Some("invalid_client" | "unauthorized_client") => Problem::Client,
                _ => Problem::Service,
            });
        }
        let seconds = all["expires_in"].as_u64().unwrap_or(3600).saturating_sub(60);
        Ok(Tokens {
            access: Access {
                token: all["access_token"].as_str().ok_or(Problem::Service)?.into(),
                until: Instant::now() + Duration::from_secs(seconds),
            },
            refresh: all["refresh_token"].as_str().map(Into::into),
            scope: all["scope"].as_str().unwrap_or_default().into(),
        })
    }

    fn token(&self, account: &str, renew: bool) -> Result<String, Fail> {
        let _alone = self.renewing.lock().unwrap();
        if renew {
            self.access.lock().unwrap().remove(account);
        }
        if let Some(access) = self.access.lock().unwrap().get(account).filter(|access| access.until > Instant::now()) {
            return Ok(access.token.clone());
        }
        let name = secret_of(account);
        let refresh = win32::secret(&name).ok_or(Fail::Ended)?;
        match self.ask_token(&[("grant_type", "refresh_token"), ("refresh_token", &refresh)]) {
            Ok(tokens) => {
                let token = tokens.access.token.clone();
                self.access.lock().unwrap().insert(account.into(), tokens.access);
                Ok(token)
            }
            Err(Problem::Refused) => {
                let _ = win32::forget_secret(&name);
                Err(Fail::Ended)
            }
            Err(_) => Err(Fail::Service),
        }
    }

    /// Asks Google for an account. An empty answer is `Null`.
    pub fn call(&self, app: &AppHandle, account: &str, method: &str, address: &str, body: Option<&Value>) -> Result<Value, Fail> {
        let body = body.map(Value::to_string).unwrap_or_default();
        let kind = if body.is_empty() { "" } else { JSON };
        let answer = self.send(app, account, Message { method, address, kind, body: body.as_bytes(), large: false })?;
        Ok(serde_json::from_slice(&answer.body).unwrap_or(Value::Null))
    }

    /// The same for anything that is not JSON, such as a file.
    pub fn send(&self, app: &AppHandle, account: &str, message: Message) -> Result<Answer, Fail> {
        let ask = |renew| message.send(&self.token(account, renew)?).map_err(|_| Fail::Service);
        let result = ask(false).and_then(|answer| if answer.status == 401 { ask(true) } else { Ok(answer) }).and_then(|answer| {
            if (200..300).contains(&answer.status) {
                return Ok(answer);
            }
            Err(parse_fail(answer.status, &serde_json::from_slice(&answer.body).unwrap_or(Value::Null)))
        });
        if let Err(fail) = &result {
            trace::mark("google", format_args!("{fail:?}"));
        }
        if matches!(result, Err(Fail::Ended)) {
            self.change(app, |google| {
                if let Some(lost) = google.accounts.iter_mut().find(|one| one.id == account) {
                    lost.ended = true;
                }
            });
        }
        result
    }

    fn remove(&self, app: &AppHandle, id: &str) {
        let name = secret_of(id);
        let refresh = {
            let _alone = self.renewing.lock().unwrap();
            let refresh = win32::secret(&name);
            if let Err(error) = win32::forget_secret(&name) {
                eprintln!("the permission of Google could not be deleted: {error}");
                return self.change(app, |google| google.problem = Some(Problem::Service));
            }
            self.access.lock().unwrap().remove(id);
            refresh
        };
        self.change(app, |google| {
            google.accounts.retain(|account| account.id != id);
            google.problem = None;
        });
        // Taken back at Google too. Without internet it only stays unused.
        if let Some(refresh) = refresh {
            let _ = win32::request(Request {
                method: "POST",
                address: REVOKE,
                headers: &["Content-Type: application/x-www-form-urlencoded".into()],
                body: web::form(&[("token", &refresh)]).as_bytes(),
                stay: false,
            });
        }
    }
}

const JSON: &str = "application/json";
/// For each step of sending or taking a file.
const LARGE_TIME: Duration = Duration::from_secs(10 * 60);

/// Something asked of Google.
#[derive(Clone, Copy)]
pub struct Message<'a> {
    pub method: &'a str,
    pub address: &'a str,
    /// What the body is; empty without one.
    pub kind: &'a str,
    pub body: &'a [u8],
    /// A file goes or comes with it.
    pub large: bool,
}

impl Message<'_> {
    fn send(&self, token: &str) -> Result<Answer, String> {
        let mut headers = vec![format!("Authorization: Bearer {token}")];
        if !self.kind.is_empty() {
            headers.push(format!("Content-Type: {}", self.kind));
        }
        let request = Request { method: self.method, address: self.address, headers: &headers, body: self.body, stay: false };
        if self.large { win32::request_within(LARGE_TIME, request) } else { win32::request(request) }
    }
}

fn send(token: &str, method: &str, address: &str) -> Result<Answer, String> {
    Message { method, address, kind: "", body: &[], large: false }.send(token)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_client_and_its_secret() {
        assert!(is_client("123456-a1b2.apps.googleusercontent.com"));
        assert!(!is_client(".apps.googleusercontent.com"));
        assert!(!is_client("123456-a1b2"));
        assert!(!is_client("a b.apps.googleusercontent.com"));
        assert!(is_secret("GOCSPX-abc_1"));
        assert!(!is_secret("") && !is_secret("two words"));
    }

    #[test]
    fn the_sign_in_page_asks_for_a_lasting_permission() {
        let ask = Ask { redirect: &sign_in::redirect(5000), challenge: "challenge", state: "state" };
        let address = sign_in_address("abc", None, false, &ask);
        assert!(address.starts_with("https://accounts.google.com/o/oauth2/v2/auth?client_id=abc&response_type=code"));
        assert!(address.contains("code_challenge_method=S256&code_challenge=challenge&access_type=offline"));
        assert!(address.ends_with("prompt=consent%20select_account"));
        assert!(sign_in_address("abc", Some("deniz@ornek.com"), false, &ask).ends_with("prompt=consent&login_hint=deniz%40ornek.com"));
        // The files are asked for only when the notes are to live there.
        assert!(!address.contains("drive.file"));
        assert!(sign_in_address("abc", None, true, &ask).contains("drive.file"));
    }

    #[test]
    fn every_permission_is_needed() {
        assert!(is_enough(&format!("openid {} {}", NEEDED[1], NEEDED[0]), &NEEDED));
        assert!(!is_enough(NEEDED[0], &NEEDED));
    }

    #[test]
    fn whose_account_it_is() {
        let work = parse_account(&json!({ "sub": "12", "email": "deniz@sirket.com", "hd": "sirket.com" })).unwrap();
        assert!(work.work && work.id == "12");
        assert!(!parse_account(&json!({ "sub": "13", "email": "deniz@ornek.com" })).unwrap().work);
        assert_eq!(parse_account(&json!({ "sub": "1/3", "email": "deniz@ornek.com" })), None);
    }

    #[test]
    fn why_google_said_no() {
        let because = |reason: &str| json!({ "error": { "errors": [{ "reason": reason }] } });
        assert_eq!(parse_fail(403, &because("accessNotConfigured")), Fail::TurnedOff);
        assert_eq!(parse_fail(403, &because("userRateLimitExceeded")), Fail::Service);
        assert_eq!(parse_fail(403, &because("storageQuotaExceeded")), Fail::Full);
        assert_eq!(parse_fail(403, &because("forbiddenForNonOrganizer")), Fail::Forbidden);
        assert_eq!(parse_fail(410, &because("deleted")), Fail::NotFound);
        assert_eq!(parse_fail(500, &Value::Null), Fail::Service);
    }

    #[test]
    fn no_secret_is_in_the_file() {
        let account = Account { id: "12".into(), address: "deniz@ornek.com".into(), work: false, notes: false, ended: true };
        let text = serde_json::to_string(&Kept { client: "abc".into(), accounts: vec![account] }).unwrap();
        assert!(!text.contains("secret") && !text.contains("token"));
        // Whether the permission is there is looked at anew at each start.
        assert!(!serde_json::from_str::<Kept>(&text).unwrap().accounts[0].ended);
    }

    /// By hand: `cargo test --lib google_refuses -- --ignored`.
    #[test]
    #[ignore = "asks the real service"]
    fn google_refuses_a_made_up_client() {
        let values = [("grant_type", "refresh_token"), ("refresh_token", "x"), ("client_id", "x"), ("client_secret", "x")];
        let answer = win32::request(Request {
            method: "POST",
            address: TOKEN,
            headers: &["Content-Type: application/x-www-form-urlencoded".into()],
            body: web::form(&values).as_bytes(),
            stay: false,
        })
        .unwrap();
        let all: Value = serde_json::from_slice(&answer.body).unwrap();
        assert_eq!((answer.status, all["error"].as_str()), (401, Some("invalid_client")));
        let list = send("x", "GET", "https://www.googleapis.com/calendar/v3/users/me/calendarList").unwrap();
        assert_eq!(list.status, 401);
    }
}
