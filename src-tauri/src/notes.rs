//! The notes and their tags, their files and their reminders. Kept here and not by the tab, because a note's time comes
//! while the island is closed.
//!
//! Everything is on this computer first: the list sealed for this user of Windows (`seal` in `win32.rs`), the files as
//! they are, because other apps open them. `notes_sync.rs` keeps the same notes in a Google account, if the user chose
//! one. See docs/tabs/notes.md.
//!
//! Times are what the clock on the wall shows, in minutes since the start of 1970 (`win32::local_minutes`): a note for
//! 09.00 stays at 09.00 when the clocks change.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::calendar::{self, date_of, days_to};
use crate::files::List;
use crate::google::{self, Service};
use crate::notes_sync::{Item, Place};
use crate::shelf::Load;
use crate::{trace, win32};

const DAY_MINUTES: i64 = 24 * 60;
const SNOOZE: i64 = 10;
/// A done note stays so long.
const DONE_STAYS: u64 = 7 * 24 * 60 * 60 * 1000;
/// A deleted note can be brought back for so long, as in the calendar.
const UNDO: Duration = Duration::from_secs(5);
const LOOK_EVERY: Duration = Duration::from_secs(1);
/// In bytes.
pub const LARGEST: u64 = 100 * 1024 * 1024;
const LONGEST_TITLE: usize = 200;
const LONGEST_TEXT: usize = 8000;
const LONGEST_TAG: usize = 30;
/// The width of a picture shown in a note, on a screen of twice the usual sharpness.
const PICTURE_WIDTH: u32 = 480;
/// Files that Windows runs, or that lead to one. They are shown in their folder and never opened; `win32::is_dangerous`
/// knows more of them.
const RUNS: [&str; 24] = [
    "appref-ms", "bat", "cmd", "com", "cpl", "exe", "hta", "jar", "js", "jse", "lnk", "msi", "msix", "ps1", "psm1", "py", "pyw", "reg",
    "scr", "sh", "url", "vbe", "vbs", "wsf",
];

/// The same names as in src/notes/state.ts.
pub const COLOURS: [&str; 7] = ["yellow", "orange", "green", "blue", "purple", "pink", "grey"];

/// When a note comes again. Days of the week count from Monday, 0.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "every", rename_all = "kebab-case")]
pub enum Repeat {
    Day,
    Weekdays,
    Week { days: Vec<u8> },
    /// In a month without that day, its last one.
    Month { day: u8 },
    Year { month: u8, day: u8 },
}

pub fn weekday(day: i64) -> u8 {
    // The first day of 1970 was a Thursday.
    (day + 3).rem_euclid(7) as u8
}

fn days_in(year: i64, month: i64) -> i64 {
    let (next_year, next) = if month == 12 { (year + 1, 1) } else { (year, month + 1) };
    days_to(next_year, next, 1) - days_to(year, month, 1)
}

impl Repeat {
    fn is_right(&self) -> bool {
        match self {
            Self::Day | Self::Weekdays => true,
            Self::Week { days } => !days.is_empty() && days.iter().all(|day| *day < 7),
            Self::Month { day } => (1..=31).contains(day),
            Self::Year { month, day } => (1..=12).contains(month) && (1..=31).contains(day),
        }
    }

    /// Whether it comes on this day, counted from the start of 1970.
    fn is_on(&self, day: i64) -> bool {
        let (year, month, of_month) = date_of(day);
        let falls = |wanted: u8| of_month == i64::from(wanted).min(days_in(year, month));
        match self {
            Self::Day => true,
            Self::Weekdays => weekday(day) < 5,
            Self::Week { days } => days.contains(&weekday(day)),
            Self::Month { day } => falls(*day),
            Self::Year { month: wanted, day } => month == i64::from(*wanted) && falls(*day),
        }
    }

    /// The first time after `after`, at the hour of `at` and not before it.
    pub fn next(&self, at: i64, after: i64) -> Option<i64> {
        let hour = at.rem_euclid(DAY_MINUTES);
        let first = at.max(after).div_euclid(DAY_MINUTES);
        (first..first + 367).map(|day| (day, day * DAY_MINUTES + hour)).find(|(day, time)| *time > after && *time >= at && self.is_on(*day)).map(|(_, time)| time)
    }

    /// The last time until `now`; `at` is the first.
    fn last(&self, at: i64, now: i64) -> i64 {
        let hour = at.rem_euclid(DAY_MINUTES);
        let today = now.div_euclid(DAY_MINUTES);
        let days = (today - 366..=today).rev().map(|day| (day, day * DAY_MINUTES + hour));
        days.take_while(|(_, time)| *time > at).find(|(day, time)| *time <= now && self.is_on(*day)).map_or(at, |(_, time)| time)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct File {
    pub id: u32,
    pub name: String,
    pub bytes: u64,
    /// Its name in Drive.
    #[serde(default)]
    pub drive: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Tag {
    pub id: u32,
    pub name: String,
    pub colour: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Note {
    pub id: u32,
    /// The same on every computer.
    pub uid: String,
    pub title: String,
    pub text: String,
    pub tag: Option<u32>,
    pub at: Option<i64>,
    pub repeat: Option<Repeat>,
    /// When it was ticked, in milliseconds since the Unix epoch.
    pub done: Option<u64>,
    pub made: u64,
    pub changed: u64,
    pub files: Vec<File>,
    /// Reminded of until this time.
    pub reminded: Option<i64>,
    pub snoozed: Option<i64>,
    /// Reminded of, and not answered yet.
    pub asks: bool,
    /// Where it lies at Google.
    pub place: Option<Place>,
    /// Google does not have the latest of it yet.
    pub unsent: bool,
}

impl Note {
    /// The time it has to remind of now.
    fn due(&self, now: i64) -> Option<i64> {
        if self.done.is_some() {
            return None;
        }
        if let Some(snoozed) = self.snoozed {
            return (snoozed <= now).then_some(snoozed);
        }
        let at = self.at.filter(|at| *at <= now)?;
        let last = self.repeat.as_ref().map_or(at, |repeat| repeat.last(at, now));
        self.reminded.is_none_or(|reminded| last > reminded).then_some(last)
    }

    /// Done for so long that it goes.
    fn is_old(&self, clock: u64) -> bool {
        self.done.is_some_and(|done| done + DONE_STAYS <= clock)
    }

    fn answer(&mut self) {
        (self.asks, self.snoozed) = (false, None);
    }

    /// Gives it a time. One that is over already does not remind.
    pub fn set_time(&mut self, at: Option<i64>, repeat: Option<Repeat>, now: i64) {
        let repeat = repeat.filter(|repeat| at.is_some() && repeat.is_right());
        // The first time is one of the repeat's own.
        let at = at.map(|at| repeat.as_ref().and_then(|repeat| repeat.next(at, at - 1)).unwrap_or(at));
        if (at, &repeat) != (self.at, &self.repeat) {
            (self.at, self.repeat) = (at, repeat);
            self.reminded = at.filter(|at| *at < now).map(|_| now);
            self.answer();
        }
    }

    fn tick(&mut self, done: bool, now: i64, clock: u64) {
        self.answer();
        match (&self.repeat, self.at) {
            (Some(repeat), Some(at)) if done => {
                self.at = repeat.next(at, at.max(now)).or(self.at);
                self.reminded = None;
            }
            _ => {
                self.done = done.then_some(clock);
                self.reminded = self.at.filter(|at| *at <= now).map(|_| now);
            }
        }
    }
}

/// Where the notes live besides this computer.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Home {
    pub account: String,
    pub calendar: Option<String>,
    pub folder: Option<String>,
    pub synced: Option<u64>,
    /// Its calendar shows in the Calendar tab too.
    pub in_calendar: bool,
}

/// Something at Google that has to go.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Gone {
    /// The note it belonged to.
    pub uid: String,
    pub place: Place,
}

/// What is kept in the file.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Kept {
    pub notes: Vec<Note>,
    pub tags: Vec<Tag>,
    pub next_id: u32,
    /// The view open last.
    folders: bool,
    pub home: Option<Home>,
    /// The notes move to this account, or with `None` to this computer alone.
    pub moving: Option<Option<String>>,
    /// The former home, until its copies are gone.
    pub former: Option<Home>,
    pub gone: Vec<Gone>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Problem {
    /// The permission has run out.
    Ended,
    /// The account did not allow what the notes need.
    Permission,
    /// The Drive or the Calendar API is not turned on.
    TurnedOff,
    /// Drive has no room left.
    Full,
    /// No internet, or Google does not answer.
    Service,
}

struct Leaving {
    note: Note,
    turn: u32,
}

#[derive(Default)]
pub struct All {
    pub kept: Kept,
    leaving: Vec<Leaving>,
    deletions: u32,
    /// Copied for a note that is not saved yet.
    staged: Vec<File>,
    /// Asked to be the home; the user is on Google's page.
    wanted: Option<String>,
    pub problem: Option<Problem>,
}

/// What the user does in the tab or on a capsule.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    Tick { id: u32, done: bool },
    Snooze { id: u32 },
    /// OK on the capsule.
    Answer { id: u32 },
    /// The tab is open: what waited for an answer has been seen.
    Seen,
    /// Whether a list that was locked can be read now. `Seen` looks too.
    Look,
    Delete { id: u32 },
    Undo,
    /// Files that were picked or dropped, for a note that is there already.
    AddFiles { id: u32, files: Vec<u32> },
    RemoveFile { id: u32, file: u32 },
    /// Opens it in its own app, or shows it in its folder if it could run.
    OpenFile { file: u32 },
    DeleteTag { id: u32 },
    View { folders: bool },
    /// Where the notes live: an account, or only this computer.
    Live { account: Option<String> },
    /// No longer waits for the account that was asked.
    Stay,
    InCalendar { on: bool },
    Sync,
}

impl Action {
    /// Whether Google is asked after it. `Seen` too: the tab is open, and shows what changed on the phone.
    fn syncs(&self) -> bool {
        !matches!(self, Self::View { .. } | Self::Snooze { .. } | Self::Answer { .. } | Self::Stay)
    }
}

/// A new note, or the new shape of one.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
pub struct Draft {
    pub id: Option<u32>,
    pub title: String,
    pub text: String,
    pub tag: Option<u32>,
    /// The name of a tag that may not be there yet; goes before `tag`.
    pub tag_name: Option<String>,
    pub at: Option<i64>,
    pub repeat: Option<Repeat>,
    /// Of a new note: files that were picked or dropped.
    pub files: Vec<u32>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct TagDraft {
    pub id: Option<u32>,
    pub name: String,
    pub colour: String,
}

#[derive(Serialize)]
struct ShownHome<'a> {
    account: &'a str,
    synced: Option<u64>,
    in_calendar: bool,
}

/// Sent to the web side as `island://notes`; the same as in src/notes/state.ts.
#[derive(Serialize)]
struct Shown<'a> {
    notes: &'a [Note],
    tags: &'a [Tag],
    folders: bool,
    /// The title of the note deleted last, while it can be brought back.
    deleted: Option<&'a str>,
    home: Option<ShownHome<'a>>,
    moving: bool,
    problem: Option<Problem>,
    /// How many notes Google does not have the latest of.
    unsent: usize,
    /// Another program has the list open: only what was written since the start is here, and only that reminds.
    locked: bool,
}

/// `island://event`; the same as in src/events/catalogue.ts.
#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
enum Told {
    NoteDue { note: u32, title: String, at: i64 },
}

/// Files that were picked or dropped.
#[derive(Default, Serialize)]
pub struct Staged {
    files: Vec<File>,
    /// Folders, files that are too large, and files that could not be read.
    refused: usize,
    /// A text or a link that was dropped, and the words of the link.
    text: Option<String>,
    title: Option<String>,
}

// --- The rules ---------------------------------------------------------------------------

fn start_of(text: &str, letters: usize) -> &str {
    text.char_indices().nth(letters).map_or(text, |(at, _)| &text[..at])
}

/// How two names of tags are compared: "Ev işleri" is also "ev_işleri".
fn plain_name(name: &str) -> String {
    name.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).filter(|c| *c != '\u{307}').collect()
}

fn ending_of(name: &str) -> Option<String> {
    Some(Path::new(name).extension()?.to_str()?.to_ascii_lowercase())
}

/// Whether a file may be opened. One without an ending asks Windows which app to use.
pub fn may_open(name: &str, is_dangerous: impl Fn(&str) -> bool) -> bool {
    ending_of(name).is_some_and(|ending| !RUNS.contains(&&*ending) && !is_dangerous(&ending))
}

/// A name Windows takes for a file, from one that may come from elsewhere.
pub fn file_name(name: &str) -> String {
    let plain: String = name.chars().map(|c| if c.is_control() || r#"\/:*?"<>|"#.contains(c) { '_' } else { c }).collect();
    let plain = plain.trim().trim_end_matches(['.', ' ']);
    let stem = plain.split('.').next().unwrap_or_default().trim().to_ascii_uppercase();
    let is_device = matches!(&*stem, "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.ends_with(|c: char| c.is_ascii_digit()));
    // The ending is kept when it is cut.
    let long = plain.chars().count() > 120;
    let ending = ending_of(plain).filter(|ending| long && ending.len() < 10).map(|ending| format!(".{ending}")).unwrap_or_default();
    let plain = if long { format!("{}{ending}", start_of(plain, 100)) } else { plain.to_string() };
    if plain.is_empty() || is_device { format!("_{plain}") } else { plain }
}

impl All {
    fn shown(&self, locked: bool) -> Shown<'_> {
        let Kept { notes, tags, folders, home, moving, .. } = &self.kept;
        Shown {
            notes,
            tags,
            folders: *folders,
            deleted: self.leaving.last().map(|one| &*one.note.title),
            home: home.as_ref().map(|home| ShownHome { account: &home.account, synced: home.synced, in_calendar: home.in_calendar }),
            moving: moving.is_some(),
            problem: self.problem.filter(|_| home.is_some()),
            unsent: if home.is_some() { notes.iter().filter(|note| note.unsent).count() } else { 0 },
            locked,
        }
    }

    fn new_id(&mut self) -> u32 {
        self.kept.next_id += 1;
        self.kept.next_id
    }

    pub fn find(&mut self, id: u32) -> Option<&mut Note> {
        self.kept.notes.iter_mut().find(|note| note.id == id)
    }

    /// Changes a note in a way that Google has to know of.
    fn edit(&mut self, id: u32, clock: u64, edit: impl FnOnce(&mut Note)) -> bool {
        let Some(note) = self.find(id) else { return false };
        let before = note.clone();
        edit(note);
        if *note != before {
            // Later than any change before it, also when the clock was set back.
            (note.changed, note.unsent) = (clock.max(before.changed + 1), true);
        }
        true
    }

    /// The tag of that name; a new one gets the colour used least.
    pub fn tag_named(&mut self, name: &str, colour: Option<&str>) -> Option<u32> {
        let wanted = plain_name(name);
        if wanted.is_empty() {
            return None;
        }
        if let Some(tag) = self.kept.tags.iter().find(|tag| plain_name(&tag.name) == wanted) {
            return Some(tag.id);
        }
        let used = |colour: &&&str| self.kept.tags.iter().filter(|tag| tag.colour == **colour).count();
        let colour = colour.filter(|colour| COLOURS.contains(colour)).or(COLOURS.iter().min_by_key(used).copied())?.to_string();
        let id = self.new_id();
        self.kept.tags.push(Tag { id, name: start_of(name.trim(), LONGEST_TAG).trim().into(), colour });
        Some(id)
    }

    /// `None` when the name is empty or another tag has it.
    fn save_tag(&mut self, draft: &TagDraft, clock: u64) -> Option<u32> {
        let (name, wanted) = (start_of(draft.name.trim(), LONGEST_TAG).trim(), plain_name(&draft.name));
        let is_taken = self.kept.tags.iter().any(|tag| Some(tag.id) != draft.id && plain_name(&tag.name) == wanted);
        if wanted.is_empty() || is_taken || !COLOURS.contains(&&*draft.colour) {
            return None;
        }
        let Some(id) = draft.id else { return self.tag_named(name, Some(&draft.colour)) };
        let tag = self.kept.tags.iter_mut().find(|tag| tag.id == id)?;
        (tag.name, tag.colour) = (name.into(), draft.colour.clone());
        // Each note takes its tag's name and colour to Google.
        for note in self.kept.notes.iter_mut().filter(|note| note.tag == Some(id)) {
            (note.changed, note.unsent) = (clock.max(note.changed + 1), true);
        }
        Some(id)
    }

    fn take_staged(&mut self, files: &[u32]) -> Vec<File> {
        self.staged.extract_if(.., |file| files.contains(&file.id)).collect()
    }

    /// Adds a note or changes one, and gives its id.
    fn save(&mut self, draft: Draft, uid: String, now: i64, clock: u64) -> Option<u32> {
        let title = start_of(draft.title.trim(), LONGEST_TITLE).trim().to_string();
        if title.is_empty() || draft.id.is_some_and(|id| self.find(id).is_none()) {
            return None;
        }
        let tag = match &draft.tag_name {
            Some(name) => self.tag_named(name, None),
            None => draft.tag.filter(|id| self.kept.tags.iter().any(|tag| tag.id == *id)),
        };
        let files = self.take_staged(&draft.files);
        let id = draft.id.unwrap_or_else(|| {
            let id = self.new_id();
            self.kept.notes.push(Note { id, uid, made: clock, ..Note::default() });
            id
        });
        self.edit(id, clock, |note| {
            (note.title, note.text, note.tag) = (title, start_of(&draft.text, LONGEST_TEXT).into(), tag);
            note.files.extend(files);
            note.set_time(draft.at, draft.repeat, now);
        });
        Some(id)
    }

    /// What Google has of a note, or of a file, has to go.
    fn forget(&mut self, uid: &str, place: Option<Place>) {
        self.kept.gone.extend(place.filter(|_| self.kept.home.is_some()).map(|place| Gone { uid: uid.into(), place }));
    }

    /// Takes a note out, for good at Google too.
    fn take_out(&mut self, id: u32) -> Option<Note> {
        let at = self.kept.notes.iter().position(|note| note.id == id)?;
        let note = self.kept.notes.remove(at);
        self.forget(&note.uid, note.place.clone());
        for file in &note.files {
            self.forget(&note.uid, file.drive.clone().map(Place::drive));
        }
        Some(note)
    }

    fn undo(&mut self) {
        let Some(Leaving { note, .. }) = self.leaving.pop() else { return };
        let is_of = |gone: &Gone| {
            let is_file = |file: &File| file.drive.clone().is_some_and(|id| gone.place.is_same(&Place::drive(id)));
            note.place.as_ref().is_some_and(|place| gone.place.is_same(place)) || note.files.iter().any(is_file)
        };
        self.kept.gone.retain(|gone| !is_of(gone));
        self.kept.notes.push(note);
    }

    /// Something at Google goes only when its note can no longer be brought back.
    pub fn may_go(&self, gone: &Gone) -> bool {
        !self.leaving.iter().any(|one| one.note.uid == gone.uid)
    }

    fn expire(&mut self, clock: u64) {
        for id in self.kept.notes.iter().filter(|note| note.is_old(clock)).map(|note| note.id).collect::<Vec<_>>() {
            self.take_out(id);
        }
    }

    /// Finds what has to remind now, and counts it as told.
    fn remind(&mut self, now: i64) -> Vec<Told> {
        let mut told = Vec::new();
        for note in &mut self.kept.notes {
            let Some(at) = note.due(now) else { continue };
            (note.reminded, note.snoozed, note.asks) = (Some(now), None, true);
            told.push(Told::NoteDue { note: note.id, title: note.title.clone(), at });
        }
        told
    }

    /// Nothing is at Google any more, or it is no longer known where.
    pub fn leave_home(&mut self) {
        (self.kept.home, self.problem) = (None, None);
        self.kept.gone.clear();
        for note in &mut self.kept.notes {
            note.place = None;
            note.unsent = false;
            note.files.iter_mut().for_each(|file| file.drive = None);
        }
    }

    pub fn move_in(&mut self, account: String) {
        // Its timed notes show in the Calendar tab, unless the user turned that off at the home before.
        let in_calendar = self.kept.home.as_ref().is_none_or(|home| home.in_calendar);
        self.leave_home();
        self.kept.home = Some(Home { account, in_calendar, ..Home::default() });
        self.kept.notes.iter_mut().for_each(|note| note.unsent = true);
    }

    fn live(&mut self, account: Option<String>) {
        let here = self.kept.home.as_ref().map(|home| home.account.clone());
        self.wanted = None;
        match account {
            account if account == here => self.kept.moving = None,
            Some(account) if here.is_none() => self.move_in(account),
            // First the last changes come from the old home; `notes_sync.rs` goes on from there.
            account => self.kept.moving = Some(account),
        }
    }

    /// Takes in the list that was locked until now, and puts what was written since into it.
    fn take_in_list(&mut self, before: Kept) {
        let mut new = std::mem::replace(&mut self.kept, before);
        let kept = &mut self.kept;
        kept.next_id = new.next_id.max(kept.next_id);
        kept.folders |= new.folders;
        for tag in new.tags {
            let Some(known) = kept.tags.iter().find(|known| plain_name(&known.name) == plain_name(&tag.name)) else {
                kept.tags.push(tag);
                continue;
            };
            let notes = new.notes.iter_mut().chain(self.leaving.iter_mut().map(|one| &mut one.note));
            notes.filter(|note| note.tag == Some(tag.id)).for_each(|note| note.tag = Some(known.id));
        }
        // The notes go on living where they did. An account connected since is their home only if they had none.
        let account = |home: &Option<Home>| home.as_ref().map(|home| home.account.clone());
        if kept.home.is_none() && new.home.is_some() {
            (kept.home, kept.moving, kept.former) = (new.home, new.moving, new.former);
            kept.gone.extend(new.gone);
            kept.notes.iter_mut().for_each(|note| note.unsent = true);
        } else if kept.home.is_some() && account(&kept.home) != account(&new.home) {
            for note in &mut new.notes {
                (note.place, note.unsent) = (None, true);
                note.files.iter_mut().for_each(|file| file.drive = None);
            }
        }
        for note in new.notes {
            // From Google it may have come a second time.
            match kept.notes.iter_mut().find(|known| known.uid == note.uid) {
                Some(known) if note.changed > known.changed => {
                    let (id, place, mut files) = (known.id, known.place.take(), std::mem::take(&mut known.files));
                    files.extend(note.files.into_iter().filter(|file| file.drive.is_none()));
                    *known = Note { id, place, files, unsent: true, ..note };
                }
                Some(_) => {}
                None => kept.notes.push(note),
            }
        }
    }

    /// Something the accounts tell: the one asked for may now be used, or the home is gone.
    fn accounts_changed(&mut self, accounts: &[google::Account]) {
        let is_known = |account: &str| accounts.iter().any(|one| one.id == account);
        if self.kept.home.as_ref().is_some_and(|home| !is_known(&home.account)) {
            // The copies there stay. The notes are all here.
            self.leave_home();
            self.kept.moving = None;
        }
        if self.kept.former.as_ref().is_some_and(|home| !is_known(&home.account)) {
            self.kept.former = None;
        }
        if let Some(Some(account)) = &self.kept.moving
            && !is_known(account)
        {
            self.kept.moving = None;
        }
        if let Some(ready) = accounts.iter().find(|one| self.wanted.as_ref() == Some(&one.id) && one.serves(Service::Notes)) {
            self.live(Some(ready.id.clone()));
        }
    }

    fn act(&mut self, action: &Action, now: i64, clock: u64) {
        match action {
            Action::Tick { id, done } => {
                self.edit(*id, clock, |note| note.tick(*done, now, clock));
            }
            Action::Snooze { id } => {
                if let Some(note) = self.find(*id) {
                    (note.snoozed, note.asks) = (Some(now + SNOOZE), false);
                }
            }
            Action::Answer { id } => {
                if let Some(note) = self.find(*id) {
                    note.answer();
                }
            }
            Action::Seen => self.kept.notes.iter_mut().for_each(|note| note.asks = false),
            Action::Delete { id } => {
                if let Some(note) = self.take_out(*id) {
                    self.deletions += 1;
                    self.leaving.push(Leaving { note, turn: self.deletions });
                }
            }
            Action::Undo => self.undo(),
            Action::AddFiles { id, files } => {
                if self.find(*id).is_some() {
                    let files = self.take_staged(files);
                    self.edit(*id, clock, |note| note.files.extend(files));
                }
            }
            Action::RemoveFile { id, file } => {
                let Some(note) = self.find(*id) else { return };
                let Some(at) = note.files.iter().position(|one| one.id == *file) else { return };
                let (uid, file) = (note.uid.clone(), note.files.remove(at));
                self.forget(&uid, file.drive.map(Place::drive));
            }
            Action::DeleteTag { id } => {
                self.kept.tags.retain(|tag| tag.id != *id);
                for note in self.kept.notes.iter_mut().filter(|note| note.tag == Some(*id)) {
                    (note.tag, note.changed, note.unsent) = (None, clock.max(note.changed + 1), true);
                }
            }
            Action::View { folders } => self.kept.folders = *folders,
            Action::Live { account } => self.live(account.clone()),
            Action::Stay => self.wanted = None,
            Action::InCalendar { on } => {
                if let Some(home) = &mut self.kept.home {
                    home.in_calendar = *on;
                }
            }
            Action::OpenFile { .. } | Action::Sync | Action::Look => {}
        }
    }

    /// The files that are still needed.
    fn file_ids(&self) -> HashSet<u32> {
        let notes = self.kept.notes.iter().chain(self.leaving.iter().map(|one| &one.note));
        notes.flat_map(|note| &note.files).chain(&self.staged).map(|file| file.id).collect()
    }

    /// A note that was deleted at Google. Its files there go too.
    pub fn lost(&mut self, id: u32) {
        if let Some(note) = self.find(id) {
            note.place = None;
            self.take_out(id);
        }
    }

    /// Takes what Google has of a note.
    pub fn take_in(&mut self, id: Option<u32>, item: Item, uid: String, now: i64) -> u32 {
        let is_new = id.is_none();
        let tag = item.tag.and_then(|(name, colour)| self.tag_named(&name, Some(&colour)));
        let id = id.unwrap_or_else(|| {
            let id = self.new_id();
            self.kept.notes.push(Note { id, uid, made: item.changed, ..Note::default() });
            id
        });
        let Some(note) = self.find(id) else { return id };
        let mut at = item.at;
        if let (true, Some(repeat), Some(first)) = (is_new, &item.repeat, item.at) {
            // One that has repeated for long is not overdue since its first day.
            at = repeat.next(first, now - 1).or(at);
        }
        // The number another computer gave it.
        note.uid = item.uid.unwrap_or(std::mem::take(&mut note.uid));
        (note.title, note.text, note.tag, note.done) = (start_of(&item.title, LONGEST_TITLE).into(), item.text, tag, item.done);
        note.set_time(at, item.repeat, now);
        (note.changed, note.place, note.unsent) = (item.changed, Some(item.place), false);
        id
    }
}

// --- The running app ---------------------------------------------------------------------

const FOLDER: &str = "notes";
const LIST: &str = "notes";
const FILES: &str = "files";
pub fn clock() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64)
}

pub fn new_uid() -> String {
    // Without chance from Windows, the time in nanoseconds is still different for each note.
    let bytes = win32::random::<16>().unwrap_or_else(|| SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos()).to_be_bytes());
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// The folders of files, by the file's id.
fn folders_in(folder: &Path) -> impl Iterator<Item = (u32, PathBuf)> {
    let all = fs::read_dir(folder.join(FILES)).into_iter().flatten().flatten();
    all.filter_map(|one| Some((one.file_name().to_str()?.parse().ok()?, one.path())))
}

/// The notes, and the list they are kept in.
fn load(folder: &Path) -> (Kept, List) {
    let (list, kept) = List::open(folder, LIST, |new, before| {
        let mut all = All { kept: new, ..All::default() };
        all.take_in_list(before);
        all.kept
    });
    (kept.unwrap_or_else(|| Kept { next_id: list.first_id(), ..Kept::default() }), list)
}

/// The notes of the running app.
pub struct Keeper {
    all: Mutex<All>,
    /// The web side listens: reminders can be told.
    listening: AtomicBool,
    list: List,
    folder: PathBuf,
    /// Asks for a sync.
    wake: Sender<()>,
}

impl Keeper {
    pub fn new(folder: &Path, wake: Sender<()>) -> Self {
        let folder = folder.join(FOLDER);
        let (kept, list) = load(&folder);
        let all = All { kept, ..All::default() };
        // Files picked for a note that was never saved, or of one deleted just before the end. Not next to a list that
        // could not be read: they may be its files.
        if !list.is_lost() {
            let needed = all.file_ids();
            for (_, path) in folders_in(&folder).filter(|(id, _)| !needed.contains(id)) {
                let _ = fs::remove_dir_all(path);
            }
        }
        Self { all: Mutex::new(all), listening: AtomicBool::new(false), list, folder, wake }
    }

    pub fn shown(&self) -> serde_json::Value {
        serde_json::to_value(self.all().shown(self.list.is_locked())).unwrap_or_default()
    }

    /// The web side has begun to listen.
    pub fn announce(&self) {
        self.listening.store(true, Ordering::Relaxed);
    }

    pub fn sync(&self) {
        // Fails only once the thread has ended, and then the app is ending too.
        let _ = self.wake.send(());
    }

    pub fn all(&self) -> MutexGuard<'_, All> {
        self.all.lock().unwrap()
    }

    /// The calendar of the notes, by the name `calendar.rs` has for it.
    pub fn calendar(&self) -> Option<String> {
        let all = self.all();
        let home = all.kept.home.as_ref()?;
        Some(format!("{}/{}", home.account, home.calendar.as_ref()?))
    }

    /// Changes the notes, keeps them in the file and tells the web side. Tells Google too if there is something to tell.
    pub fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut All) -> T) -> T {
        let mut all = self.all();
        let (before, files) = (all.kept.clone(), all.file_ids());
        let result = change(&mut all);
        if all.kept != before {
            self.write(&all.kept);
        }
        for gone in files.difference(&all.file_ids()) {
            let _ = fs::remove_dir_all(self.file_folder(*gone));
        }
        let _ = app.emit("island://notes", serde_json::to_value(all.shown(self.list.is_locked())).unwrap_or_default());
        result
    }

    fn write(&self, kept: &Kept) {
        if let Err(error) = self.list.write(kept) {
            eprintln!("the notes could not be written: {error}");
        }
    }

    /// Takes in a list that was locked at the start, if it is free now.
    fn catch_up(&self, app: &AppHandle) {
        if !self.list.is_back() {
            return;
        }
        self.change(app, |all| {
            if self.list.catch_up(|before| all.take_in_list(before)) {
                self.write(&all.kept);
            }
        });
        // It says where the notes live.
        self.accounts_changed(app);
    }

    fn file_folder(&self, id: u32) -> PathBuf {
        self.folder.join(FILES).join(id.to_string())
    }

    pub fn path_of(&self, file: &File) -> PathBuf {
        self.file_folder(file.id).join(&file.name)
    }

    fn find_file(&self, id: u32) -> Option<File> {
        let all = self.all();
        all.kept.notes.iter().flat_map(|note| &note.files).chain(&all.staged).find(|file| file.id == id).cloned()
    }

    /// An account came, went or was lost.
    pub fn accounts_changed(&self, app: &AppHandle) {
        let accounts = app.state::<google::Keeper>().accounts();
        self.change(app, |all| all.accounts_changed(&accounts));
        self.tell_calendar(app);
        self.sync();
    }

    /// The Calendar tab shows the calendar of the notes only if the user wants it.
    pub fn tell_calendar(&self, app: &AppHandle) {
        let hidden = self.calendar().filter(|_| !self.all().kept.home.as_ref().is_some_and(|home| home.in_calendar));
        app.state::<calendar::Keeper>().leave_out(app, hidden);
    }

    /// `done`: what the browser says after a sign-in.
    pub fn act(&self, app: &AppHandle, action: Action, done: String) {
        match &action {
            Action::Sync => return self.sync(),
            Action::Look => return self.catch_up(app),
            Action::Seen => self.catch_up(app),
            Action::OpenFile { file } => {
                let Some(file) = self.find_file(*file) else { return };
                let path = self.path_of(&file);
                if may_open(&file.name, win32::is_dangerous) { win32::open_file(&path) } else { win32::show_in_folder(&path) }
                return;
            }
            Action::Live { account: Some(account) } => {
                let google = app.state::<google::Keeper>();
                let Some(account) = google.accounts().into_iter().find(|one| one.id == *account) else { return };
                if !account.serves(Service::Notes) {
                    // Google asks first; `accounts_changed` goes on.
                    self.all().wanted = Some(account.id);
                    return google.act(app, google::Action::Add { address: Some(account.address), service: Service::Notes }, done);
                }
            }
            _ => {}
        }
        let deletion = self.change(app, |all| {
            let before = all.deletions;
            all.act(&action, win32::local_minutes(), clock());
            (all.deletions > before).then_some(all.deletions)
        });
        if let Some(turn) = deletion {
            let app = app.clone();
            thread::spawn(move || {
                thread::sleep(UNDO);
                let keeper = app.state::<Self>();
                keeper.change(&app, |all| all.leaving.retain(|one| one.turn != turn));
                keeper.sync();
            });
        }
        if matches!(action, Action::InCalendar { .. }) {
            self.tell_calendar(app);
        }
        if action.syncs() {
            self.sync();
        }
    }

    pub fn save(&self, app: &AppHandle, draft: Draft) -> Option<u32> {
        let id = self.change(app, |all| all.save(draft, new_uid(), win32::local_minutes(), clock()));
        self.sync();
        id
    }

    pub fn save_tag(&self, app: &AppHandle, draft: &TagDraft) -> Option<u32> {
        let id = self.change(app, |all| all.save_tag(draft, clock()));
        self.sync();
        id
    }

    /// What was let go over the island, for a note: its files are copied.
    pub fn stage_dropped(&self, load: Load) -> Staged {
        match load {
            Load::Files(paths) => self.stage(&paths),
            Load::Made(made) => {
                let mut staged = Staged::default();
                for (name, contents) in made {
                    let bytes = contents.len() as u64;
                    match self.keep_file(file_name(&name), bytes, None, |to| fs::write(to, contents)) {
                        Some(file) => {
                            self.all().staged.push(file.clone());
                            staged.files.push(file);
                        }
                        None => staged.refused += 1,
                    }
                }
                staged
            }
            Load::Link { address, title } => Staged { text: Some(address), title, ..Staged::default() },
            Load::Text(text) => Staged { text: Some(text), ..Staged::default() },
        }
    }

    /// Copies files for a note: it stays whole when the originals are gone.
    pub fn stage(&self, paths: &[PathBuf]) -> Staged {
        let mut staged = Staged::default();
        for path in paths {
            match self.copy_in(path) {
                Some(file) => staged.files.push(file),
                None => staged.refused += 1,
            }
        }
        staged
    }

    fn copy_in(&self, path: &Path) -> Option<File> {
        let about = fs::metadata(path).ok().filter(|about| about.is_file() && about.len() <= LARGEST)?;
        let name = file_name(&path.file_name()?.to_string_lossy());
        self.keep_file(name, about.len(), None, |to| fs::copy(path, to).map(|_| ())).inspect(|file| self.all().staged.push(file.clone()))
    }

    /// Makes room for a file and lets `fill` write it.
    pub fn keep_file(&self, name: String, bytes: u64, drive: Option<String>, fill: impl FnOnce(&Path) -> io::Result<()>) -> Option<File> {
        let file = File { id: self.all().new_id(), name, bytes, drive };
        let folder = self.file_folder(file.id);
        let written = fs::create_dir_all(&folder).and_then(|()| fill(&folder.join(&file.name)));
        if let Err(error) = written {
            eprintln!("a file of a note could not be kept: {error}");
            let _ = fs::remove_dir_all(folder);
            return None;
        }
        Some(file)
    }

    /// A picture among the files, small enough to show; `None` for any other file.
    pub fn picture(&self, id: u32) -> Option<Vec<u8>> {
        const PICTURES: [&str; 10] = ["avif", "bmp", "gif", "heic", "jfif", "jpeg", "jpg", "png", "tiff", "webp"];
        let file = self.find_file(id)?;
        if !PICTURES.contains(&&*ending_of(&file.name)?) {
            return None;
        }
        win32::png_of(&fs::read(self.path_of(&file)).ok()?, Some(PICTURE_WIDTH)).ok().map(|picture| picture.bytes)
    }
}

/// Reminds of the notes, and lets go of the old done ones, until the app ends.
pub fn remind(app: AppHandle) {
    let keeper = app.state::<Keeper>();
    let mut is_first = true;
    loop {
        let now = win32::local_minutes();
        if keeper.listening.load(Ordering::Relaxed) {
            let (is_due, is_old) = {
                let (all, clock) = (keeper.all(), clock());
                let notes = &all.kept.notes;
                (notes.iter().any(|note| note.due(now).is_some()), notes.iter().any(|note| note.is_old(clock)))
            };
            if is_old {
                keeper.change(&app, |all| all.expire(clock()));
                keeper.sync();
            }
            if is_due {
                let told = keeper.change(&app, |all| all.remind(now));
                // What came while the app was closed shows without a sound.
                if !is_first {
                    win32::play(include_bytes!("../sounds/time-up.wav"));
                }
                for one in told {
                    let _ = app.emit("island://event", &one);
                    trace::mark("event", "note-due");
                }
            }
            is_first = false;
        }
        thread::sleep(LOOK_EVERY);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 24 December 2026, a Thursday, at 20.10.
    fn now() -> i64 {
        at(2026, 12, 24, 20, 10)
    }

    fn at(year: i64, month: i64, day: i64, hour: i64, minute: i64) -> i64 {
        days_to(year, month, day) * DAY_MINUTES + hour * 60 + minute
    }

    fn all() -> All {
        All { kept: Kept { home: Some(Home { account: "1".into(), ..Home::default() }), ..Kept::default() }, ..All::default() }
    }

    fn add(all: &mut All, title: &str, at: Option<i64>, repeat: Option<Repeat>) -> u32 {
        let draft = Draft { title: title.into(), at, repeat, ..Draft::default() };
        all.save(draft, format!("uid of {title}"), now(), 1000).unwrap()
    }

    fn titles(all: &All) -> Vec<&str> {
        all.kept.notes.iter().map(|note| &*note.title).collect()
    }

    fn told(all: &mut All, now: i64) -> usize {
        all.remind(now).len()
    }

    #[test]
    fn repeats_find_their_next_time() {
        let friday = at(2026, 12, 25, 9, 0);
        assert_eq!(Repeat::Day.next(friday, friday), Some(at(2026, 12, 26, 9, 0)));
        assert_eq!(Repeat::Weekdays.next(friday, friday), Some(at(2026, 12, 28, 9, 0)));
        assert_eq!(Repeat::Week { days: vec![1, 4] }.next(friday, friday), Some(at(2026, 12, 29, 9, 0)));
        // Not before the first one.
        assert_eq!(Repeat::Day.next(friday, now()), Some(friday));
        let last = at(2027, 1, 31, 9, 0);
        assert_eq!(Repeat::Month { day: 31 }.next(last, last), Some(at(2027, 2, 28, 9, 0)));
        assert_eq!(Repeat::Month { day: 31 }.next(last, at(2027, 2, 28, 9, 0)), Some(at(2027, 3, 31, 9, 0)));
        let leap = at(2028, 2, 29, 9, 0);
        assert_eq!(Repeat::Year { month: 2, day: 29 }.next(leap, leap), Some(at(2029, 2, 28, 9, 0)));
        assert_eq!(Repeat::Day.last(friday, at(2026, 12, 28, 8, 59)), at(2026, 12, 27, 9, 0));
        assert_eq!(Repeat::Month { day: 31 }.last(last, at(2027, 2, 10, 9, 0)), last);
    }

    #[test]
    fn a_note_reminds_once_and_again_after_a_snooze() {
        let mut all = all();
        let id = add(&mut all, "Oven", Some(now() + 20), None);
        assert_eq!(told(&mut all, now() + 19), 0);
        assert_eq!(told(&mut all, now() + 20), 1);
        assert!(all.find(id).unwrap().asks);
        assert_eq!(told(&mut all, now() + 21), 0);
        all.act(&Action::Snooze { id }, now() + 21, 2000);
        assert!(!all.find(id).unwrap().asks);
        assert_eq!(told(&mut all, now() + 30), 0);
        assert_eq!(told(&mut all, now() + 31), 1);
        assert_eq!(told(&mut all, now() + 32), 0);
    }

    #[test]
    fn a_time_that_is_over_already_does_not_remind() {
        let mut all = all();
        add(&mut all, "Yesterday", Some(now() - 1440), None);
        assert_eq!(told(&mut all, now()), 0);
        // One for this very minute does.
        add(&mut all, "Now", Some(now()), None);
        assert_eq!(told(&mut all, now()), 1);
    }

    #[test]
    fn a_repeating_note_goes_on_whether_ticked_or_not() {
        let mut all = all();
        let id = add(&mut all, "Pill", Some(now()), Some(Repeat::Day));
        assert_eq!(told(&mut all, now()), 1);
        // Not ticked: overdue since the first day, and reminds again the next.
        assert_eq!(told(&mut all, now() + 1440), 1);
        assert_eq!(all.find(id).unwrap().at, Some(now()));
        all.act(&Action::Tick { id, done: true }, now() + 1500, 2000);
        let note = all.find(id).unwrap();
        assert_eq!((note.at, note.done, note.asks), (Some(now() + 2880), None, false));
        assert_eq!(told(&mut all, now() + 1500), 0);
        assert_eq!(told(&mut all, now() + 2880), 1);
    }

    #[test]
    fn the_first_time_is_one_of_the_repeat() {
        let mut all = all();
        let id = add(&mut all, "Bins", Some(at(2026, 12, 25, 9, 0)), Some(Repeat::Week { days: vec![1] }));
        assert_eq!(all.find(id).unwrap().at, Some(at(2026, 12, 29, 9, 0)));
        let id = add(&mut all, "None", None, Some(Repeat::Day));
        assert_eq!(all.find(id).unwrap().repeat, None);
    }

    #[test]
    fn a_done_note_stays_a_week_and_does_not_remind() {
        let mut all = all();
        let id = add(&mut all, "Oven", Some(now() + 5), None);
        all.act(&Action::Tick { id, done: true }, now(), 5000);
        assert_eq!(told(&mut all, now() + 10), 0);
        all.expire(5000 + DONE_STAYS - 1);
        assert!(all.find(id).is_some());
        all.expire(5000 + DONE_STAYS);
        assert!(all.find(id).is_none());
    }

    #[test]
    fn a_deleted_note_comes_back_whole() {
        let mut all = all();
        let id = add(&mut all, "Oven", None, None);
        let note = all.find(id).unwrap();
        note.place = Some(Place::drive("a".into()));
        note.files = vec![File { id: 9, name: "a.pdf".into(), bytes: 1, drive: Some("b".into()) }];
        let before = note.clone();
        all.act(&Action::Delete { id }, now(), 2000);
        assert_eq!(all.kept.gone.len(), 2);
        // Not yet at Google, and its file is still needed.
        assert!(all.kept.gone.iter().all(|gone| !all.may_go(gone)));
        assert!(all.file_ids().contains(&9));
        all.act(&Action::Undo, now(), 3000);
        assert_eq!(all.kept.notes, [before]);
        assert!(all.kept.gone.is_empty());
    }

    #[test]
    fn tags_by_name() {
        let mut all = all();
        let id = all.tag_named("Ev işleri", None).unwrap();
        assert_eq!(all.tag_named("ev_işleri", None), Some(id));
        assert_eq!(all.tag_named("EV İŞLERİ", None), Some(id));
        assert_eq!(all.tag_named("  ", None), None);
        let other = all.tag_named("Araba", None).unwrap();
        // Each new one has another colour.
        assert_ne!(all.kept.tags[0].colour, all.kept.tags[1].colour);
        let draft = |id, name: &str| TagDraft { id, name: name.into(), colour: "pink".into() };
        assert_eq!(all.save_tag(&draft(Some(other), "ev işleri"), 1), None);
        assert_eq!(all.save_tag(&draft(Some(other), "Oto"), 1), Some(other));
        let note = add(&mut all, "Oil", None, None);
        all.find(note).unwrap().tag = Some(other);
        all.act(&Action::DeleteTag { id: other }, now(), 2);
        assert_eq!(all.find(note).unwrap().tag, None);
        assert_eq!(all.kept.tags.len(), 1);
    }

    #[test]
    fn notes_show_in_the_calendar_tab_until_the_user_says_not_to() {
        let mut all = All::default();
        all.move_in("1".into());
        assert!(all.kept.home.as_ref().unwrap().in_calendar);
        all.act(&Action::InCalendar { on: false }, now(), 1);
        all.move_in("2".into());
        assert!(!all.kept.home.as_ref().unwrap().in_calendar);
    }

    #[test]
    fn the_first_home_is_moved_into_at_once_and_a_second_waits() {
        let mut all = All::default();
        let id = add(&mut all, "Oil", None, None);
        all.act(&Action::Live { account: Some("1".into()) }, now(), 1);
        assert_eq!(all.kept.home.as_ref().unwrap().account, "1");
        assert!(all.find(id).unwrap().unsent);
        all.act(&Action::Live { account: Some("2".into()) }, now(), 1);
        assert_eq!((all.kept.home.as_ref().unwrap().account.as_str(), &all.kept.moving), ("1", &Some(Some("2".into()))));
        all.act(&Action::Live { account: Some("1".into()) }, now(), 1);
        assert_eq!(all.kept.moving, None);
        // The account was removed: the notes stay here.
        all.accounts_changed(&[]);
        assert_eq!((all.kept.home.as_ref(), all.kept.notes.len()), (None, 1));
    }

    /// One without a list, that counts on from a number of its own, with these notes.
    fn since(notes: &[&str]) -> All {
        let mut all = All { kept: Kept { next_id: 1000, ..Kept::default() }, ..All::default() };
        for title in notes {
            add(&mut all, title, None, None);
        }
        all
    }

    #[test]
    fn notes_written_while_the_list_was_locked_join_it() {
        let mut before = all();
        let (home, car) = (before.tag_named("Ev işleri", None), before.tag_named("Araba", None));
        let oil = add(&mut before, "Oil", None, None);
        before.find(oil).unwrap().tag = car;

        let mut now = since(&["Milk", "Wash", "Old"]);
        let (same, own) = (now.tag_named("ev_işleri", None), now.tag_named("Okul", None));
        (now.kept.notes[0].tag, now.kept.notes[1].tag, now.kept.notes[2].tag) = (same, own, same);
        now.act(&Action::Delete { id: 1003 }, 0, 1);
        now.take_in_list(before.kept);

        assert_eq!(titles(&now), ["Oil", "Milk", "Wash"]);
        assert_eq!(now.kept.notes.iter().map(|note| note.tag).collect::<Vec<_>>(), [car, home, own]);
        assert_eq!(now.kept.tags.len(), 3);
        // They go to where the notes live.
        assert_eq!(now.kept.home.as_ref().unwrap().account, "1");
        assert!(now.kept.notes.iter().all(|note| note.unsent && note.place.is_none()));
        // One deleted since can still be brought back, with its tag.
        now.act(&Action::Undo, 0, 1);
        assert_eq!((now.kept.notes[3].tag, now.kept.next_id), (home, 1005));
    }

    #[test]
    fn an_account_connected_while_the_list_was_locked() {
        // The notes had no home: now all of them go there.
        let mut now = since(&["Milk"]);
        now.move_in("2".into());
        let mut before = since(&["Oil"]).kept;
        before.notes[0].unsent = false;
        now.take_in_list(before);
        assert_eq!(now.kept.home.as_ref().unwrap().account, "2");
        assert!(now.kept.notes.iter().all(|note| note.unsent));

        // They lived there already, and came from there a second time; one was changed since.
        let place = Some(Place::drive("x".into()));
        let mut before = all();
        for title in ["Oil", "Milk"] {
            let id = add(&mut before, title, None, None);
            let note = before.find(id).unwrap();
            (note.place, note.unsent) = (place.clone(), false);
            note.files = vec![File { id: 7, name: "a.pdf".into(), bytes: 1, drive: Some("f".into()) }];
        }
        let mut now = All { kept: before.kept.clone(), ..All::default() };
        now.kept.notes.iter_mut().for_each(|note| note.id += 1000);
        (now.kept.notes[1].text, now.kept.notes[1].changed) = ("2 litres".into(), 5000);
        now.take_in_list(before.kept.clone());
        assert_eq!(now.kept.notes[0], before.kept.notes[0]);
        let milk = Note { text: "2 litres".into(), changed: 5000, unsent: true, ..before.kept.notes[1].clone() };
        assert_eq!(now.kept.notes[1..], [milk]);

        // In another account since: what is there means nothing here.
        let mut now = since(&["Wash"]);
        now.move_in("2".into());
        (now.kept.notes[0].place, now.kept.notes[0].unsent) = (place, false);
        now.take_in_list(before.kept);
        assert_eq!(now.kept.home.as_ref().unwrap().account, "1");
        assert!(now.kept.notes[2].place.is_none() && now.kept.notes[2].unsent);
    }

    /// A folder with a list of one note and its file, gone at its end.
    struct Disk(PathBuf);

    impl Disk {
        fn new(name: &str, list: &[u8]) -> Self {
            let place = std::env::temp_dir().join(format!("knoll-notes-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&place);
            fs::create_dir_all(place.join("notes/files/7")).unwrap();
            fs::write(place.join("notes/files/7/a.pdf"), "a").unwrap();
            fs::write(place.join("notes").join(LIST), list).unwrap();
            Self(place)
        }

        fn has(&self, name: &str) -> bool {
            self.0.join("notes").join(name).exists()
        }

        fn keeper(&self) -> Keeper {
            Keeper::new(&self.0, std::sync::mpsc::channel().0)
        }
    }

    impl Drop for Disk {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn list() -> Vec<u8> {
        let files = vec![File { id: 7, name: "a.pdf".into(), bytes: 1, drive: None }];
        let notes = vec![Note { id: 1, title: "Oil".into(), files, ..Note::default() }];
        win32::seal(&serde_json::to_vec(&Kept { notes, next_id: 7, ..Kept::default() }).unwrap()).unwrap()
    }

    #[test]
    fn a_locked_list_and_its_files_stay() {
        let place = Disk::new("locked", &list());
        let locked = crate::files::lock(&place.0.join("notes").join(LIST));
        let keeper = place.keeper();
        assert!(keeper.all().kept.notes.is_empty() && place.has("files/7/a.pdf"));
        assert!(keeper.all().kept.next_id > 1_700_000_000);
        assert_eq!(keeper.shown()["locked"], true);
        // What is written meanwhile is kept, also when the app ends.
        add(&mut keeper.all(), "Milk", None, None);
        keeper.write(&keeper.all().kept);
        assert_eq!(titles(&place.keeper().all()), ["Milk"]);
        drop(locked);
        assert_eq!(titles(&place.keeper().all()), ["Oil", "Milk"]);
        // It is taken in once it is free.
        assert!(keeper.list.catch_up(|before| keeper.all().take_in_list(before)));
        keeper.write(&keeper.all().kept);
        assert_eq!((titles(&place.keeper().all()), &keeper.shown()["locked"]), (vec!["Oil", "Milk"], &false.into()));
        assert!(place.has("files/7/a.pdf"));
    }

    #[test]
    fn a_broken_list_is_set_aside_and_its_files_stay() {
        let place = Disk::new("broken", b"not a list");
        // Also at the start after that, when no new list was written.
        for _ in 0..2 {
            let keeper = place.keeper();
            assert!(keeper.all().kept.notes.is_empty() && keeper.all().kept.next_id > 1_700_000_000);
            assert!(!place.has(LIST) && place.has("files/7/a.pdf"));
        }
    }

    #[test]
    fn files_of_no_note_go_at_the_start() {
        let place = Disk::new("sweep", &list());
        fs::create_dir_all(place.0.join("notes/files/8")).unwrap();
        place.keeper();
        assert!(place.has("files/7/a.pdf") && !place.has("files/8"));
    }

    #[test]
    fn opening_the_tab_asks_google() {
        assert!(Action::Seen.syncs());
        assert!(!Action::View { folders: true }.syncs());
    }

    #[test]
    fn files_that_run_are_not_opened() {
        let opens = |name| may_open(name, |_| false);
        assert!(opens("Fatura.pdf") && opens("lastik.jpg"));
        assert!(!opens("kur.EXE") && !opens("kur.ps1") && !opens("fatura.pdf.lnk") && !opens("README"));
        assert!(!may_open("a.xyz", |ending| ending == "xyz"));
    }

    #[test]
    fn names_from_elsewhere_are_safe() {
        assert_eq!(file_name("..\\..\\a.txt"), ".._.._a.txt");
        assert_eq!(file_name("a/b:c.txt."), "a_b_c.txt");
        assert_eq!(file_name("nul.txt"), "_nul.txt");
        assert_eq!(file_name(".."), "_");
        assert!(file_name(&format!("{}.pdf", "a".repeat(300))).ends_with("a.pdf"));
    }
}
