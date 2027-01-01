//! Keeps the notes of `notes.rs` in a Google account too, if the user chose one. A note with a time is an event in a
//! calendar of its own; one without, and every file, lies in a folder in Drive. The island made both, and the
//! permission reaches no other file in Drive.
//!
//! Each round reads everything there, takes in what changed, then sends what changed here. When a note changed in both
//! places the last change stays. See docs/tabs/notes.md.

use std::collections::HashSet;
use std::fs;
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};

use crate::calendar::{self, date_of, parse_date, parse_moment};
use crate::google::{self, Fail, Message, Service};
use crate::notes::{self, All, Home, Keeper, Kept, Note, Problem, Repeat, weekday};
use crate::{old_name, trace, web, win32};

const EVERY: Duration = Duration::from_secs(5 * 60);
const AFTER_FAILURE: Duration = Duration::from_secs(60);
/// Changes made one after another go in one round.
const SETTLE: Duration = Duration::from_secs(2);

const CALENDARS: &str = "https://www.googleapis.com/calendar/v3";
const DRIVE: &str = "https://www.googleapis.com/drive/v3/files";
const UPLOAD: &str = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER_TYPE: &str = "application/vnd.google-apps.folder";
const FOLDER_NAME: &str = "Knoll";
/// In the calendar's description, to find it again from another computer.
const MARK: &str = "Knoll: notes";
/// In a calendar made before the app was renamed.
const OLD_MARK: &str = "Dinamic Island: notes";
/// Before the title of a done note.
const DONE: &str = "✓ ";
/// In minutes, for the calendar.
const LENGTH: i64 = 15;
/// A day without a time.
const MORNING: i64 = 9 * 60;
const DAYS: [&str; 7] = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

/// By what a calendar says of itself.
fn is_our_calendar(description: &str) -> bool {
    [MARK, OLD_MARK].iter().any(|mark| description.starts_with(mark))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Event,
    Drive,
}

/// Where something lies at Google.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Place {
    kind: Kind,
    id: String,
    /// When it last changed there, as Google writes it.
    stamp: String,
}

impl Place {
    pub fn drive(id: String) -> Self {
        Self { kind: Kind::Drive, id, stamp: String::new() }
    }

    pub fn is_same(&self, other: &Self) -> bool {
        (self.kind, &self.id) == (other.kind, &other.id)
    }
}

/// A note as Google has it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Item {
    pub place: Place,
    /// `None` for an event the user added there.
    pub uid: Option<String>,
    pub title: String,
    /// Read only when it is needed, for a note in Drive.
    pub text: String,
    /// Its name and colour.
    pub tag: Option<(String, String)>,
    pub at: Option<i64>,
    pub repeat: Option<Repeat>,
    pub done: Option<u64>,
    pub changed: u64,
}

/// A file of a note in Drive.
struct Attached {
    id: String,
    uid: String,
    name: String,
    bytes: u64,
}

// --- Reading and writing what Google takes -----------------------------------------------

fn write_wall(at: i64) -> String {
    let (year, month, day) = date_of(at.div_euclid(24 * 60));
    let of_day = at.rem_euclid(24 * 60);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:00", of_day / 60, of_day % 60)
}

/// The clock's time in "2026-12-24T20:30:00+03:00"; Google was asked for the time here.
fn parse_wall(text: &str) -> Option<i64> {
    let day = parse_date(text.get(..10)?)?;
    let part = |from: usize| text.get(from..from + 2)?.parse::<i64>().ok();
    Some(day * 24 * 60 + part(11)? * 60 + part(14)?)
}

fn write_repeat(repeat: &Repeat) -> String {
    // In a month without the day, the last one there is.
    let until = |day: u8| (day.min(28)..=day).map(|day| day.to_string()).collect::<Vec<_>>().join(",");
    let rule = match repeat {
        Repeat::Day => "DAILY".into(),
        Repeat::Weekdays => format!("WEEKLY;BYDAY={}", DAYS[..5].join(",")),
        Repeat::Week { days } => {
            let days: Vec<_> = days.iter().filter_map(|day| DAYS.get(usize::from(*day)).copied()).collect();
            format!("WEEKLY;BYDAY={}", days.join(","))
        }
        Repeat::Month { day } => format!("MONTHLY;BYMONTHDAY={};BYSETPOS=-1", until(*day)),
        Repeat::Year { month, day } => format!("YEARLY;BYMONTH={month};BYMONTHDAY={};BYSETPOS=-1", until(*day)),
    };
    format!("RRULE:FREQ={rule}")
}

/// `None` for a rule the notes do not have, such as every second week.
fn parse_repeat(rules: &Value, at: i64) -> Option<Repeat> {
    let rule = rules.as_array()?.iter().filter_map(Value::as_str).find_map(|rule| rule.strip_prefix("RRULE:"))?;
    let part = |name: &str| rule.split(';').find_map(|part| part.split_once('=').filter(|(key, _)| *key == name)).map(|(_, value)| value);
    if part("COUNT").is_some() || part("UNTIL").is_some() || part("INTERVAL").is_some_and(|every| every != "1") {
        return None;
    }
    let day = at.div_euclid(24 * 60);
    let (_, month, of_month) = date_of(day);
    let last = |days: &str| days.split(',').filter_map(|day| day.parse::<u8>().ok()).max();
    let of_month = part("BYMONTHDAY").map_or(Some(of_month as u8), last)?;
    match (part("FREQ")?, part("BYDAY")) {
        ("DAILY", None) => Some(Repeat::Day),
        ("WEEKLY", None) => Some(Repeat::Week { days: vec![weekday(day)] }),
        ("WEEKLY", Some(days)) => {
            let mut days = days.split(',').map(|day| DAYS.iter().position(|one| *one == day).map(|at| at as u8)).collect::<Option<Vec<_>>>()?;
            days.sort_unstable();
            Some(if days == [0, 1, 2, 3, 4] { Repeat::Weekdays } else { Repeat::Week { days } })
        }
        ("MONTHLY", None) => Some(Repeat::Month { day: of_month }),
        ("YEARLY", None) => Some(Repeat::Year { month: month as u8, day: of_month }),
        _ => None,
    }
}

/// Google's own pages write descriptions as HTML.
fn plain(text: &str) -> String {
    if !["<br", "</", "&nbsp;", "&amp;", "&lt;", "&gt;", "&quot;"].iter().any(|sign| text.contains(sign)) {
        return text.into();
    }
    let mut out = String::new();
    let mut rest = text;
    while let Some(at) = rest.find('<') {
        out.push_str(&rest[..at]);
        let Some(end) = rest[at..].find('>') else {
            rest = &rest[at..];
            break;
        };
        let tag = rest[at + 1..at + end].to_ascii_lowercase();
        if tag.starts_with("br") || tag == "/p" || tag == "/li" || tag == "/div" {
            out.push('\n');
        }
        rest = &rest[at + end + 1..];
    }
    out.push_str(rest);
    let out = out.replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'");
    out.replace("&amp;", "&").trim_end().into()
}

/// What the island writes beside a note: which one it is, its tag, and when it was done.
fn write_properties(note: &Note, kept: &Kept) -> Value {
    let tag = kept.tags.iter().find(|tag| Some(tag.id) == note.tag);
    json!({
        "note": note.uid,
        "tag": tag.map_or("", |tag| &tag.name),
        "colour": tag.map_or("", |tag| &tag.colour),
        "done": note.done.map(|done| done.to_string()).unwrap_or_default(),
    })
}

/// The title and the time it was done. The sign before the title says whether it is done, because the user can change it.
fn parse_title(title: &str, properties: &Value, changed: u64) -> (String, Option<u64>) {
    let Some(rest) = title.trim().strip_prefix('✓') else { return (title.trim().into(), None) };
    let done = properties["done"].as_str().and_then(|done| done.parse().ok()).unwrap_or(changed);
    (rest.trim().into(), Some(done))
}

fn parse_tag(properties: &Value) -> Option<(String, String)> {
    let part = |name: &str| properties[name].as_str().unwrap_or_default().to_string();
    Some((part("tag"), part("colour"))).filter(|(name, _)| !name.is_empty())
}

fn parse_uid(properties: &Value) -> Option<String> {
    properties["note"].as_str().filter(|uid| uid.len() == 32 && uid.bytes().all(|b| b.is_ascii_hexdigit())).map(Into::into)
}

fn title_of(note: &Note) -> String {
    format!("{}{}", if note.done.is_some() { DONE } else { "" }, note.title)
}

fn write_event(note: &Note, at: i64, kept: &Kept, zone: &str) -> Value {
    let when = |at: i64| json!({ "dateTime": write_wall(at), "timeZone": zone, "date": null });
    let reminders = if note.done.is_some() { json!([]) } else { json!([{ "method": "popup", "minutes": 0 }]) };
    json!({
        "summary": title_of(note),
        "description": note.text,
        "start": when(at),
        "end": when(at + LENGTH),
        "recurrence": note.repeat.iter().map(write_repeat).collect::<Vec<_>>(),
        "reminders": { "useDefault": false, "overrides": reminders },
        "transparency": "transparent",
        "extendedProperties": { "private": write_properties(note, kept) },
    })
}

/// `None` for one that is no note of its own: called off, or a single date of a repeating one.
fn parse_event(event: &Value) -> Option<Item> {
    if event["status"] == "cancelled" || event["recurringEventId"].is_string() {
        return None;
    }
    let stamp = event["updated"].as_str()?;
    let changed = parse_moment(stamp)?;
    let start = &event["start"];
    let at = match start["dateTime"].as_str() {
        Some(time) => parse_wall(time)?,
        None => parse_date(start["date"].as_str()?)? * 24 * 60 + MORNING,
    };
    let properties = &event["extendedProperties"]["private"];
    let (title, done) = parse_title(event["summary"].as_str().unwrap_or_default(), properties, changed);
    Some(Item {
        place: Place { kind: Kind::Event, id: event["id"].as_str()?.into(), stamp: stamp.into() },
        uid: parse_uid(properties),
        title,
        text: plain(event["description"].as_str().unwrap_or_default()),
        tag: parse_tag(properties),
        at: Some(at),
        repeat: parse_repeat(&event["recurrence"], at),
        done,
        changed,
    })
}

/// A note in Drive, without its text.
fn parse_note(file: &Value) -> Option<Item> {
    let (stamp, properties) = (file["modifiedTime"].as_str()?, &file["appProperties"]);
    let changed = parse_moment(stamp)?;
    let name = file["name"].as_str()?;
    let (title, done) = parse_title(name.strip_suffix(".txt").unwrap_or(name), properties, changed);
    Some(Item {
        place: Place { kind: Kind::Drive, id: file["id"].as_str()?.into(), stamp: stamp.into() },
        uid: parse_uid(properties),
        title,
        text: String::new(),
        tag: parse_tag(properties),
        at: None,
        repeat: None,
        done,
        changed,
    })
}

fn parse_attached(file: &Value) -> Option<Attached> {
    Some(Attached {
        id: file["id"].as_str()?.into(),
        uid: file["appProperties"]["file"].as_str()?.into(),
        name: file["name"].as_str()?.into(),
        // Google writes it as a text.
        bytes: file["size"].as_str()?.parse().ok()?,
    })
}

/// A file with what is known of it, in one body.
fn multipart(boundary: &str, about: &Value, text: &str) -> Vec<u8> {
    format!(
        "--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{about}\r\n\
         --{boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n{text}\r\n--{boundary}--"
    )
    .into_bytes()
}

// --- The rules ---------------------------------------------------------------------------

/// What to do here with what Google has.
#[derive(Debug, PartialEq, Eq)]
enum Step {
    /// Google's is later, or new.
    Take { note: Option<u32>, item: usize },
    /// It is there, but the one here is later.
    Keep { note: u32, item: usize },
    /// Deleted there, but changed here since: it is made again.
    Again { note: u32 },
    /// Deleted there.
    Delete { note: u32 },
}

fn plan(kept: &Kept, items: &[Item]) -> Vec<Step> {
    let mut steps = Vec::new();
    let mut claimed = HashSet::new();
    let lies_at = |note: &Note, item: &Item| note.place.as_ref().is_some_and(|place| place.is_same(&item.place));
    for note in &kept.notes {
        let there = items.iter().position(|item| lies_at(note, item));
        // Moved there by another computer, or sent just before this one went off.
        let there = there.or_else(|| {
            let is_free = |item: &Item| !kept.notes.iter().any(|other| lies_at(other, item));
            items.iter().position(|item| item.uid.as_ref() == Some(&note.uid) && is_free(item))
        });
        let Some(at) = there else {
            match (&note.place, note.unsent) {
                (None, _) => {}
                (Some(_), true) => steps.push(Step::Again { note: note.id }),
                (Some(_), false) => steps.push(Step::Delete { note: note.id }),
            }
            continue;
        };
        claimed.insert(at);
        let item = &items[at];
        if note.place.as_ref() == Some(&item.place) {
            continue;
        }
        steps.push(if note.unsent && note.changed >= item.changed {
            Step::Keep { note: note.id, item: at }
        } else {
            Step::Take { note: Some(note.id), item: at }
        });
    }
    for (at, item) in items.iter().enumerate().filter(|(at, _)| !claimed.contains(at)) {
        let is_going = kept.gone.iter().any(|gone| gone.place.is_same(&item.place) || Some(&gone.uid) == item.uid.as_ref());
        // On its way from the calendar to Drive, or back: the other one is the note.
        let is_leftover = kept.notes.iter().any(|note| {
            Some(&note.uid) == item.uid.as_ref() && note.place.as_ref().is_some_and(|place| place.kind != item.place.kind)
        });
        if !is_going && !is_leftover {
            steps.push(Step::Take { note: None, item: at });
        }
    }
    steps
}

/// The calendar or the folder is gone: its notes are made again in a new one.
fn start_again(all: &mut All, kind: Kind) {
    let Some(home) = &mut all.kept.home else { return };
    match kind {
        Kind::Event => home.calendar = None,
        Kind::Drive => home.folder = None,
    }
    all.kept.gone.retain(|gone| gone.place.kind != kind);
    for note in &mut all.kept.notes {
        if note.place.as_ref().is_some_and(|place| place.kind == kind) {
            (note.place, note.unsent) = (None, true);
        }
        if kind == Kind::Drive {
            note.files.iter_mut().for_each(|file| file.drive = None);
        }
    }
}

/// Sends each of them. One that finds no room in Drive does not hold up the others, and is told at the end.
fn send_each<T>(all: impl Iterator<Item = T>, send: impl Fn(T) -> Result<(), Fail>) -> Result<(), Fail> {
    let mut result = Ok(());
    for one in all {
        match send(one) {
            Err(Fail::Full) => result = Err(Fail::Full),
            sent => sent?,
        }
    }
    result
}

// --- A round -----------------------------------------------------------------------------

struct Round<'a> {
    app: &'a AppHandle,
    keeper: &'a Keeper,
    account: String,
    /// The calendar's name in the user's language.
    name: String,
}

impl Round<'_> {
    fn call(&self, method: &str, address: &str, body: Option<&Value>) -> Result<Value, Fail> {
        self.app.state::<google::Keeper>().call(self.app, &self.account, method, address, body)
    }

    fn send(&self, message: Message) -> Result<win32::Answer, Fail> {
        self.app.state::<google::Keeper>().send(self.app, &self.account, message)
    }

    /// Everything in a list. What is missing in it counts as deleted, so half a list is a failure.
    fn list(&self, address: &str, name: &str) -> Result<Vec<Value>, Fail> {
        const MOST_PAGES: usize = 40;
        let (mut all, mut page) = (Vec::new(), String::new());
        for _ in 0..MOST_PAGES {
            let mut answer = self.call("GET", &format!("{address}{page}"), None)?;
            match answer[name].take() {
                Value::Array(items) => all.extend(items),
                _ => return Err(Fail::Service),
            }
            match answer["nextPageToken"].as_str() {
                Some(next) => page = format!("&pageToken={}", web::escape(next)),
                None => return Ok(all),
            }
        }
        Err(Fail::Service)
    }

    fn home(&self) -> Option<Home> {
        self.keeper.all().kept.home.clone().filter(|home| home.account == self.account)
    }

    fn set_home(&self, set: impl FnOnce(&mut Home)) {
        self.keeper.change(self.app, |all| {
            if let Some(home) = all.kept.home.as_mut().filter(|home| home.account == self.account) {
                set(home);
            }
        });
    }

    fn calendar(&self) -> Result<String, Fail> {
        if let Some(known) = self.home().and_then(|home| home.calendar) {
            return Ok(known);
        }
        let all = self.list(&format!("{CALENDARS}/users/me/calendarList?maxResults=250"), "items")?;
        let is_ours = |one: &&Value| one["accessRole"] == "owner" && one["description"].as_str().is_some_and(is_our_calendar);
        let found = all.iter().find(is_ours).and_then(|one| one["id"].as_str()).map(String::from);
        let id = match found {
            Some(id) => id,
            None => {
                let zone = win32::time_zone().unwrap_or_else(|| "UTC".into());
                let new = json!({ "summary": self.name, "description": MARK, "timeZone": zone });
                self.call("POST", &format!("{CALENDARS}/calendars"), Some(&new))?["id"].as_str().ok_or(Fail::Service)?.into()
            }
        };
        self.set_home(|home| home.calendar = Some(id.clone()));
        self.keeper.tell_calendar(self.app);
        Ok(id)
    }

    fn folder(&self) -> Result<String, Fail> {
        if let Some(known) = self.home().and_then(|home| home.folder) {
            match self.call("GET", &format!("{DRIVE}/{}?fields=trashed,name", web::escape(&known)), None) {
                Ok(about) if about["trashed"] != true => {
                    if about["name"] == old_name::NAME {
                        self.rename_folder(&known);
                    }
                    return Ok(known);
                }
                // In the bin, everything in it counts as deleted; the notes are not.
                Ok(_) | Err(Fail::NotFound) => self.keeper.change(self.app, |all| start_again(all, Kind::Drive)),
                Err(fail) => return Err(fail),
            }
        }
        let wanted = format!("mimeType='{FOLDER_TYPE}' and trashed=false and appProperties has {{ key='island' and value='notes' }}");
        let found = self.list(&format!("{DRIVE}?{}", web::form(&[("q", &wanted), ("fields", "nextPageToken,files(id)")])), "files")?;
        let id: String = match found.first().and_then(|one| one["id"].as_str()) {
            // One of the old name gets the new one the next time.
            Some(id) => id.into(),
            None => {
                let new = json!({ "name": FOLDER_NAME, "mimeType": FOLDER_TYPE, "appProperties": { "island": "notes" } });
                self.call("POST", &format!("{DRIVE}?fields=id"), Some(&new))?["id"].as_str().ok_or(Fail::Service)?.into()
            }
        };
        self.set_home(|home| home.folder = Some(id.clone()));
        Ok(id)
    }

    /// Only one that still has the name the island gave it: the user may have chosen another. Without it all goes on as before.
    fn rename_folder(&self, id: &str) {
        if self.call("PATCH", &format!("{DRIVE}/{}?fields=id", web::escape(id)), Some(&json!({ "name": FOLDER_NAME }))).is_err() {
            eprintln!("the folder in Drive keeps its old name");
        }
    }

    fn events_address(calendar: &str, event: &str) -> String {
        let event = if event.is_empty() { String::new() } else { format!("/{}", web::escape(event)) };
        format!("{CALENDARS}/calendars/{}/events{event}", web::escape(calendar))
    }

    fn events(&self) -> Result<Vec<Value>, Fail> {
        let calendar = self.calendar()?;
        let zone = win32::time_zone().unwrap_or_else(|| "UTC".into());
        let asked = web::form(&[
            ("maxResults", "2500"),
            ("timeZone", &zone),
            ("fields", "nextPageToken,items(id,status,updated,summary,description,start,recurrence,recurringEventId,extendedProperties/private)"),
        ]);
        self.list(&format!("{}?{asked}", Self::events_address(&calendar, "")), "items")
    }

    /// Takes in what changed at Google.
    fn pull(&self) -> Result<(), Fail> {
        let events = match self.events() {
            Err(Fail::NotFound) => {
                // The calendar was deleted; the notes are not.
                self.keeper.change(self.app, |all| start_again(all, Kind::Event));
                self.events()?
            }
            found => found?,
        };
        let folder = self.folder()?;
        let wanted = format!("'{folder}' in parents and trashed=false");
        let fields = "nextPageToken,files(id,name,size,modifiedTime,appProperties)";
        let files = self.list(&format!("{DRIVE}?{}", web::form(&[("q", &wanted), ("pageSize", "1000"), ("fields", fields)])), "files")?;
        let is_note = |file: &&Value| file["appProperties"]["note"].is_string();
        let mut items: Vec<Item> = events.iter().filter_map(parse_event).chain(files.iter().filter(is_note).filter_map(parse_note)).collect();

        let before = self.keeper.all().kept.clone();
        let steps = plan(&before, &items);
        for step in &steps {
            if let Step::Take { item, .. } = step
                && items[*item].place.kind == Kind::Drive
            {
                let text = self.download(&items[*item].place.id, false)?;
                items[*item].text = String::from_utf8_lossy(&text).replace("\r\n", "\n");
            }
        }
        if !steps.is_empty() {
            trace::mark("notes", format_args!("{steps:?} of {} there", items.len()));
            let now = win32::local_minutes();
            self.keeper.change(self.app, |all| steps.iter().for_each(|step| apply(all, step, &items, &before, now)));
        }
        self.pull_files(&files.iter().filter_map(parse_attached).collect::<Vec<_>>())
    }

    fn pull_files(&self, there: &[Attached]) -> Result<(), Fail> {
        let is_there = |id: &str| there.iter().any(|file| file.id == id);
        let kept = self.keeper.all().kept.clone();
        let is_gone = |note: &Note| note.files.iter().any(|file| file.drive.as_deref().is_some_and(|id| !is_there(id)));
        if kept.notes.iter().any(is_gone) {
            self.keeper.change(self.app, |all| {
                all.kept.notes.iter_mut().for_each(|note| note.files.retain(|file| file.drive.as_deref().is_none_or(is_there)));
            });
        }
        let known = |id: &str| {
            let here = kept.notes.iter().flat_map(|note| &note.files).any(|file| file.drive.as_deref() == Some(id));
            here || kept.gone.iter().any(|gone| gone.place.id == id)
        };
        for file in there.iter().filter(|file| !known(&file.id) && file.bytes <= notes::LARGEST) {
            let Some(note) = kept.notes.iter().find(|note| note.uid == file.uid).map(|note| note.id) else { continue };
            let bytes = self.download(&file.id, true)?;
            let name = notes::file_name(&file.name);
            let Some(new) = self.keeper.keep_file(name, bytes.len() as u64, Some(file.id.clone()), |to| fs::write(to, &bytes)) else { continue };
            let path = self.keeper.path_of(&new);
            let is_added = self.keeper.change(self.app, |all| all.find(note).map(|note| note.files.push(new)).is_some());
            if let (false, Some(folder)) = (is_added, path.parent()) {
                let _ = fs::remove_dir_all(folder);
            }
        }
        Ok(())
    }

    fn download(&self, id: &str, large: bool) -> Result<Vec<u8>, Fail> {
        let address = format!("{DRIVE}/{}?alt=media", web::escape(id));
        Ok(self.send(Message { method: "GET", address: &address, kind: "", body: &[], large })?.body)
    }

    /// Takes something away at Google. In Drive it goes to the bin.
    fn remove(&self, place: &Place, calendar: Option<&str>) -> Result<(), Fail> {
        let done = match (place.kind, calendar) {
            (Kind::Event, Some(calendar)) => self.call("DELETE", &Self::events_address(calendar, &place.id), None),
            (Kind::Event, None) => return Ok(()),
            (Kind::Drive, _) => self.call("PATCH", &format!("{DRIVE}/{}?fields=id", web::escape(&place.id)), Some(&json!({ "trashed": true }))),
        };
        match done {
            Ok(_) | Err(Fail::NotFound) => Ok(()),
            Err(fail) => Err(fail),
        }
    }

    fn send_event(&self, note: &Note, at: i64, kept: &Kept, known: Option<&Place>) -> Result<Place, Fail> {
        let (calendar, zone) = (self.calendar()?, win32::time_zone().unwrap_or_else(|| "UTC".into()));
        let event = write_event(note, at, kept, &zone);
        let (method, id) = known.map_or(("POST", ""), |place| ("PATCH", &place.id));
        trace::mark("notes", format_args!("{method} event of note {}", note.id));
        let answer = self.call(method, &format!("{}?fields=id,updated", Self::events_address(&calendar, id)), Some(&event))?;
        let part = |name: &str| answer[name].as_str().map(String::from).ok_or(Fail::Service);
        Ok(Place { kind: Kind::Event, id: part("id")?, stamp: part("updated")? })
    }

    fn send_text(&self, note: &Note, kept: &Kept, known: Option<&Place>) -> Result<Place, Fail> {
        let mut about =
            json!({ "name": format!("{}.txt", title_of(note)), "mimeType": "text/plain", "appProperties": write_properties(note, kept) });
        let (method, id) = match known {
            Some(place) => ("PATCH", format!("/{}", web::escape(&place.id))),
            None => {
                about["parents"] = json!([self.home().and_then(|home| home.folder).ok_or(Fail::Service)?]);
                ("POST", String::new())
            }
        };
        let boundary = notes::new_uid();
        let answer = self.send(Message {
            method,
            address: &format!("{UPLOAD}{id}?uploadType=multipart&fields=id,modifiedTime"),
            kind: &format!("multipart/related; boundary={boundary}"),
            body: &multipart(&boundary, &about, &note.text),
            large: false,
        })?;
        let answer: Value = serde_json::from_slice(&answer.body).map_err(|_| Fail::Service)?;
        let part = |name: &str| answer[name].as_str().map(String::from).ok_or(Fail::Service);
        Ok(Place { kind: Kind::Drive, id: part("id")?, stamp: part("modifiedTime")? })
    }

    fn send_note(&self, note: &Note, kept: &Kept) -> Result<(), Fail> {
        let kind = if note.at.is_some() { Kind::Event } else { Kind::Drive };
        let known = note.place.as_ref().filter(|place| place.kind == kind);
        let send = |known: Option<&Place>| match note.at {
            Some(at) => self.send_event(note, at, kept, known),
            None => self.send_text(note, kept, known),
        };
        let place = match send(known) {
            Err(Fail::NotFound) if known.is_some() => send(None)?,
            sent => sent?,
        };
        let new = place.clone();
        let is_here = self.keeper.change(self.app, |all| {
            let Some(here) = all.find(note.id) else { return false };
            // It may have changed again while it was sent.
            (here.place, here.unsent) = (Some(place), here.changed != note.changed);
            true
        });
        if !is_here {
            // Deleted meanwhile.
            return self.remove(&new, self.home().and_then(|home| home.calendar).as_deref());
        }
        // It moved from the calendar to Drive, or back.
        match note.place.as_ref().filter(|old| old.kind != kind) {
            Some(old) => self.remove(old, self.home().and_then(|home| home.calendar).as_deref()),
            None => Ok(()),
        }
    }

    fn send_file(&self, note: &Note, file: &notes::File) -> Result<(), Fail> {
        // One that cannot be read must not hold up the others.
        let Ok(bytes) = fs::read(self.keeper.path_of(file)) else { return Ok(()) };
        let folder = self.home().and_then(|home| home.folder).ok_or(Fail::Service)?;
        let about = json!({ "name": file.name, "parents": [folder], "appProperties": { "file": note.uid } }).to_string();
        let address = format!("{UPLOAD}?uploadType=resumable&fields=id");
        let asked = self.send(Message { method: "POST", address: &address, kind: "application/json", body: about.as_bytes(), large: false })?;
        // The permission goes with the file, so only to Google.
        let to = asked.location.filter(|to| to.starts_with("https://www.googleapis.com/")).ok_or(Fail::Service)?;
        let sent = self.send(Message { method: "PUT", address: &to, kind: "application/octet-stream", body: &bytes, large: true })?;
        let sent: Value = serde_json::from_slice(&sent.body).map_err(|_| Fail::Service)?;
        let id = sent["id"].as_str().ok_or(Fail::Service)?.to_string();
        let is_here = self.keeper.change(self.app, |all| {
            let here = all.find(note.id).and_then(|note| note.files.iter_mut().find(|one| one.id == file.id));
            here.map(|here| here.drive = Some(id.clone())).is_some()
        });
        if is_here { Ok(()) } else { self.remove(&Place::drive(id), None) }
    }

    /// Sends what changed here.
    fn push(&self) -> Result<(), Fail> {
        let (kept, going) = {
            let all = self.keeper.all();
            (all.kept.clone(), all.kept.gone.iter().filter(|gone| all.may_go(gone)).cloned().collect::<Vec<_>>())
        };
        let calendar = self.home().and_then(|home| home.calendar);
        for gone in going {
            self.remove(&gone.place, calendar.as_deref())?;
            self.keeper.change(self.app, |all| all.kept.gone.retain(|one| *one != gone));
        }
        let sent = send_each(kept.notes.iter().filter(|note| note.unsent), |note| self.send_note(note, &kept));
        if !matches!(sent, Ok(()) | Err(Fail::Full)) {
            return sent;
        }
        // The files come last, and end at the first without room: a large one may be refused only once all of it was sent.
        for note in &kept.notes {
            for file in note.files.iter().filter(|file| file.drive.is_none()) {
                self.send_file(note, file)?;
            }
        }
        sent
    }
}

/// `before`: the notes the step was planned with. One that changed meanwhile waits for the next round.
fn apply(all: &mut All, step: &Step, items: &[Item], before: &Kept, now: i64) {
    let is_unchanged = |all: &mut All, id: u32| {
        let was = before.notes.iter().find(|note| note.id == id).map(|note| note.changed);
        all.find(id).is_some_and(|note| Some(note.changed) == was)
    };
    match step {
        Step::Take { note: Some(id), item } => {
            if is_unchanged(all, *id) {
                all.take_in(Some(*id), items[*item].clone(), String::new(), now);
            }
        }
        Step::Take { note: None, item } => {
            let mut item = items[*item].clone();
            // A copy the user made there has the number of the first one.
            let uid = item.uid.take().filter(|uid| !all.kept.notes.iter().any(|note| note.uid == *uid));
            let is_numbered = uid.is_some();
            let id = all.take_in(None, item, uid.unwrap_or_else(notes::new_uid), now);
            if let Some(note) = all.find(id) {
                // It gets its number there too.
                note.unsent = !is_numbered;
            }
        }
        Step::Keep { note, item } => {
            if let Some(note) = all.find(*note) {
                note.place = Some(items[*item].place.clone());
            }
        }
        Step::Again { note } => {
            if let Some(note) = all.find(*note) {
                note.place = None;
            }
        }
        Step::Delete { note } => {
            if is_unchanged(all, *note) {
                all.lost(*note);
            }
        }
    }
}

fn problem_of(fail: Fail) -> Problem {
    match fail {
        Fail::Ended => Problem::Ended,
        Fail::Forbidden => Problem::Permission,
        Fail::TurnedOff => Problem::TurnedOff,
        Fail::Full => Problem::Full,
        Fail::NotFound | Fail::Service => Problem::Service,
    }
}

/// Takes the copies away from where the notes lived before.
fn clear_former(round: &Round, former: &Home) -> Result<(), Fail> {
    if let Some(calendar) = &former.calendar {
        match round.call("DELETE", &format!("{CALENDARS}/calendars/{}", web::escape(calendar)), None) {
            Ok(_) | Err(Fail::NotFound) => {}
            Err(fail) => return Err(fail),
        }
    }
    former.folder.as_ref().map_or(Ok(()), |folder| round.remove(&Place::drive(folder.clone()), None))
}

fn round(app: &AppHandle, keeper: &Keeper, name: &dyn Fn() -> String) -> Result<(), Problem> {
    let on = |account: &str| Round { app, keeper, account: account.into(), name: name() };
    let finish_former = || {
        let Some(former) = keeper.all().kept.former.clone() else { return Ok(()) };
        clear_former(&on(&former.account), &former).map_err(problem_of)?;
        keeper.change(app, |all| all.kept.former = None);
        Ok(())
    };
    let ready = |account: &str| {
        let accounts = app.state::<google::Keeper>().accounts();
        match accounts.iter().find(|one| one.id == account) {
            Some(one) if one.ended => Err(Problem::Ended),
            Some(one) if one.serves(Service::Notes) => Ok(()),
            _ => Err(Problem::Permission),
        }
    };
    let (home, moving) = {
        let all = keeper.all();
        (all.kept.home.clone(), all.kept.moving.clone())
    };
    if let (Some(home), Some(target)) = (&home, moving) {
        finish_former()?;
        // The last changes from there. Without internet the move waits; without permission there is nothing to wait for.
        let last = ready(&home.account).and_then(|()| on(&home.account).pull().map_err(problem_of));
        if last == Err(Problem::Service) {
            return last;
        }
        keeper.change(app, |all| {
            if all.kept.moving.as_ref() != Some(&target) {
                return;
            }
            let former = all.kept.home.clone().filter(|_| last.is_ok());
            match target {
                Some(account) => all.move_in(account),
                None => all.leave_home(),
            }
            (all.kept.moving, all.kept.former) = (None, former);
        });
        keeper.tell_calendar(app);
    }
    let home = keeper.all().kept.home.clone();
    if let Some(home) = &home {
        ready(&home.account)?;
        let round = on(&home.account);
        round.pull().and_then(|()| round.push()).map_err(problem_of)?;
        round.set_home(|home| home.synced = Some(notes::clock()));
        // The calendar is new to the Calendar tab, and Google does not say that it is shown.
        if let (None, true, Some(calendar)) = (home.synced, home.in_calendar, round.home().and_then(|home| home.calendar)) {
            app.state::<calendar::Keeper>().bring_in(app, calendar);
        }
    }
    // Only now is everything in the new place.
    finish_former()
}

/// Syncs when asked, and every few minutes, until the app ends. `name` gives the calendar its name.
pub fn follow(app: AppHandle, wakes: Receiver<()>, name: impl Fn() -> String) {
    let keeper = app.state::<Keeper>();
    let mut rest = Duration::ZERO;
    loop {
        match wakes.recv_timeout(rest) {
            Err(RecvTimeoutError::Disconnected) => return,
            Err(RecvTimeoutError::Timeout) => {}
            // While changes keep coming, a little longer.
            Ok(()) => while wakes.recv_timeout(SETTLE).is_ok() {},
        }
        let result = round(&app, &keeper, &name);
        // Room in Drive does not come by itself, and each try may send a large file again.
        rest = if matches!(result, Ok(()) | Err(Problem::Full)) { EVERY } else { AFTER_FAILURE };
        if let Err(problem) = result {
            trace::mark("notes", format_args!("{problem:?}"));
        }
        if keeper.all().problem != result.err() {
            keeper.change(&app, |all| all.problem = result.err());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::calendar::days_to;
    use crate::notes::{Gone, Tag};

    #[test]
    fn a_calendar_of_the_old_name_is_found_too() {
        assert!(is_our_calendar("Knoll: notes") && is_our_calendar("Dinamic Island: notes"));
        assert!(!is_our_calendar("") && !is_our_calendar("My notes"));
    }

    fn at(year: i64, month: i64, day: i64, hour: i64, minute: i64) -> i64 {
        (days_to(year, month, day) * 24 + hour) * 60 + minute
    }

    fn uid(n: u32) -> String {
        format!("{n:032x}")
    }

    fn place(kind: Kind, id: &str, stamp: &str) -> Place {
        Place { kind, id: id.into(), stamp: stamp.into() }
    }

    fn note(id: u32, place: Option<Place>) -> Note {
        Note { id, uid: uid(id), title: "Oil".into(), changed: 5000, place, ..Note::default() }
    }

    fn item(number: Option<u32>, place: Place, changed: u64) -> Item {
        let (title, text) = ("Oil change".into(), String::new());
        Item { place, uid: number.map(uid), title, text, tag: None, at: None, repeat: None, done: None, changed }
    }

    fn kept(notes: Vec<Note>) -> Kept {
        let mut kept = Kept::default();
        (kept.next_id, kept.notes, kept.home) = (100, notes, Some(Home::default()));
        kept
    }

    #[test]
    fn repeats_there_and_back() {
        let first = at(2026, 12, 31, 9, 0);
        let all = [
            Repeat::Day,
            Repeat::Weekdays,
            Repeat::Week { days: vec![1, 4] },
            Repeat::Month { day: 31 },
            Repeat::Month { day: 5 },
            Repeat::Year { month: 12, day: 31 },
        ];
        for repeat in all {
            assert_eq!(parse_repeat(&json!([write_repeat(&repeat)]), first), Some(repeat));
        }
        assert_eq!(write_repeat(&Repeat::Month { day: 30 }), "RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1");
        // As a phone writes them.
        assert_eq!(parse_repeat(&json!(["RRULE:FREQ=WEEKLY"]), first), Some(Repeat::Week { days: vec![3] }));
        assert_eq!(parse_repeat(&json!(["EXDATE:20270101", "RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=FR,TU"]), first), Some(Repeat::Week { days: vec![1, 4] }));
        assert_eq!(parse_repeat(&json!(["RRULE:FREQ=MONTHLY"]), first), Some(Repeat::Month { day: 31 }));
        for unknown in ["FREQ=DAILY;INTERVAL=2", "FREQ=DAILY;COUNT=3", "FREQ=MONTHLY;BYDAY=2TU", "FREQ=HOURLY"] {
            assert_eq!(parse_repeat(&json!([format!("RRULE:{unknown}")]), first), None);
        }
        assert_eq!(parse_repeat(&Value::Null, first), None);
    }

    #[test]
    fn an_event_there_and_back() {
        let mut kept = kept(vec![]);
        kept.tags = vec![Tag { id: 7, name: "Araba".into(), colour: "blue".into() }];
        let note = Note { text: "5W-30 & 4 l".into(), tag: Some(7), done: Some(9000), at: Some(at(2026, 12, 25, 9, 5)), ..note(1, None) };
        let mut event = write_event(&note, note.at.unwrap(), &kept, "Europe/Istanbul");
        assert_eq!(event["start"]["dateTime"], "2026-12-25T09:05:00");
        assert_eq!(event["reminders"]["overrides"], json!([]));
        (event["id"], event["updated"]) = (json!("a"), json!("2026-12-24T17:20:00.123Z"));
        event["start"]["dateTime"] = json!("2026-12-25T09:05:00+03:00");
        let read = parse_event(&event).unwrap();
        assert_eq!((&*read.title, &read.text, read.at, read.done), ("Oil", &note.text, note.at, Some(9000)));
        assert_eq!((read.uid, read.tag), (Some(uid(1)), Some(("Araba".into(), "blue".into()))));
    }

    #[test]
    fn an_event_the_user_added_there() {
        let event = json!({ "id": "a", "updated": "2026-12-24T17:20:00Z", "summary": "Dentist", "start": { "date": "2026-12-28" },
            "description": "Bring<br>the <b>card</b> &amp; money" });
        let read = parse_event(&event).unwrap();
        assert_eq!((read.uid, read.at, read.done), (None, Some(at(2026, 12, 28, 9, 0)), None));
        assert_eq!(read.text, "Bring\nthe card & money");
        // Ticked there, by hand.
        let mut ticked = event.clone();
        ticked["summary"] = json!("✓Dentist");
        assert_eq!(parse_event(&ticked).map(|read| (read.title, read.done.is_some())), Some(("Dentist".into(), true)));
        let mut one_of_many = event;
        one_of_many["recurringEventId"] = json!("b");
        assert_eq!(parse_event(&one_of_many), None);
        assert_eq!(plain("a < b and 2 > 1"), "a < b and 2 > 1");
    }

    #[test]
    fn the_later_change_stays() {
        let old = place(Kind::Event, "a", "1");
        let new = place(Kind::Event, "a", "2");
        let same = kept(vec![note(1, Some(old.clone()))]);
        assert_eq!(plan(&same, &[item(Some(1), old.clone(), 9000)]), []);
        assert_eq!(plan(&same, &[item(Some(1), new.clone(), 9000)]), [Step::Take { note: Some(1), item: 0 }]);
        let changed = kept(vec![Note { unsent: true, ..note(1, Some(old)) }]);
        assert_eq!(plan(&changed, &[item(Some(1), new.clone(), 4000)]), [Step::Keep { note: 1, item: 0 }]);
        assert_eq!(plan(&changed, &[item(Some(1), new, 9000)]), [Step::Take { note: Some(1), item: 0 }]);
    }

    #[test]
    fn what_is_missing_there_was_deleted_there() {
        let there = Some(place(Kind::Event, "a", "1"));
        assert_eq!(plan(&kept(vec![note(1, there.clone())]), &[]), [Step::Delete { note: 1 }]);
        assert_eq!(plan(&kept(vec![Note { unsent: true, ..note(1, there) }]), &[]), [Step::Again { note: 1 }]);
        // Never sent.
        assert_eq!(plan(&kept(vec![Note { unsent: true, ..note(1, None) }]), &[]), []);
    }

    #[test]
    fn a_note_that_moved_there_is_still_the_same_note() {
        let here = kept(vec![note(1, Some(place(Kind::Drive, "a", "1")))]);
        let moved = item(Some(1), place(Kind::Event, "b", "2"), 9000);
        assert_eq!(plan(&here, std::slice::from_ref(&moved)), [Step::Take { note: Some(1), item: 0 }]);
        // The other computer has not taken the old one away yet: no second note.
        assert_eq!(plan(&here, &[item(Some(1), place(Kind::Drive, "a", "1"), 5000), moved]), []);
    }

    #[test]
    fn new_ones_come_and_deleted_ones_do_not_come_back() {
        let mut here = kept(vec![note(1, Some(place(Kind::Event, "a", "1")))]);
        let first = item(Some(1), place(Kind::Event, "a", "1"), 5000);
        let new = item(None, place(Kind::Event, "b", "1"), 5000);
        let copy = item(Some(1), place(Kind::Event, "c", "1"), 5000);
        let items = [first, new.clone(), copy];
        assert_eq!(plan(&here, &items), [Step::Take { note: None, item: 1 }, Step::Take { note: None, item: 2 }]);
        here.gone = vec![Gone { uid: uid(2), place: new.place }];
        assert_eq!(plan(&here, &items), [Step::Take { note: None, item: 2 }]);

        let before = here.clone();
        let mut all = All::default();
        all.kept = here;
        apply(&mut all, &Step::Take { note: None, item: 2 }, &items, &before, 0);
        let added = all.kept.notes.last().unwrap();
        // A copy made there gets a number of its own, and Google learns it.
        assert!(added.uid != uid(1) && added.unsent);
    }

    #[test]
    fn a_full_drive_does_not_hold_up_the_other_notes() {
        let tried = std::cell::RefCell::new(Vec::new());
        let send = |fail: Fail| {
            tried.borrow_mut().clear();
            send_each(1..=3, |note| {
                tried.borrow_mut().push(note);
                if note == 1 { Err(fail) } else { Ok(()) }
            })
        };
        assert_eq!((send(Fail::Full), tried.borrow().len()), (Err(Fail::Full), 3));
        assert_eq!((send(Fail::Service), tried.borrow().len()), (Err(Fail::Service), 1));
        assert_eq!(problem_of(Fail::Full), Problem::Full);
    }

    #[test]
    fn a_calendar_that_was_deleted_does_not_delete_the_notes() {
        let timed = note(1, Some(place(Kind::Event, "a", "1")));
        let plain = note(2, Some(place(Kind::Drive, "b", "1")));
        let mut all = All::default();
        all.kept = kept(vec![timed, plain.clone()]);
        start_again(&mut all, Kind::Event);
        assert_eq!((all.kept.notes[0].place.as_ref(), all.kept.notes[0].unsent), (None, true));
        assert_eq!(all.kept.notes[1], plain);
    }
}
