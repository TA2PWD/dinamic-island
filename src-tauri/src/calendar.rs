//! The calendars and their events: those of the Google accounts (`google.rs`) and those of this computer. They are
//! read every few minutes and kept in a file, so that they show at once at the start and without internet. The
//! reminders come from here, because nothing in a tab runs while the island is closed. See docs/tabs/calendar.md.
//!
//! Times are milliseconds since the Unix epoch. An event that lasts all day has dates instead, like "2026-12-21":
//! it is that day wherever the computer is.

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::{fs, io, thread};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};

use crate::google::{self, Fail, Service};
use crate::{files, notes, trace, web, win32};

const API: &str = "https://www.googleapis.com/calendar/v3";
/// The calendar of this computer, and its place among the hidden accounts; the same as in src/calendar/state.ts.
const COMPUTER: &str = "computer";
const MINUTE: u64 = 60_000;
const DAY: u64 = 24 * 60 * MINUTE;
/// How far the events of Google are read, in days.
const BEFORE: u64 = 92;
const AHEAD: u64 = 366;
const EVERY: Duration = Duration::from_secs(5 * 60);
const AFTER_FAILURE: Duration = Duration::from_secs(60);
/// A deleted event can be brought back for so long; the same as in the document.
const UNDO: Duration = Duration::from_secs(5);
/// How often the clock is looked at. A wait does not count the time the computer sleeps.
const LOOK_EVERY: Duration = Duration::from_secs(5);
/// The clock went on by this much more than was waited: the computer slept.
const SLEPT: u64 = MINUTE;
/// At the start, reminders that came this long ago are told too, if their event has not started yet.
const LOOK_BACK: u64 = 60 * MINUTE;
const LONGEST_TITLE: usize = 200;
/// Google allows five reminders, at most four weeks before.
const MOST_REMINDERS: usize = 5;
const LONGEST_REMINDER: u32 = 40_320;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum When {
    Timed {
        start: u64,
        end: u64,
    },
    /// `until` is the day after the last one.
    Days {
        first: String,
        until: String,
    },
}

impl When {
    fn is_right(&self) -> bool {
        match self {
            Self::Timed { start, end } => start < end,
            Self::Days { first, until } => is_date(first) && is_date(until) && first < until,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Calendar {
    /// The account and Google's name for it, like "123/deniz@ornek.com", or `COMPUTER`.
    id: String,
    /// None for this computer.
    account: Option<String>,
    /// Empty for this computer: the web side names it in its own language.
    name: String,
    /// Like "#5ab0ff".
    colour: Option<String>,
    /// Events can be added to it.
    writable: bool,
    /// The main one of its account.
    primary: bool,
    on: bool,
    /// Those of an event that has none of its own, in minutes before.
    reminders: Vec<u32>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Event {
    /// The calendar and the event's own name in it, with a space between.
    id: String,
    calendar: String,
    /// The same for one event in several accounts.
    uid: String,
    title: String,
    when: When,
    /// Where the meeting is held; only an address of a service we know.
    link: Option<String>,
    /// In minutes before the start.
    reminders: Vec<u32>,
    editable: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Problem {
    /// Google did not answer.
    Service,
    /// The Calendar service is not turned on in the user's project.
    TurnedOff,
}

/// An event that was just deleted.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
struct Deleted {
    id: String,
    title: String,
    /// Which deletion it is: one brought back and deleted again has its full time again.
    #[serde(skip)]
    turn: u32,
}

/// Sent to the web side as `island://calendar`; the same as in src/calendar/state.ts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Shown {
    calendars: Vec<Calendar>,
    /// The accounts whose events are hidden; `COMPUTER` for this computer.
    hidden: Vec<String>,
    /// Only those to show.
    events: Vec<Event>,
    /// When the accounts were last read.
    synced: Option<u64>,
    problem: Option<Problem>,
    /// What was read of Google.
    from: u64,
    until: u64,
    /// The user went on without an account.
    started: bool,
    /// The calendar of the last new event.
    last: Option<String>,
    deleted: Option<Deleted>,
}

/// What belongs to the user and is nowhere else.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
struct Own {
    events: Vec<Event>,
    next_id: u32,
    /// The calendars the user turned on or off; the others are as in Google.
    on: BTreeMap<String, bool>,
    hidden: Vec<String>,
    started: bool,
    last: Option<String>,
}

/// What was read of Google.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
struct Read {
    calendars: Vec<Calendar>,
    events: Vec<Event>,
    synced: Option<u64>,
    from: u64,
    until: u64,
}

/// An event as the form gives it.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
pub struct Draft {
    /// None for a new one.
    id: Option<String>,
    calendar: String,
    title: String,
    when: When,
    /// None leaves them as they are.
    reminders: Option<Vec<u32>>,
}

impl Draft {
    fn tidy(mut self) -> Option<Self> {
        self.title = self.title.trim().chars().take(LONGEST_TITLE).collect();
        if let Some(reminders) = &mut self.reminders {
            reminders.retain(|minutes| *minutes <= LONGEST_REMINDER);
            reminders.truncate(MOST_REMINDERS);
        }
        (!self.title.is_empty() && self.when.is_right()).then_some(self)
    }
}

/// What the user does; the same as `Action` in src/calendar/state.ts.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    /// Goes on without an account.
    Start,
    Sync,
    Turn {
        calendar: String,
        on: bool,
    },
    /// `account` may be `COMPUTER`.
    Hide {
        account: String,
        hidden: bool,
    },
    Move {
        id: String,
        when: When,
    },
    Delete {
        id: String,
    },
    Undo,
    Join {
        id: String,
    },
}

/// Sent to the web side as `island://event`; see `IslandEvent` in src/events/catalogue.ts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Told {
    /// `minutes`: how long until it starts.
    EventSoon { key: String, title: String, start: u64, minutes: u64, join: bool },
}

// --- Dates -------------------------------------------------------------------------------

/// The days from 1 January 1970 to a date, by Howard Hinnant's method.
pub fn days_to(year: i64, month: i64, day: i64) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let of_era = year.rem_euclid(400);
    let of_year = (153 * ((month + 9) % 12) + 2) / 5 + day - 1;
    era * 146_097 + of_era * 365 + of_era / 4 - of_era / 100 + of_year - 719_468
}

/// The date so many days after 1 January 1970.
pub fn date_of(days: i64) -> (i64, i64, i64) {
    let days = days + 719_468;
    let era = days.div_euclid(146_097);
    let of_era = days.rem_euclid(146_097);
    let year = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * year + year / 4 - year / 100);
    let shifted = (5 * of_year + 2) / 153;
    let day = of_year - (153 * shifted + 2) / 5 + 1;
    let month = if shifted < 10 { shifted + 3 } else { shifted - 9 };
    (year + era * 400 + i64::from(month <= 2), month, day)
}

/// The number in a part of a text, if there is nothing but digits.
fn digits(text: &str, from: usize, to: usize) -> Option<i64> {
    text.get(from..to).filter(|part| part.bytes().all(|b| b.is_ascii_digit()))?.parse().ok()
}

/// "2026-12-21" as days.
pub fn parse_date(text: &str) -> Option<i64> {
    let (year, month, day) = (digits(text, 0, 4)?, digits(text, 5, 7)?, digits(text, 8, 10)?);
    let days = days_to(year, month, day);
    // The 30th of February would become a day of March.
    (text.get(4..5) == Some("-") && text.get(7..8) == Some("-") && date_of(days) == (year, month, day)).then_some(days)
}

fn is_date(text: &str) -> bool {
    text.len() == 10 && parse_date(text).is_some()
}

/// A moment as Google writes it: "2026-12-21T20:20:00+03:00", or with "Z".
pub fn parse_moment(text: &str) -> Option<u64> {
    let (hour, minute, second) = (digits(text, 11, 13)?, digits(text, 14, 16)?, digits(text, 17, 19)?);
    let rest = text.get(19..)?.trim_start_matches(|c: char| c == '.' || c.is_ascii_digit());
    let ahead = if rest == "Z" {
        0
    } else {
        let sign = if rest.starts_with('-') { -1 } else { 1 };
        sign * (digits(rest, 1, 3)? * 60 + digits(rest, 4, 6)?)
    };
    let seconds = parse_date(text)? * 86_400 + hour * 3600 + minute * 60 + second - ahead * 60;
    u64::try_from(seconds * 1000).ok()
}

/// "2026-12-21T17:20:00Z"
fn write_moment(at: u64) -> String {
    let seconds = (at / 1000) as i64;
    let (year, month, day) = date_of(seconds.div_euclid(86_400));
    let of_day = seconds.rem_euclid(86_400);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z", of_day / 3600, of_day / 60 % 60, of_day % 60)
}

// --- Reading what Google writes ----------------------------------------------------------

/// Whether an address leads to a meeting of a service we know. It comes from whoever sent the invitation, and
/// nothing else is ever opened.
fn is_meeting(address: &str) -> bool {
    let Some(rest) = address.strip_prefix("https://") else { return false };
    let Some((host, path)) = rest.split_once('/') else { return false };
    let starts = |ways: &[&str]| ways.iter().any(|way| path.strip_prefix(way).is_some_and(|rest| !rest.is_empty()));
    let plain = address.bytes().all(|b| b.is_ascii_graphic() && !matches!(b, b'"' | b'<' | b'>' | b'\\' | b'`' | b'^' | b'|'));
    plain
        && match host {
            "meet.google.com" => !path.is_empty(),
            "teams.microsoft.com" | "teams.live.com" => starts(&["l/meetup-join/", "meet/"]),
            _ => (host == "zoom.us" || host.ends_with(".zoom.us")) && starts(&["j/", "my/", "s/", "w/"]),
        }
}

/// The first meeting named in a text, which may be HTML.
fn find_meeting(text: &str) -> Option<String> {
    text.match_indices("https://").find_map(|(at, _)| {
        let rest = &text[at..];
        let end = rest.find(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | '<' | '>')).unwrap_or(rest.len());
        let address = rest[..end].replace("&amp;", "&");
        let address = address.trim_end_matches(['.', ',', ')', ';']);
        is_meeting(address).then(|| address.to_string())
    })
}

fn parse_link(event: &Value) -> Option<String> {
    let points = event["conferenceData"]["entryPoints"].as_array().into_iter().flatten();
    let video = points.filter(|point| point["entryPointType"] == "video").filter_map(|point| point["uri"].as_str());
    let said = event["hangoutLink"].as_str().into_iter().chain(video).find(|address| is_meeting(address)).map(Into::into);
    said.or_else(|| ["location", "description"].iter().find_map(|name| find_meeting(event[name].as_str()?)))
}

/// Those that show on the screen; the ones by e-mail are Google's to send.
fn parse_reminders(list: &Value) -> Vec<u32> {
    let shown = list.as_array().into_iter().flatten().filter(|one| one["method"] == "popup");
    shown.filter_map(|one| u32::try_from(one["minutes"].as_u64()?).ok()).collect()
}

fn parse_calendar(account: &str, one: &Value) -> Option<Calendar> {
    let is_colour = |text: &&str| text.len() == 7 && text.starts_with('#') && text.bytes().skip(1).all(|b| b.is_ascii_hexdigit());
    let primary = one["primary"] == true;
    Some(Calendar {
        id: format!("{account}/{}", one["id"].as_str()?),
        account: Some(account.into()),
        name: ["summaryOverride", "summary"].iter().find_map(|name| one[name].as_str()).unwrap_or_default().into(),
        colour: one["backgroundColor"].as_str().filter(is_colour).map(Into::into),
        writable: matches!(one["accessRole"].as_str(), Some("owner" | "writer")),
        primary,
        // As the user has it at Google.
        on: primary || one["selected"] == true,
        reminders: parse_reminders(&one["defaultReminders"]),
    })
}

fn parse_when(event: &Value) -> Option<When> {
    let (start, end) = (&event["start"], &event["end"]);
    let when = match (start["dateTime"].as_str(), end["dateTime"].as_str()) {
        (Some(start), Some(end)) => {
            let (start, end) = (parse_moment(start)?, parse_moment(end)?);
            // One without a length still has to show.
            When::Timed { start, end: end.max(start + 1) }
        }
        _ => When::Days { first: start["date"].as_str()?.into(), until: end["date"].as_str()?.into() },
    };
    when.is_right().then_some(when)
}

/// None for one that is not to be shown: called off, declined, or not an event but the place of work.
fn parse_event(calendar: &Calendar, event: &Value) -> Option<Event> {
    let name = event["id"].as_str()?;
    let kind = event["eventType"].as_str().unwrap_or("default");
    let me = event["attendees"].as_array().into_iter().flatten().find(|guest| guest["self"] == true);
    if event["status"] == "cancelled" || kind == "workingLocation" || me.is_some_and(|me| me["responseStatus"] == "declined") {
        return None;
    }
    let mine = event["organizer"].is_null() || event["organizer"]["self"] == true;
    let reminders = &event["reminders"];
    Some(Event {
        id: format!("{} {name}", calendar.id),
        calendar: calendar.id.clone(),
        uid: event["iCalUID"].as_str().unwrap_or(name).into(),
        title: event["summary"].as_str().unwrap_or_default().into(),
        when: parse_when(event)?,
        link: parse_link(event),
        reminders: if reminders["useDefault"] == true { calendar.reminders.clone() } else { parse_reminders(&reminders["overrides"]) },
        editable: calendar.writable && mine && kind == "default" && event["locked"] != true,
    })
}

/// An event as Google takes it. The other way to say when has to be taken away.
fn write_event(draft: &Draft) -> Value {
    let (start, end) = match &draft.when {
        When::Timed { start, end } => {
            (json!({ "dateTime": write_moment(*start), "date": null }), json!({ "dateTime": write_moment(*end), "date": null }))
        }
        When::Days { first, until } => (json!({ "date": first, "dateTime": null }), json!({ "date": until, "dateTime": null })),
    };
    let mut event = json!({ "summary": draft.title, "start": start, "end": end });
    if let Some(reminders) = &draft.reminders {
        let popups: Vec<Value> = reminders.iter().map(|minutes| json!({ "method": "popup", "minutes": minutes })).collect();
        event["reminders"] = json!({ "useDefault": false, "overrides": popups });
    }
    event
}

/// The events of a calendar at Google, or one of them.
fn address_of(calendar: &str, event: Option<&str>) -> Option<(String, String)> {
    let (account, name) = calendar.split_once('/')?;
    let event = event.map(|event| format!("/{}", web::escape(event))).unwrap_or_default();
    Some((account.into(), format!("{API}/calendars/{}/events{event}", web::escape(name))))
}

// --- The rules ---------------------------------------------------------------------------

/// Everything the island knows of the calendars.
#[derive(Debug, Default)]
struct All {
    own: Own,
    read: Read,
    problem: Option<Problem>,
    /// Deleted, but not yet at Google: the newest last.
    leaving: Vec<Deleted>,
    deletions: u32,
    /// The calendar of the notes, which shows only if the user wants it.
    left_out: Option<String>,
}

fn computer(own: &Own) -> Calendar {
    Calendar {
        id: COMPUTER.into(),
        account: None,
        name: String::new(),
        colour: None,
        writable: true,
        primary: false,
        on: own.on.get(COMPUTER).copied().unwrap_or(true),
        reminders: Vec::new(),
    }
}

impl All {
    fn calendars(&self) -> Vec<Calendar> {
        let shown = self.read.calendars.iter().filter(|calendar| Some(&calendar.id) != self.left_out.as_ref());
        let chosen = shown.map(|calendar| Calendar {
            on: self.own.on.get(&calendar.id).copied().unwrap_or(calendar.on),
            ..calendar.clone()
        });
        chosen.chain([computer(&self.own)]).collect()
    }

    fn events(&self) -> impl Iterator<Item = &Event> {
        self.read.events.iter().chain(&self.own.events)
    }

    fn event(&self, id: &str) -> Option<&Event> {
        self.events().find(|event| event.id == id)
    }

    fn is_hidden(&self, calendar: &Calendar) -> bool {
        let account = calendar.account.as_deref().unwrap_or(COMPUTER);
        !calendar.on || self.own.hidden.iter().any(|hidden| hidden == account)
    }

    fn shown_events(&self) -> Vec<Event> {
        let calendars = self.calendars();
        let on: HashSet<&str> = calendars.iter().filter(|calendar| !self.is_hidden(calendar)).map(|calendar| &*calendar.id).collect();
        let leaving = |event: &Event| self.leaving.iter().any(|one| one.id == event.id);
        self.events().filter(|event| on.contains(&*event.calendar) && !leaving(event)).cloned().collect()
    }

    fn shown(&self) -> Shown {
        Shown {
            calendars: self.calendars(),
            hidden: self.own.hidden.clone(),
            events: self.shown_events(),
            synced: self.read.synced,
            problem: self.problem,
            from: self.read.from,
            until: self.read.until,
            started: self.own.started,
            last: self.own.last.clone(),
            deleted: self.leaving.last().cloned(),
        }
    }

    /// Puts an event in place of the one with its id, or adds it.
    fn put(&mut self, event: Event) {
        let events = if event.calendar == COMPUTER { &mut self.own.events } else { &mut self.read.events };
        match events.iter_mut().find(|known| known.id == event.id) {
            Some(known) => *known = event,
            None => events.push(event),
        }
    }

    /// Takes an event off the list; it can still be brought back. Tells which deletion this is.
    fn delete(&mut self, id: &str) -> Option<u32> {
        let title = self.event(id).filter(|event| event.editable)?.title.clone();
        self.deletions += 1;
        self.leaving.retain(|one| one.id != id);
        self.leaving.push(Deleted { id: id.into(), title, turn: self.deletions });
        Some(self.deletions)
    }

    fn is_leaving(&self, turn: u32) -> bool {
        self.leaving.iter().any(|one| one.turn == turn)
    }

    fn take_out(&mut self, id: &str) {
        self.own.events.retain(|event| event.id != id);
        self.read.events.retain(|event| event.id != id);
    }

    /// Keeps an event of this computer.
    fn save_here(&mut self, draft: Draft) -> bool {
        let known = draft.id.as_deref().and_then(|id| self.event(id)).cloned();
        if known.is_some() != draft.id.is_some() {
            return false;
        }
        let event = match known {
            Some(known) => Event { title: draft.title, when: draft.when, reminders: draft.reminders.unwrap_or(known.reminders), ..known },
            None => {
                self.own.next_id += 1;
                let name = format!("{COMPUTER} {}", self.own.next_id);
                Event {
                    id: name.clone(),
                    calendar: COMPUTER.into(),
                    uid: name,
                    title: draft.title,
                    when: draft.when,
                    link: None,
                    reminders: draft.reminders.unwrap_or_default(),
                    editable: true,
                }
            }
        };
        self.put(event);
        true
    }

    /// Forgets what belongs to accounts that are gone.
    fn keep_accounts(&mut self, accounts: &[google::Account]) {
        let gone = |calendar: &str| match calendar.split_once('/') {
            Some((account, _)) => !accounts.iter().any(|one| one.id == account),
            None => false,
        };
        self.read.calendars.retain(|calendar| !gone(&calendar.id));
        self.read.events.retain(|event| !gone(&event.calendar));
        self.own.on.retain(|calendar, _| !gone(calendar));
        self.own.hidden.retain(|hidden| hidden == COMPUTER || accounts.iter().any(|one| one.id == *hidden));
        if self.own.last.as_deref().is_some_and(gone) {
            self.own.last = None;
        }
        if accounts.is_empty() {
            (self.read, self.problem) = (Read::default(), None);
        }
    }
}

/// The reminders that came after `last` and until `now`, each event once.
fn due(events: &[Event], last: u64, now: u64) -> Vec<Told> {
    let mut seen = HashSet::new();
    let mut told = Vec::new();
    for event in events {
        let When::Timed { start, .. } = event.when else { continue };
        let came = event.reminders.iter().any(|minutes| {
            let at = start.saturating_sub(u64::from(*minutes) * MINUTE);
            at > last && at <= now
        });
        // One that reminds as it starts is told in its first minute.
        let ahead = now < start + MINUTE && (now < start || event.reminders.contains(&0));
        if came && ahead && seen.insert((&event.uid, start)) {
            told.push(Told::EventSoon {
                key: event.id.clone(),
                title: event.title.clone(),
                start,
                minutes: start.saturating_sub(now).div_ceil(MINUTE),
                join: event.link.is_some(),
            });
        }
    }
    told
}

// --- The running app ---------------------------------------------------------------------

const FILE: &str = "calendar.json";
/// A file that could not be read is moved here, not lost.
const BROKEN: &str = "calendar.broken.json";
const READ_FILE: &str = "google-calendar.json";

fn load<T: Default + DeserializeOwned>(dir: &Path, name: &str, broken: Option<&str>) -> T {
    let file = dir.join(name);
    let Ok(text) = fs::read_to_string(&file) else { return T::default() };
    serde_json::from_str(&text).unwrap_or_else(|_| {
        if let Some(broken) = broken {
            let _ = fs::rename(&file, dir.join(broken));
        }
        T::default()
    })
}

fn write(dir: &Path, name: &str, what: &impl Serialize) {
    let written = serde_json::to_string(what).map_err(io::Error::from);
    if let Err(error) = written.and_then(|text| files::replace(dir, name, &text)) {
        eprintln!("the calendar could not be written: {error}");
    }
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64)
}

/// The calendars of the running app.
pub struct Keeper {
    all: Mutex<All>,
    /// The web side listens: reminders can be told.
    listening: AtomicBool,
    /// Counts the changes made at Google, so that a reading that began before one is not shown.
    edits: AtomicU32,
    folder: PathBuf,
    /// Asks for a reading of the accounts.
    wake: Sender<()>,
}

impl Keeper {
    pub fn new(folder: PathBuf, wake: Sender<()>) -> Self {
        let all = All { own: load(&folder, FILE, Some(BROKEN)), read: load(&folder, READ_FILE, None), ..All::default() };
        Self { all: Mutex::new(all), listening: AtomicBool::new(false), edits: AtomicU32::new(0), folder, wake }
    }

    pub fn shown(&self) -> Shown {
        self.all.lock().unwrap().shown()
    }

    /// The web side has begun to listen.
    pub fn announce(&self) {
        self.listening.store(true, Ordering::Relaxed);
    }

    pub fn sync(&self) {
        // Fails only once the thread has ended, and then the app is ending too.
        let _ = self.wake.send(());
    }

    /// An account came, went or was lost.
    pub fn accounts_changed(&self, app: &AppHandle) {
        let accounts = app.state::<google::Keeper>().accounts();
        self.change(app, |all| all.keep_accounts(&accounts));
        self.sync();
    }

    /// Shows the calendar of the notes again, or leaves it out.
    pub fn leave_out(&self, app: &AppHandle, calendar: Option<String>) {
        let back = self.change(app, |all| {
            let back = std::mem::replace(&mut all.left_out, calendar.clone()).filter(|back| Some(back) != calendar.as_ref());
            if let Some(back) = &back {
                all.own.on.insert(back.clone(), true);
            }
            back
        });
        if back.is_some() {
            self.sync();
        }
    }

    /// Shows a calendar that has just been made, or found, for the notes.
    pub fn bring_in(&self, app: &AppHandle, calendar: String) {
        self.change(app, |all| all.own.on.insert(calendar, true));
        self.sync();
    }

    fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut All) -> T) -> T {
        let mut all = self.all.lock().unwrap();
        let (own, read, before) = (all.own.clone(), all.read.clone(), all.shown());
        let result = change(&mut all);
        if all.own != own {
            write(&self.folder, FILE, &all.own);
        }
        if all.read != read {
            write(&self.folder, READ_FILE, &all.read);
        }
        let shown = all.shown();
        if shown != before {
            let _ = app.emit("island://calendar", shown);
        }
        result
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        match action {
            Action::Start => self.change(app, |all| all.own.started = true),
            Action::Sync => self.sync(),
            Action::Turn { calendar, on } => {
                self.change(app, |all| all.own.on.insert(calendar, on));
                self.sync();
            }
            Action::Hide { account, hidden } => {
                self.change(app, |all| {
                    all.own.hidden.retain(|one| *one != account);
                    if hidden {
                        all.own.hidden.push(account);
                    }
                });
                self.sync();
            }
            Action::Move { id, when } => self.move_to(app, &id, when),
            Action::Delete { id } => self.delete(app, id),
            Action::Undo => self.change(app, |all| {
                all.leaving.pop();
            }),
            Action::Join { id } => {
                let link = self.all.lock().unwrap().event(&id).and_then(|event| event.link.clone());
                if let Some(link) = link.filter(|link| is_meeting(link)) {
                    win32::open_address(&link);
                }
            }
        }
    }

    /// Adds an event or changes one. Tells whether it was done.
    pub fn save(&self, app: &AppHandle, draft: Draft) -> bool {
        let Some(draft) = draft.tidy() else { return false };
        let (known, calendar) = {
            let all = self.all.lock().unwrap();
            let known = draft.id.as_deref().and_then(|id| all.event(id)).cloned();
            // An event stays in its calendar.
            let calendar = known.as_ref().map_or(&draft.calendar, |event| &event.calendar);
            (known.clone(), all.calendars().into_iter().find(|one| one.id == *calendar))
        };
        let Some(calendar) = calendar.filter(|calendar| calendar.writable) else { return false };
        if known.is_some() != draft.id.is_some() || known.as_ref().is_some_and(|event| !event.editable) {
            return false;
        }
        let new = draft.id.is_none();
        let done = if calendar.id == COMPUTER {
            self.change(app, |all| all.save_here(draft))
        } else {
            self.save_at_google(app, &calendar, &draft)
        };
        if done && new {
            self.change(app, |all| {
                all.own.last = Some(calendar.id.clone());
                // What was just added has to be seen.
                all.own.on.insert(calendar.id.clone(), true);
                let account = calendar.account.as_deref().unwrap_or(COMPUTER);
                all.own.hidden.retain(|hidden| hidden != account);
            });
        }
        done
    }

    fn save_at_google(&self, app: &AppHandle, calendar: &Calendar, draft: &Draft) -> bool {
        let name = draft.id.as_deref().and_then(|id| id.rsplit_once(' ')).map(|(_, name)| name);
        let Some((account, address)) = address_of(&calendar.id, name) else { return false };
        let method = if name.is_some() { "PATCH" } else { "POST" };
        let google = app.state::<google::Keeper>();
        let answer = google.call(app, &account, method, &format!("{address}?sendUpdates=none"), Some(&write_event(draft)));
        self.edits.fetch_add(1, Ordering::Relaxed);
        match answer {
            Ok(answer) => {
                if let Some(event) = parse_event(calendar, &answer) {
                    self.change(app, |all| all.put(event));
                }
                self.sync();
                true
            }
            Err(_) => false,
        }
    }

    /// The event moves at once, and goes back when Google does not take it.
    fn move_to(&self, app: &AppHandle, id: &str, when: When) {
        let Some(old) = self.all.lock().unwrap().event(id).filter(|event| event.editable).cloned() else { return };
        if !when.is_right() || old.when == when {
            return;
        }
        let draft = Draft {
            id: Some(id.into()),
            calendar: old.calendar.clone(),
            title: old.title.clone(),
            when: when.clone(),
            reminders: None,
        };
        // The title may be empty at Google, and then it may stay so.
        let calendar = self.change(app, |all| {
            all.put(Event { when, ..old.clone() });
            all.calendars().into_iter().find(|calendar| calendar.id == old.calendar)
        });
        let Some(calendar) = calendar.filter(|calendar| calendar.id != COMPUTER) else { return };
        if !self.save_at_google(app, &calendar, &draft) {
            self.change(app, |all| all.put(old));
        }
    }

    /// The event is gone from the list at once; at Google only when it can no longer be brought back.
    fn delete(&self, app: &AppHandle, id: String) {
        let Some(turn) = self.change(app, |all| all.delete(&id)) else { return };
        let app = app.clone();
        thread::spawn(move || {
            thread::sleep(UNDO);
            app.state::<Self>().delete_for_good(&app, &id, turn);
        });
    }

    fn delete_for_good(&self, app: &AppHandle, id: &str, turn: u32) {
        if !self.all.lock().unwrap().is_leaving(turn) {
            return;
        }
        let address = id.rsplit_once(' ').and_then(|(calendar, name)| address_of(calendar, Some(name)));
        let gone = address.is_none_or(|(account, address)| {
            let google = app.state::<google::Keeper>();
            let answer = google.call(app, &account, "DELETE", &format!("{address}?sendUpdates=none"), None);
            self.edits.fetch_add(1, Ordering::Relaxed);
            // Someone else may have deleted it meanwhile.
            matches!(answer, Ok(_) | Err(Fail::NotFound))
        });
        self.change(app, |all| {
            all.leaving.retain(|one| one.id != id);
            if gone {
                all.take_out(id);
            } else {
                all.problem = Some(Problem::Service);
            }
        });
    }

    /// Reads the accounts. Tells whether all of them answered.
    fn read(&self, app: &AppHandle) -> bool {
        let google = app.state::<google::Keeper>();
        let accounts = google.accounts();
        if accounts.is_empty() {
            return true;
        }
        // What the user changes meanwhile may be missing in the answers, so then it is read again.
        for _ in 0..3 {
            let edits = self.edits.load(Ordering::Relaxed);
            let today = now() / DAY * DAY;
            let (from, until) = (today - BEFORE * DAY, today + AHEAD * DAY);
            let mut fail = None;
            let mut found = Vec::new();
            for account in accounts.iter().filter(|account| account.serves(Service::Calendar)) {
                match self.read_account(app, &account.id, from, until) {
                    Ok(one) => found.push((&account.id, one)),
                    // The account itself says so.
                    Err(Fail::Ended) => {}
                    Err(problem) => fail = Some(problem),
                }
            }
            if self.edits.load(Ordering::Relaxed) != edits {
                continue;
            }
            self.change(app, |all| {
                for (account, (calendars, events)) in found {
                    let is_of = |calendar: &str| calendar.split_once('/').is_some_and(|(one, _)| one == account);
                    all.read.calendars.retain(|calendar| !is_of(&calendar.id));
                    all.read.events.retain(|event| !is_of(&event.calendar));
                    all.read.calendars.extend(calendars);
                    all.read.events.extend(events);
                }
                all.problem = fail.map(|fail| if fail == Fail::TurnedOff { Problem::TurnedOff } else { Problem::Service });
                if fail.is_none() {
                    (all.read.synced, all.read.from, all.read.until) = (Some(now()), from, until);
                }
                // An account may have been removed while it was read.
                all.keep_accounts(&google.accounts());
            });
            return fail.is_none();
        }
        true
    }

    fn read_account(&self, app: &AppHandle, account: &str, from: u64, until: u64) -> Result<(Vec<Calendar>, Vec<Event>), Fail> {
        let list = self.pages(app, account, &format!("{API}/users/me/calendarList?maxResults=250"))?;
        let mut calendars: Vec<Calendar> = list.iter().filter_map(|one| parse_calendar(account, one)).collect();
        // The main one first, the others as Google has them.
        calendars.sort_by_key(|calendar| !calendar.primary);
        let (chosen, hidden, left_out) = {
            let all = self.all.lock().unwrap();
            (all.own.on.clone(), all.own.hidden.iter().any(|one| one == account), all.left_out.clone())
        };
        let mut events = Vec::new();
        for calendar in calendars.iter().filter(|one| !hidden && Some(&one.id) != left_out.as_ref() && chosen.get(&one.id).copied().unwrap_or(one.on)) {
            let Some((_, address)) = address_of(&calendar.id, None) else { continue };
            let asked = web::form(&[
                ("singleEvents", "true"),
                ("maxResults", "2500"),
                ("timeMin", &write_moment(from)),
                ("timeMax", &write_moment(until)),
                ("fields", "nextPageToken,items(id,iCalUID,status,summary,location,description,start,end,hangoutLink,conferenceData/entryPoints(entryPointType,uri),reminders,organizer/self,attendees(self,responseStatus),eventType,locked)"),
            ]);
            match self.pages(app, account, &format!("{address}?{asked}")) {
                Ok(list) => events.extend(list.iter().filter_map(|one| parse_event(calendar, one))),
                // One calendar that cannot be read does not hold up the others.
                Err(Fail::Forbidden | Fail::NotFound) => {}
                Err(fail) => return Err(fail),
            }
        }
        Ok((calendars, events))
    }

    /// Everything in a list that comes in pages.
    fn pages(&self, app: &AppHandle, account: &str, address: &str) -> Result<Vec<Value>, Fail> {
        const MOST_PAGES: usize = 10;
        let google = app.state::<google::Keeper>();
        let mut all = Vec::new();
        let mut page = String::new();
        for _ in 0..MOST_PAGES {
            let mut answer = google.call(app, account, "GET", &format!("{address}{page}"), None)?;
            if let Value::Array(items) = answer["items"].take() {
                all.extend(items);
            }
            match answer["nextPageToken"].as_str() {
                Some(next) => page = format!("&pageToken={}", web::escape(next)),
                None => break,
            }
        }
        Ok(all)
    }
}

/// Reads the accounts when asked, and every few minutes, until the app ends.
pub fn follow(app: AppHandle, wakes: Receiver<()>) {
    let keeper = app.state::<Keeper>();
    let mut rest = Duration::ZERO;
    loop {
        if wakes.recv_timeout(rest) == Err(RecvTimeoutError::Disconnected) {
            return;
        }
        // Several asks at once are one.
        while wakes.try_recv().is_ok() {}
        rest = if keeper.read(&app) { EVERY } else { AFTER_FAILURE };
    }
}

/// Tells of the events that start soon, until the app ends.
pub fn remind(app: AppHandle) {
    let keeper = app.state::<Keeper>();
    let mut last = None;
    loop {
        if keeper.listening.load(Ordering::Relaxed) {
            let (now, mut events) = (now(), keeper.all.lock().unwrap().shown_events());
            // The notes remind of themselves.
            let notes = app.state::<notes::Keeper>().calendar();
            events.retain(|event| Some(&event.calendar) != notes.as_ref());
            let before = last.unwrap_or(now.saturating_sub(LOOK_BACK));
            for told in due(&events, before, now) {
                let _ = app.emit("island://event", &told);
                trace::mark("event", "event-soon");
            }
            if last.is_some_and(|last| now > last + LOOK_EVERY.as_millis() as u64 + SLEPT) {
                keeper.sync();
            }
            last = Some(now);
        }
        thread::sleep(LOOK_EVERY);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 21 December 2026, 20:20 in Istanbul.
    const START: u64 = 1_797_873_600_000;

    fn calendar(id: &str) -> Calendar {
        Calendar {
            id: id.into(),
            account: id.split_once('/').map(|(account, _)| account.into()),
            name: id.into(),
            colour: None,
            writable: true,
            primary: false,
            on: true,
            reminders: vec![10],
        }
    }

    fn event(id: &str, start: u64, reminders: &[u32]) -> Event {
        let calendar = id.rsplit_once(' ').unwrap().0.to_string();
        let when = When::Timed { start, end: start + 60 * MINUTE };
        Event { id: id.into(), calendar, uid: id.into(), title: "Toplantı".into(), when, link: None, reminders: reminders.into(), editable: true }
    }

    fn draft(title: &str) -> Draft {
        let when = When::Timed { start: START, end: START + 60 * MINUTE };
        Draft { id: None, calendar: COMPUTER.into(), title: title.into(), when, reminders: Some(vec![10]) }
    }

    fn account(id: &str) -> google::Account {
        serde_json::from_value(json!({ "id": id, "address": "deniz@ornek.com", "work": false })).unwrap()
    }

    #[test]
    fn dates_there_and_back() {
        assert_eq!(days_to(1970, 1, 1), 0);
        for days in (-800..40_000).step_by(17) {
            let (year, month, day) = date_of(days);
            assert_eq!(days_to(year, month, day), days);
        }
        assert_eq!(date_of(days_to(2028, 2, 29)), (2028, 2, 29));
        assert!(is_date("2026-12-21") && is_date("2028-02-29"));
        assert!(!is_date("2026-02-30") && !is_date("2026-13-01") && !is_date("21.12.2026") && !is_date("2026-12-21T"));
    }

    #[test]
    fn moments_in_any_time_zone() {
        assert_eq!(parse_moment("2026-12-21T20:20:00+03:00"), Some(START));
        assert_eq!(parse_moment("2026-12-21T17:20:00Z"), Some(START));
        assert_eq!(parse_moment("2026-12-21T12:20:00.000-05:00"), Some(START));
        assert_eq!(write_moment(START), "2026-12-21T17:20:00Z");
        assert_eq!(parse_moment("2026-12-21"), None);
        assert_eq!(parse_moment("yarın 14.00 gibi bir şey"), None);
    }

    #[test]
    fn only_meetings_of_known_services_are_opened() {
        for good in [
            "https://meet.google.com/abc-defg-hij",
            "https://zoom.us/j/123?pwd=a",
            "https://us02web.zoom.us/j/123",
            "https://teams.microsoft.com/l/meetup-join/19%3ameeting",
            "https://teams.live.com/meet/93",
        ] {
            assert!(is_meeting(good), "{good}");
        }
        for bad in [
            "http://meet.google.com/abc",
            "https://meet.google.com/",
            "https://meet.google.com.evil.com/abc",
            "https://evil.com/meet.google.com/abc",
            "https://x@evilzoom.us/j/1",
            "https://evil.com:443@zoom.us/j/1",
            "https://support.zoom.us/hc/article",
            "https://zoom.us/j/1\" --flag",
            "file:///C:/x",
        ] {
            assert!(!is_meeting(bad), "{bad}");
        }
    }

    #[test]
    fn the_meeting_is_found_wherever_it_is_written() {
        let link = |event: Value| parse_link(&event);
        let meet = Some("https://meet.google.com/abc-defg-hij".to_string());
        assert_eq!(link(json!({ "hangoutLink": "https://meet.google.com/abc-defg-hij" })), meet);
        let points = json!([{ "entryPointType": "phone", "uri": "tel:1" }, { "entryPointType": "video", "uri": "https://zoom.us/j/1" }]);
        assert_eq!(link(json!({ "conferenceData": { "entryPoints": points } })).as_deref(), Some("https://zoom.us/j/1"));
        let html = "Bkz. https://ornek.com, <a href=\"https://zoom.us/j/9?a=1&amp;pwd=x\">Katıl</a>";
        assert_eq!(link(json!({ "description": html })).as_deref(), Some("https://zoom.us/j/9?a=1&pwd=x"));
        assert_eq!(link(json!({ "location": "Oda 3 (https://zoom.us/j/7)." })).as_deref(), Some("https://zoom.us/j/7"));
        assert_eq!(link(json!({ "location": "https://ornek.com/oda" })), None);
    }

    fn google_event(change: Value) -> Value {
        let mut event = json!({
            "id": "e1", "iCalUID": "e1@google.com", "status": "confirmed", "summary": "Tasarım toplantısı",
            "start": { "dateTime": "2026-12-21T20:20:00+03:00" }, "end": { "dateTime": "2026-12-21T21:20:00+03:00" },
            "organizer": { "self": true }, "reminders": { "useDefault": true }
        });
        event.as_object_mut().unwrap().extend(change.as_object().unwrap().clone());
        event
    }

    #[test]
    fn an_event_of_google() {
        let home = calendar("1/deniz@ornek.com");
        let parse = |change: Value| parse_event(&home, &google_event(change));
        let plain = parse(json!({})).unwrap();
        assert_eq!(plain.id, "1/deniz@ornek.com e1");
        assert_eq!(plain.when, When::Timed { start: START, end: START + 60 * MINUTE });
        assert_eq!((plain.reminders, plain.editable), (vec![10], true));

        let own = json!({ "reminders": { "useDefault": false, "overrides": [{ "method": "email", "minutes": 60 }, { "method": "popup", "minutes": 5 }] } });
        assert_eq!(parse(own).unwrap().reminders, [5]);
        let whole = parse(json!({ "start": { "date": "2026-12-31" }, "end": { "date": "2027-01-01" } })).unwrap();
        assert_eq!(whole.when, When::Days { first: "2026-12-31".into(), until: "2027-01-01".into() });

        // Someone else's, one Google made, and one in a calendar that is only read.
        assert!(!parse(json!({ "organizer": { "email": "deniz@sirket.com" } })).unwrap().editable);
        assert!(!parse(json!({ "eventType": "birthday" })).unwrap().editable);
        let read_only = Calendar { writable: false, ..home.clone() };
        assert!(!parse_event(&read_only, &google_event(json!({}))).unwrap().editable);

        assert_eq!(parse(json!({ "status": "cancelled" })), None);
        assert_eq!(parse(json!({ "attendees": [{ "self": true, "responseStatus": "declined" }] })), None);
        assert_eq!(parse(json!({ "eventType": "workingLocation" })), None);
    }

    #[test]
    fn a_calendar_of_google() {
        let one = json!({ "id": "a b@group.calendar.google.com", "summary": "Spor", "backgroundColor": "#16a765", "accessRole": "reader" });
        let sport = parse_calendar("1", &one).unwrap();
        assert_eq!((&*sport.id, sport.on, sport.writable), ("1/a b@group.calendar.google.com", false, false));
        assert_eq!(sport.colour.as_deref(), Some("#16a765"));
        let main = json!({ "id": "x", "summary": "X", "primary": true, "backgroundColor": "red;", "accessRole": "owner" });
        let main = parse_calendar("1", &main).unwrap();
        assert_eq!((main.on, main.writable, main.colour), (true, true, None));
        let (account, address) = address_of(&sport.id, Some("e1")).unwrap();
        assert_eq!((&*account, &*address), ("1", "https://www.googleapis.com/calendar/v3/calendars/a%20b%40group.calendar.google.com/events/e1"));
    }

    #[test]
    fn what_google_is_told() {
        let timed = write_event(&draft("Diş"));
        assert_eq!(timed["start"], json!({ "dateTime": "2026-12-21T17:20:00Z", "date": null }));
        assert_eq!(timed["reminders"]["overrides"], json!([{ "method": "popup", "minutes": 10 }]));
        let days = When::Days { first: "2026-12-21".into(), until: "2026-12-22".into() };
        let whole = write_event(&Draft { when: days, reminders: None, ..draft("Diş") });
        assert_eq!(whole["end"], json!({ "date": "2026-12-22", "dateTime": null }));
        assert!(whole.get("reminders").is_none());
    }

    #[test]
    fn a_draft_that_makes_no_sense() {
        assert_eq!(draft("  "), draft("  "));
        assert_eq!(draft("  ").tidy(), None);
        assert_eq!(Draft { when: When::Timed { start: 5, end: 5 }, ..draft("a") }.tidy(), None);
        assert_eq!(Draft { when: When::Days { first: "2026-12-21".into(), until: "x".into() }, ..draft("a") }.tidy(), None);
        let long = Draft { reminders: Some(vec![10, 99_999]), ..draft(&"a".repeat(300)) }.tidy().unwrap();
        assert_eq!((long.title.len(), long.reminders), (LONGEST_TITLE, Some(vec![10])));
    }

    #[test]
    fn events_of_this_computer() {
        let mut all = All::default();
        assert!(all.save_here(draft("Diş randevusu")));
        assert!(all.save_here(draft("Alışveriş")));
        let first = all.own.events[0].clone();
        assert_eq!(first.reminders, [10]);
        assert!(all.save_here(Draft { id: Some(first.id.clone()), reminders: None, ..draft("Doktor") }));
        assert_eq!((all.own.events.len(), &*all.own.events[0].title), (2, "Doktor"));
        assert_eq!(all.own.events[0].reminders, [10]);
        assert!(!all.save_here(Draft { id: Some("computer 99".into()), ..draft("Yok") }));
        all.take_out(&first.id);
        // A number is not used twice.
        assert!(all.save_here(draft("Yeni")));
        assert_eq!(all.own.events[1].id, "computer 3");
    }

    fn two_accounts() -> All {
        let read = Read {
            calendars: vec![calendar("1/a"), calendar("2/b")],
            events: vec![event("1/a x", START, &[10]), event("2/b y", START, &[])],
            synced: Some(1),
            ..Read::default()
        };
        All { read, ..All::default() }
    }

    fn names(all: &All) -> Vec<String> {
        all.shown_events().into_iter().map(|event| event.id).collect()
    }

    #[test]
    fn only_what_is_turned_on_shows() {
        let mut all = two_accounts();
        all.save_here(draft("Burada"));
        assert_eq!(names(&all), ["1/a x", "2/b y", "computer 1"]);
        all.own.on.insert("1/a".into(), false);
        all.own.hidden.push(COMPUTER.into());
        assert_eq!(names(&all), ["2/b y"]);
        all.leaving.push(Deleted { id: "2/b y".into(), title: String::new(), turn: 1 });
        assert!(names(&all).is_empty());
        assert_eq!(all.shown().deleted.unwrap().id, "2/b y");
    }

    #[test]
    fn an_event_deleted_again_has_its_time_again() {
        let mut all = two_accounts();
        let first = all.delete("1/a x").unwrap();
        all.leaving.pop();
        let second = all.delete("1/a x").unwrap();
        assert!(!all.is_leaving(first) && all.is_leaving(second));
        assert_eq!(all.delete("1/a gone"), None);
    }

    #[test]
    fn nothing_stays_of_an_account_that_is_gone() {
        let mut all = two_accounts();
        all.save_here(draft("Burada"));
        all.own.on = BTreeMap::from([("1/a".into(), true), ("2/b".into(), true), (COMPUTER.into(), true)]);
        all.own.hidden = vec!["2".into()];
        all.own.last = Some("2/b".into());
        all.keep_accounts(&[account("1")]);
        assert_eq!(names(&all), ["1/a x", "computer 1"]);
        assert_eq!((all.own.on.len(), all.own.hidden.len(), &all.own.last), (2, 0, &None));
        all.keep_accounts(&[]);
        assert_eq!((names(&all), all.read), (vec!["computer 1".to_string()], Read::default()));
    }

    #[test]
    fn a_reminder_is_told_once_and_in_time() {
        let events = [event("1/a x", START, &[10, 30])];
        let minutes = |last: u64, now: u64| {
            due(&events, last, now).into_iter().map(|Told::EventSoon { minutes, .. }| minutes).collect::<Vec<_>>()
        };
        let ten = START - 10 * MINUTE;
        assert_eq!(minutes(ten - 5000, ten - 1), Vec::<u64>::new());
        assert_eq!(minutes(ten - 1, ten), [10]);
        assert_eq!(minutes(ten, ten + 5000), Vec::<u64>::new());
        // The computer slept over both: told once, with the time that is left.
        assert_eq!(minutes(START - 60 * MINUTE, START - 3 * MINUTE - 1), [4]);
        // It has started already.
        assert_eq!(minutes(START - 60 * MINUTE, START), Vec::<u64>::new());
        assert!(matches!(due(&[event("1/a x", START, &[0])], START - 1, START + 1)[..], [Told::EventSoon { minutes: 0, .. }]));
    }

    #[test]
    fn the_same_event_in_two_accounts_is_told_once() {
        let twin = |id: &str| Event { uid: "same".into(), ..event(id, START, &[10]) };
        assert_eq!(due(&[twin("1/a x"), twin("2/b x")], 0, START - 1).len(), 1);
        let whole = Event { when: When::Days { first: "2026-12-21".into(), until: "2026-12-22".into() }, ..twin("1/a z") };
        assert_eq!(due(&[whole], 0, START).len(), 0);
    }

    #[test]
    fn the_names_the_web_side_knows() {
        let told = Told::EventSoon { key: "k".into(), title: "T".into(), start: 1, minutes: 10, join: true };
        assert_eq!(serde_json::to_value(told).unwrap()["kind"], "event-soon");
        let action = json!({ "do": "move", "id": "a", "when": { "kind": "days", "first": "2026-12-21", "until": "2026-12-22" } });
        assert!(matches!(serde_json::from_value(action), Ok(Action::Move { .. })));
    }

    #[test]
    fn a_broken_file_is_set_aside() {
        let dir = std::env::temp_dir().join(format!("knoll-calendar-{}", std::process::id()));
        files::replace(&dir, FILE, "{ half").unwrap();
        assert_eq!(load::<Own>(&dir, FILE, Some(BROKEN)), Own::default());
        assert!(dir.join(BROKEN).exists());
        fs::remove_dir_all(dir).unwrap();
    }
}
