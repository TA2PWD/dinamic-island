//! What the user copied: the history, the pinned copies, and what may be kept of them. Kept here and not by the tab,
//! because copies are made while the island is closed.
//!
//! Everything stays on this computer, sealed for this user of Windows (`seal` in `win32.rs`): the list in one file, and
//! beside it, for each copy that needs them, a file with the whole of it and one with a small picture.
//! `win32.rs` watches the clipboard, `paste.rs` puts copies into other apps. See docs/tabs/clipboard.md.

use std::collections::HashSet;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::{fs, thread};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::files::{self, List};
use crate::formats::{self, Format, Shapes};
use crate::{trace, win32};

const HOUR: u64 = 60 * 60 * 1000;
/// The pinned ones are not counted.
const MOST: usize = 500;
/// In bytes, for a picture as well as for a text with its formatting.
const LARGEST: usize = 20 * 1024 * 1024;
/// The letters of a text that are kept in the list, shown and searched. The rest is in the copy's own file.
const SHOWN: usize = 2000;
const LONGEST_NAME: usize = 60;
/// The width of the small pictures: that of the large preview, on a screen of twice the usual sharpness.
const SMALL: u32 = 600;
/// Something deleted can be brought back for so long, as in the calendar.
const UNDO: Duration = Duration::from_secs(5);
/// How often old copies are looked for.
const LOOK_EVERY: Duration = Duration::from_secs(10 * 60);
/// The file is only in the cloud: opening it would download it.
const IN_CLOUD: u32 = 0x0040_0000;

/// The endings of picture files. Windows opens some of them only with a codec from its store.
const PICTURES: [&str; 11] = ["avif", "bmp", "gif", "heic", "heif", "jfif", "jpeg", "jpg", "png", "tiff", "webp"];

/// Their copies are never kept, although most of them ask for it themselves.
const PASSWORD_MANAGERS: [&str; 14] = [
    "1password.exe",
    "bitwarden.exe",
    "dashlane.exe",
    "enpass.exe",
    "keepass.exe",
    "keepassxc.exe",
    "keeperpasswordmanager.exe",
    "lastpass.exe",
    "nordpass.exe",
    "padloc.exe",
    "passwordsafe.exe",
    "pwsafe.exe",
    "proton pass.exe",
    "protonpass.exe",
];

/// What `win32.rs` found on the clipboard.
pub enum Clip {
    Files(Vec<PathBuf>),
    Text {
        text: String,
        html: Option<String>,
        rtf: Option<String>,
    },
    /// A PNG or a BMP file.
    Picture(Vec<u8>),
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct App {
    /// Its program, in lower case: "chrome.exe".
    pub exe: String,
    pub name: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Text,
    Link,
    Colour,
    Image,
    File,
}

/// The same as in src/clipboard/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Copy {
    id: u32,
    kind: Kind,
    /// The start of a text, an address, or the names of files; empty for a picture that is not a file.
    text: String,
    /// The words of a link.
    title: Option<String>,
    colour: Option<[u8; 3]>,
    app: Option<App>,
    /// In milliseconds since the Unix epoch.
    at: u64,
    pinned: bool,
    /// Given by the user to a pinned copy; empty without one.
    name: String,
    /// Of a picture, in pixels.
    size: Option<(u32, u32)>,
    /// Of the files together; `None` with a folder among them.
    bytes: Option<u64>,
    paths: Vec<PathBuf>,
    /// The same for two copies of the same thing.
    #[serde(rename = "key")]
    same: String,
}

/// The tab's settings.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(from = "Written")]
pub struct Choices {
    /// New copies are kept.
    keep: bool,
    /// How long; `None` for always, which could be chosen before 2027-01-01.
    hours: Option<u32>,
    /// Their copies are not kept.
    skipped: Vec<App>,
}

/// The settings as they may be written.
#[derive(Deserialize)]
#[serde(default)]
struct Written {
    keep: bool,
    #[serde(flatten)]
    time: Option<Time>,
    skipped: Vec<App>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum Time {
    Hours(Option<u32>),
    /// Before 2027-01-01. What was chosen then holds until the user chooses again: a shorter time would delete copies.
    Days(Option<u32>),
}

impl Default for Written {
    fn default() -> Self {
        Self { keep: true, time: None, skipped: Vec::new() }
    }
}

impl From<Written> for Choices {
    fn from(Written { keep, time, skipped }: Written) -> Self {
        let hours = match time {
            Some(Time::Hours(hours)) => hours,
            Some(Time::Days(days)) => days.map(|days| days * 24),
            None => Self::default().hours,
        };
        Self { keep, hours, skipped }
    }
}

impl Default for Choices {
    fn default() -> Self {
        Self { keep: true, hours: Some(24), skipped: Vec::new() }
    }
}

/// Everything of a text, in the copy's own file.
#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
struct Whole {
    text: String,
    html: Option<String>,
    rtf: Option<String>,
}

/// Something that is about to become a copy.
#[derive(Debug, Default)]
struct New {
    kind: Option<Kind>,
    text: String,
    title: Option<String>,
    colour: Option<[u8; 3]>,
    size: Option<(u32, u32)>,
    bytes: Option<u64>,
    paths: Vec<PathBuf>,
    same: String,
    /// For its own files.
    whole: Option<Vec<u8>>,
    small: Option<Vec<u8>>,
}

/// What the user does in the tab.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    Pin { id: u32, pinned: bool },
    Name { id: u32, name: String },
    Delete { id: u32 },
    /// Everything but the pinned ones.
    Clear,
    Undo,
    Choose { choices: Choices },
    /// Only puts a text on the clipboard, such as the code of a colour.
    Copy { text: String },
    OpenLink { id: u32 },
    ShowInFolder { id: u32 },
    /// Whether a list that was locked can be read now.
    Look,
}

/// Sent to the web side as `island://clipboard`; the same as in src/clipboard/state.ts.
#[derive(Clone, Debug, Serialize)]
pub struct Shown {
    copies: Vec<Copy>,
    choices: Choices,
    /// How many were just deleted and can be brought back.
    deleted: usize,
    /// Another program has the list open: only what was copied since the start is here.
    locked: bool,
}

// --- The rules ---------------------------------------------------------------------------

/// An address on its own. Without anything that does not belong into one, because it is opened as it is.
pub fn is_link(text: &str) -> bool {
    let rest = text.strip_prefix("https://").or_else(|| text.strip_prefix("http://"));
    let plain = |c: char| !c.is_whitespace() && !c.is_control() && !matches!(c, '"' | '<' | '>' | '\\' | '`');
    rest.is_some_and(|rest| rest.len() > 2 && rest.chars().all(plain) && rest.starts_with(|c: char| c.is_alphanumeric() || c == '['))
}

fn from_hsl(hue: f64, saturation: f64, light: f64) -> [u8; 3] {
    let part = |n: f64| {
        let k = (n + hue.rem_euclid(360.0) / 30.0) % 12.0;
        let value = light - saturation * light.min(1.0 - light) * (k - 3.0).min(9.0 - k).clamp(-1.0, 1.0);
        (value * 255.0).round() as u8
    };
    [part(0.0), part(8.0), part(4.0)]
}

/// A colour written as in a style sheet: `#3fd9c8`, `rgb(63, 217, 200)`, `hsl(173, 67%, 55%)`.
fn colour_of(text: &str) -> Option<[u8; 3]> {
    let text = text.to_ascii_lowercase();
    if let Some(digits) = text.strip_prefix('#') {
        let two = |at: usize| u8::from_str_radix(digits.get(at..at + 2)?, 16).ok();
        if !digits.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        return match digits.len() {
            6 | 8 => Some([two(0)?, two(2)?, two(4)?]),
            // "#123" is rather the number of something.
            3 if digits.bytes().any(|b| b.is_ascii_alphabetic()) => {
                let one = |at: usize| u8::from_str_radix(&digits[at..=at], 16).ok().map(|digit| digit * 17);
                Some([one(0)?, one(1)?, one(2)?])
            }
            _ => None,
        };
    }
    let (name, rest) = text.split_once('(')?;
    let parts: Vec<&str> = rest.strip_suffix(')')?.split([',', '/', ' ']).filter(|part| !part.is_empty()).collect();
    if !(3..=4).contains(&parts.len()) {
        return None;
    }
    let number = |at: usize| parts[at].trim_end_matches("deg").parse::<f64>().ok().filter(|number| number.is_finite());
    let share = |at: usize| parts[at].strip_suffix('%')?.parse::<f64>().ok().filter(|share| (0.0..=100.0).contains(share));
    match name {
        "rgb" | "rgba" => {
            let part = |at| number(at).filter(|part| (0.0..=255.0).contains(part)).map(|part| part.round() as u8);
            Some([part(0)?, part(1)?, part(2)?])
        }
        "hsl" | "hsla" => Some(from_hsl(number(0)?, share(1)? / 100.0, share(2)? / 100.0)),
        _ => None,
    }
}

/// So many letters from the start.
fn start_of(text: &str, letters: usize) -> &str {
    text.char_indices().nth(letters).map_or(text, |(at, _)| &text[..at])
}

fn read(clip: Clip) -> Option<New> {
    match clip {
        Clip::Text { text, html, rtf } => {
            let alone = text.trim();
            let link = is_link(alone);
            let colour = colour_of(alone);
            let title = html.as_deref().filter(|_| link).and_then(formats::link_title).filter(|title| title != alone);
            let kind = if link { Kind::Link } else if colour.is_some() { Kind::Colour } else { Kind::Text };
            let shown = if kind == Kind::Text { start_of(&text, SHOWN) } else { alone };
            // What the list has all of needs no file of its own.
            let needed = html.is_some() || rtf.is_some() || shown.len() < text.len();
            let shown = shown.to_string();
            let same = format!("text {}", hash(text.as_bytes())?);
            let whole = if needed { serde_json::to_vec(&Whole { text, html, rtf }).ok()? } else { Vec::new() };
            let whole = needed.then_some(whole);
            Some(New { kind: Some(kind), text: shown, title, colour, same, whole, ..New::default() })
        }
        Clip::Files(paths) => {
            let name = |path: &PathBuf| path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().into_owned();
            let size = |path: &PathBuf| fs::metadata(path).ok().filter(|file| file.is_file()).map(|file| file.len());
            let same = format!("files {}", hash(&formats::write_files(&paths))?);
            let text = paths.iter().map(name).collect::<Vec<_>>().join("\n");
            if let [path] = &*paths
                && let Some(picture) = picture_in(path)
            {
                let (size, bytes) = (Some((picture.width, picture.height)), size(path));
                return Some(New { kind: Some(Kind::Image), text, size, bytes, paths, same, small: Some(picture.bytes), ..New::default() });
            }
            Some(New { kind: Some(Kind::File), text, bytes: paths.iter().map(size).sum(), paths, same, ..New::default() })
        }
        Clip::Picture(picture) => {
            let whole = win32::png_of(&picture, None).inspect_err(|error| eprintln!("a copied picture could not be read: {error}")).ok()?;
            let small = win32::png_of(&picture, Some(SMALL)).ok()?;
            Some(New {
                kind: Some(Kind::Image),
                size: Some((whole.width, whole.height)),
                same: format!("image {}", hash(&whole.bytes)?),
                whole: Some(whole.bytes),
                small: Some(small.bytes),
                ..New::default()
            })
        }
    }
}

fn is_here(path: &Path) -> bool {
    fs::metadata(path).is_ok_and(|file| file.is_file() && file.file_attributes() & IN_CLOUD == 0)
}

/// The small picture of a picture file; `None` for any other, and for one that would have to be downloaded.
fn picture_in(path: &Path) -> Option<win32::Picture> {
    let ending = path.extension()?.to_str()?.to_ascii_lowercase();
    let is_small = |path| fs::metadata(path).is_ok_and(|file| file.len() <= LARGEST as u64);
    if !PICTURES.contains(&&*ending) || !is_here(path) || !is_small(path) {
        return None;
    }
    win32::png_of(&fs::read(path).ok()?, Some(SMALL)).ok()
}

fn hash(bytes: &[u8]) -> Option<String> {
    Some(win32::sha256(bytes)?.iter().map(|byte| format!("{byte:02x}")).collect())
}

/// What is kept in the file.
#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    /// The newest first.
    copies: Vec<Copy>,
    choices: Choices,
    next_id: u32,
}

#[derive(Debug, Default)]
struct All {
    kept: Kept,
    /// Just deleted.
    leaving: Vec<Copy>,
    /// Counts the deletions: one after an undo has its full time again.
    deletions: u32,
}

impl All {
    fn shown(&self, locked: bool) -> Shown {
        Shown { copies: self.kept.copies.clone(), choices: self.kept.choices.clone(), deleted: self.leaving.len(), locked }
    }

    fn find(&self, id: u32) -> Option<&Copy> {
        self.kept.copies.iter().find(|copy| copy.id == id)
    }

    fn takes(&self, app: Option<&App>) -> bool {
        let is_skipped = |app: &App| {
            PASSWORD_MANAGERS.contains(&&*app.exe) || self.kept.choices.skipped.iter().any(|skipped| skipped.exe == app.exe)
        };
        self.kept.choices.keep && !app.is_some_and(is_skipped)
    }

    /// Puts it first and gives its id. The same thing copied before goes, and leaves its pin and its name.
    fn add(&mut self, new: &New, kind: Kind, app: Option<App>, now: u64) -> u32 {
        let copies = &mut self.kept.copies;
        let before = copies.iter().position(|copy| copy.same == new.same).map(|at| copies.remove(at));
        self.kept.next_id += 1;
        let (pinned, name) = before.map(|copy| (copy.pinned, copy.name)).unwrap_or_default();
        let copy = Copy {
            id: self.kept.next_id,
            kind,
            text: new.text.clone(),
            title: new.title.clone(),
            colour: new.colour,
            app,
            at: now,
            pinned,
            name,
            size: new.size,
            bytes: new.bytes,
            paths: new.paths.clone(),
            same: new.same.clone(),
        };
        copies.insert(0, copy);
        self.kept.next_id
    }

    /// Lets go of what is too old, and of the oldest when there are too many.
    fn expire(&mut self, now: u64) {
        let oldest = self.kept.choices.hours.map_or(0, |hours| now.saturating_sub(u64::from(hours) * HOUR));
        let mut free = 0;
        self.kept.copies.retain(|copy| {
            free += usize::from(!copy.pinned);
            copy.pinned || (copy.at >= oldest && free <= MOST)
        });
    }

    fn delete(&mut self, is: impl Fn(&Copy) -> bool) {
        let (leaving, staying): (Vec<_>, Vec<_>) = std::mem::take(&mut self.kept.copies).into_iter().partition(is);
        self.kept.copies = staying;
        if !leaving.is_empty() {
            self.leaving = leaving;
            self.deletions += 1;
        }
    }

    fn undo(&mut self) {
        // One that was copied again meanwhile is there already.
        let back = std::mem::take(&mut self.leaving);
        let copies = &mut self.kept.copies;
        copies.extend(back.into_iter().filter(|copy| !copies.iter().any(|known| known.same == copy.same)).collect::<Vec<_>>());
        copies.sort_by_key(|copy| std::cmp::Reverse(copy.at));
    }

    /// Files that could be pictures: kept before picture files counted as images, or not here at that time.
    fn files_alone(&self) -> Vec<(u32, PathBuf)> {
        let files = self.kept.copies.iter().filter(|copy| copy.kind == Kind::File);
        files.filter_map(|copy| if let [path] = &*copy.paths { Some((copy.id, path.clone())) } else { None }).collect()
    }

    /// The file turned out to be a picture. `false` when its copy is gone meanwhile.
    fn is_picture(&mut self, id: u32, size: (u32, u32)) -> bool {
        let copy = self.kept.copies.iter_mut().find(|copy| copy.id == id);
        copy.map(|copy| (copy.kind, copy.size) = (Kind::Image, Some(size))).is_some()
    }

    /// Takes in the list that was locked until now. What the user chose there holds, also for what was copied since.
    fn take_in(&mut self, before: Kept) {
        let (new, first) = (std::mem::replace(&mut self.kept, before), Choices::default());
        let choices = &mut self.kept.choices;
        if new.choices.keep != first.keep {
            choices.keep = new.choices.keep;
        }
        if new.choices.hours != first.hours {
            choices.hours = new.choices.hours;
        }
        for app in new.choices.skipped {
            if !choices.skipped.iter().any(|known| known.exe == app.exe) {
                choices.skipped.push(app);
            }
        }
        self.kept.next_id = new.next_id.max(self.kept.next_id);
        for mut copy in new.copies.into_iter().rev().filter(|copy| self.takes(copy.app.as_ref())).collect::<Vec<_>>() {
            if let Some(at) = self.kept.copies.iter().position(|known| known.same == copy.same) {
                let known = self.kept.copies.remove(at);
                copy.pinned |= known.pinned;
                if copy.name.is_empty() {
                    copy.name = known.name;
                }
            }
            self.kept.copies.insert(0, copy);
        }
    }

    /// The copies whose files are still needed.
    fn ids(&self) -> HashSet<u32> {
        self.kept.copies.iter().chain(&self.leaving).map(|copy| copy.id).collect()
    }

    fn act(&mut self, action: &Action, now: u64) {
        let copies = &mut self.kept.copies;
        match action {
            Action::Pin { id, pinned } => {
                if let Some(copy) = copies.iter_mut().find(|copy| copy.id == *id) {
                    copy.pinned = *pinned;
                }
            }
            Action::Name { id, name } => {
                if let Some(copy) = copies.iter_mut().find(|copy| copy.id == *id) {
                    copy.name = start_of(name.trim(), LONGEST_NAME).into();
                }
            }
            Action::Delete { id } => self.delete(|copy| copy.id == *id),
            Action::Clear => self.delete(|copy| !copy.pinned),
            Action::Undo => self.undo(),
            Action::Choose { choices } => {
                self.kept.choices = choices.clone();
                self.expire(now);
            }
            Action::Copy { .. } | Action::OpenLink { .. } | Action::ShowInFolder { .. } | Action::Look => {}
        }
    }
}

// --- The running app ---------------------------------------------------------------------

const FOLDER: &str = "clipboard";
const LIST: &str = "copies";
/// Where a picture lies as a file while it is dragged; see `drag`.
const DRAGGED: &str = "Knoll";

fn whole(id: u32) -> String {
    format!("{id}.whole")
}

fn small(id: u32) -> String {
    format!("{id}.small")
}

fn write(folder: &Path, name: &str, what: &[u8]) {
    if let Err(error) = files::replace_sealed(folder, name, what) {
        eprintln!("a copy could not be written: {error}");
    }
}

fn open(folder: &Path, name: &str) -> Option<Vec<u8>> {
    win32::unseal(&fs::read(folder.join(name)).ok()?)
}

/// The files of the copies, each with the id of its copy.
fn files_in(folder: &Path) -> impl Iterator<Item = (u32, PathBuf)> {
    let all = fs::read_dir(folder).into_iter().flatten().flatten();
    all.filter_map(|one| Some((one.file_name().to_str()?.split_once('.')?.0.parse().ok()?, one.path())))
}

/// The copies, and the list they are kept in.
fn load(folder: &Path) -> (Kept, List) {
    let (list, kept) = List::open(folder, LIST, |new, before| {
        let mut all = All { kept: new, ..All::default() };
        all.take_in(before);
        all.kept
    });
    (kept.unwrap_or_else(|| Kept { next_id: list.first_id(), ..Kept::default() }), list)
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64)
}

/// The copies of the running app.
pub struct Keeper {
    all: Mutex<All>,
    list: List,
    folder: PathBuf,
}

impl Keeper {
    pub fn new(folder: &Path) -> Self {
        let folder = folder.join(FOLDER);
        let (kept, list) = load(&folder);
        Self { all: Mutex::new(All { kept, ..All::default() }), list, folder }
    }

    pub fn shown(&self) -> Shown {
        self.all.lock().unwrap().shown(self.list.is_locked())
    }

    /// Changes the copies, keeps them in the file and tells the web side.
    fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut All) -> T) -> T {
        let mut all = self.all.lock().unwrap();
        let before = all.ids();
        let result = change(&mut all);
        self.write(&all.kept);
        let ids = all.ids();
        for gone in before.difference(&ids) {
            for name in [whole(*gone), small(*gone)] {
                let _ = fs::remove_file(self.folder.join(name));
            }
        }
        let _ = app.emit("island://clipboard", all.shown(self.list.is_locked()));
        result
    }

    fn write(&self, kept: &Kept) {
        if let Err(error) = self.list.write(kept) {
            eprintln!("the copies could not be written: {error}");
        }
    }

    /// Takes in a list that was locked at the start, if it is free now.
    fn catch_up(&self, app: &AppHandle) {
        if self.list.is_back() {
            // `change` writes it.
            self.change(app, |all| self.list.catch_up(|before| all.take_in(before)));
        }
    }

    /// Removes the files of copies that are gone. Not next to a list that could not be read: they may be its files.
    fn sweep(&self) {
        if self.list.is_lost() {
            return;
        }
        let all = self.all.lock().unwrap();
        let ids = all.ids();
        for (_, path) in files_in(&self.folder).filter(|(id, _)| !ids.contains(id)) {
            let _ = fs::remove_file(path);
        }
    }

    /// Shows the kept picture files as images.
    fn find_pictures(&self, app: &AppHandle) {
        let files = self.all.lock().unwrap().files_alone();
        let found: Vec<_> = files.into_iter().filter_map(|(id, path)| Some((id, picture_in(&path)?))).collect();
        if found.is_empty() {
            return;
        }
        self.change(app, |all| {
            for (id, picture) in &found {
                if all.is_picture(*id, (picture.width, picture.height)) {
                    write(&self.folder, &small(*id), &picture.bytes);
                }
            }
        });
    }

    /// Something was put on the clipboard.
    fn copied(&self, app: &AppHandle) {
        // The apps whose copies are not kept are in the list.
        self.catch_up(app);
        let from = win32::clipboard_app();
        if !self.all.lock().unwrap().takes(from.as_ref()) {
            return;
        }
        let Some(new) = win32::read_clipboard().and_then(read) else { return };
        let Some(kind) = new.kind.filter(|_| new.whole.as_ref().is_none_or(|whole| whole.len() <= LARGEST)) else { return };
        self.change(app, |all| {
            let id = all.add(&new, kind, from, now());
            for (name, bytes) in [(whole(id), &new.whole), (small(id), &new.small)] {
                if let Some(bytes) = bytes {
                    write(&self.folder, &name, bytes);
                }
            }
            all.expire(now());
        });
        trace::mark("copied", format_args!("{kind:?}"));
    }

    pub fn act(&self, app: &AppHandle, action: &Action) {
        let find = |id: u32| self.all.lock().unwrap().find(id).cloned();
        match action {
            Action::Look => self.catch_up(app),
            Action::Copy { text } => {
                if let Err(error) = win32::copy(text) {
                    eprintln!("a text could not be copied: {error}");
                }
            }
            Action::OpenLink { id } => {
                if let Some(copy) = find(*id).filter(|copy| is_link(&copy.text)) {
                    win32::open_address(&copy.text);
                }
            }
            Action::ShowInFolder { id } => {
                if let Some(path) = find(*id).and_then(|copy| copy.paths.into_iter().next()) {
                    win32::show_in_folder(&path);
                }
            }
            _ => {
                let (before, after) = self.change(app, |all| {
                    let before = all.deletions;
                    all.act(action, now());
                    (before, all.deletions)
                });
                if after > before {
                    let app = app.clone();
                    thread::spawn(move || {
                        thread::sleep(UNDO);
                        app.state::<Self>().let_go(&app, after);
                    });
                }
            }
        }
    }

    /// The time to bring back what was deleted is over.
    fn let_go(&self, app: &AppHandle, deletion: u32) {
        let is_due = |all: &All| all.deletions == deletion && !all.leaving.is_empty();
        if is_due(&self.all.lock().unwrap()) {
            self.change(app, |all| {
                if is_due(all) {
                    all.leaving.clear();
                }
            });
        }
    }

    /// The small picture of a copy, or the whole one.
    pub fn picture(&self, id: u32, large: bool) -> Option<Vec<u8>> {
        if !large {
            return open(&self.folder, &small(id));
        }
        let path = self.all.lock().unwrap().find(id)?.paths.first().cloned();
        match path {
            Some(path) => win32::png_of(&fs::read(path).ok()?, None).ok().map(|picture| picture.bytes),
            None => open(&self.folder, &whole(id)),
        }
    }

    /// Those whose files are no longer where they were.
    pub fn missing(&self) -> Vec<u32> {
        let copies = self.all.lock().unwrap().kept.copies.clone();
        copies.iter().filter(|copy| copy.paths.iter().any(|path| !path.exists())).map(|copy| copy.id).collect()
    }

    /// How many pages the PDF file of a copy has.
    pub fn pages(&self, id: u32) -> Option<u32> {
        let paths = self.all.lock().unwrap().find(id)?.paths.clone();
        let [path] = &*paths else { return None };
        let is_pdf = path.extension().is_some_and(|ending| ending.eq_ignore_ascii_case("pdf"));
        if is_pdf && is_here(path) { win32::pages_of(path) } else { None }
    }

    /// A copy as other apps take it; `None` when it, or a file of it, is no longer there.
    pub fn shapes(&self, id: u32, plain: bool) -> Option<Shapes> {
        let copy = self.all.lock().unwrap().find(id)?.clone();
        if !copy.paths.is_empty() {
            return copy.paths.iter().all(|path| path.exists()).then(|| vec![(Format::Files, formats::write_files(&copy.paths))]);
        }
        match copy.kind {
            Kind::Image => {
                let png = self.picture(id, true)?;
                let bitmap = win32::bmp_of(&png).ok().and_then(|bmp| formats::bitmap_of(&bmp.bytes));
                let bitmap = bitmap.map(|bitmap| (Format::Bitmap, bitmap));
                Some([(Format::Png, png)].into_iter().chain(bitmap).collect())
            }
            Kind::File => None,
            Kind::Text | Kind::Link | Kind::Colour => {
                let whole = open(&self.folder, &whole(id)).and_then(|text| serde_json::from_slice(&text).ok());
                let Whole { text, html, rtf } = whole.unwrap_or(Whole { text: copy.text, ..Whole::default() });
                let rich = [(Format::Html, html), (Format::Rtf, rtf)].into_iter().filter(|_| !plain);
                let rich = rich.filter_map(|(format, text)| Some((format, text?.into_bytes().into_iter().chain([0]).collect())));
                Some([(Format::Text, formats::write_text(&text))].into_iter().chain(rich).collect())
            }
        }
    }

    /// The same for dragging. A picture is also a file then, because a folder or a chat takes nothing else; it lies
    /// unsealed in the temporary folder until the next drag or the next start.
    pub fn dragged(&self, id: u32) -> Option<Shapes> {
        let mut shapes = self.shapes(id, false)?;
        forget_dragged();
        if let Some((_, png)) = shapes.iter().find(|(format, _)| *format == Format::Png) {
            let folder = std::env::temp_dir().join(DRAGGED);
            let name = format!("{id}.png");
            if files::replace(&folder, &name, png).is_ok() {
                shapes.insert(0, (Format::Files, formats::write_files(&[folder.join(name)])));
            }
        }
        Some(shapes)
    }
}

fn forget_dragged() {
    let _ = fs::remove_dir_all(std::env::temp_dir().join(DRAGGED));
}

/// Follows the clipboard until the app ends.
pub fn follow(app: &AppHandle) {
    let keeper = app.state::<Keeper>();
    win32::follow_clipboard(|| keeper.copied(app));
}

/// Lets go of old copies from time to time, also when nothing is copied.
pub fn tidy(app: &AppHandle) {
    forget_dragged();
    let keeper = app.state::<Keeper>();
    keeper.sweep();
    keeper.find_pictures(app);
    loop {
        let is_due = {
            let mut all = keeper.all.lock().unwrap();
            let before = all.kept.copies.clone();
            all.expire(now());
            let is_due = all.kept.copies.len() < before.len();
            // `change` does it again, and removes the files too.
            all.kept.copies = before;
            is_due
        };
        if is_due {
            keeper.change(app, |all| all.expire(now()));
        }
        thread::sleep(LOOK_EVERY);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(text: &str) -> New {
        read(Clip::Text { text: text.into(), html: None, rtf: None }).unwrap()
    }

    fn all(texts: &[&str]) -> All {
        let mut all = All::default();
        for (at, one) in texts.iter().enumerate() {
            all.add(&text(one), Kind::Text, None, at as u64);
        }
        all
    }

    fn texts(all: &All) -> Vec<&str> {
        all.kept.copies.iter().map(|copy| &*copy.text).collect()
    }

    fn app(exe: &str) -> App {
        App { exe: exe.into(), name: exe.into() }
    }

    #[test]
    fn a_text_is_a_link_a_colour_or_a_text() {
        let kind = |of: &str| text(of).kind.unwrap();
        assert_eq!(kind(" https://github.com/tauri-apps/tauri\n"), Kind::Link);
        assert_eq!(text(" https://github.com \n").text, "https://github.com");
        assert_eq!(kind("see https://github.com"), Kind::Text);
        assert_eq!(kind("https://a.b\" & calc"), Kind::Text);
        assert_eq!(kind("https://"), Kind::Text);
        assert_eq!(kind("file:///C:/Windows"), Kind::Text);
        assert_eq!(kind("#3FD9C8"), Kind::Colour);
        assert_eq!(kind("npm run tauri dev"), Kind::Text);
    }

    #[test]
    fn a_colour_in_each_of_its_ways() {
        let teal = Some([63, 217, 200]);
        for one in ["#3FD9C8", "#3fd9c8ff", "rgb(63, 217, 200)", "rgba(63,217,200,0.5)", "rgb(63 217 200 / 50%)"] {
            assert_eq!(colour_of(one), teal, "{one}");
        }
        assert_eq!(colour_of("hsl(0, 100%, 50%)"), Some([255, 0, 0]));
        assert_eq!(colour_of("hsl(120deg 100% 25%)"), Some([0, 128, 0]));
        assert_eq!(colour_of("#fa0"), Some([255, 170, 0]));
        for one in ["#123", "#1234", "#12345", "#ggg", "#şş", "rgb(1,2)", "rgb(300,0,0)", "hsl(0,1,1)", "f(1,2,3)", "", "#"] {
            assert_eq!(colour_of(one), None, "{one}");
        }
    }

    #[test]
    fn only_what_the_list_lacks_goes_into_a_file() {
        assert!(text("short").whole.is_none());
        let long = "ş".repeat(SHOWN + 1);
        let new = text(&long);
        assert_eq!(new.text.chars().count(), SHOWN);
        assert_eq!(serde_json::from_slice::<Whole>(&new.whole.unwrap()).unwrap().text, long);
        let rich = read(Clip::Text { text: "a".into(), html: Some("<b>a</b>".into()), rtf: None }).unwrap();
        assert!(rich.whole.is_some());
        // The same words with and without a format are the same copy.
        assert_eq!(rich.same, text("a").same);
    }

    #[test]
    fn a_link_shows_its_words() {
        let html = Some(r#"<a href="https://a.b">Tauri</a>"#.to_string());
        assert_eq!(read(Clip::Text { text: "https://a.b".into(), html, rtf: None }).unwrap().title.as_deref(), Some("Tauri"));
        let html = Some(r#"<a href="https://a.b">https://a.b</a>"#.to_string());
        assert_eq!(read(Clip::Text { text: "https://a.b".into(), html, rtf: None }).unwrap().title, None);
    }

    #[test]
    fn copied_again_it_comes_first_with_its_pin_and_name() {
        let mut all = all(&["one", "two"]);
        let id = all.kept.copies[1].id;
        all.act(&Action::Pin { id, pinned: true }, 5);
        all.act(&Action::Name { id, name: "  IBAN ".into() }, 5);
        let new = all.add(&text("one"), Kind::Text, None, 9);
        assert_eq!(texts(&all), ["one", "two"]);
        let copy = all.find(new).unwrap();
        assert_eq!((copy.pinned, &*copy.name, copy.at), (true, "IBAN", 9));
        assert_ne!(new, id);
    }

    #[test]
    fn old_copies_go_but_not_the_pinned_ones() {
        let mut all = all(&["old", "pinned", "new"]);
        all.kept.copies[1].pinned = true;
        all.kept.copies[0].at = 24 * HOUR;
        all.expire(24 * HOUR + 5);
        assert_eq!(texts(&all), ["new", "pinned"]);
        all.act(&Action::Choose { choices: Choices { hours: None, ..Choices::default() } }, 1000 * HOUR);
        assert_eq!(texts(&all), ["new", "pinned"]);
        all.act(&Action::Choose { choices: Choices { hours: Some(3), ..Choices::default() } }, 27 * HOUR);
        assert_eq!(texts(&all), ["new", "pinned"]);
        all.expire(27 * HOUR + 1);
        assert_eq!(texts(&all), ["pinned"]);
    }

    #[test]
    fn a_time_chosen_in_days_still_holds() {
        let hours = |written: &str| serde_json::from_str::<Choices>(written).unwrap().hours;
        assert_eq!(hours(r#"{"keep":true,"days":7,"skipped":[]}"#), Some(7 * 24));
        assert_eq!(hours(r#"{"days":null}"#), None);
        assert_eq!(hours(r#"{"hours":null}"#), None);
        assert_eq!(hours("{}"), Some(24));
        let choices = Choices { hours: Some(6), skipped: vec![app("bank.exe")], keep: false };
        assert_eq!(serde_json::from_str::<Choices>(&serde_json::to_string(&choices).unwrap()).unwrap(), choices);
    }

    #[test]
    fn there_are_only_so_many() {
        let mut all = All::default();
        for at in 0..MOST + 3 {
            all.add(&text(&format!("{at}")), Kind::Text, None, at as u64);
        }
        all.kept.copies.last_mut().unwrap().pinned = true;
        all.expire(0);
        assert_eq!(all.kept.copies.len(), MOST + 1);
        assert_eq!(all.kept.copies.last().unwrap().text, "0");
        assert_eq!(all.kept.copies[MOST - 1].text, "3");
    }

    #[test]
    fn what_was_deleted_comes_back_to_its_place() {
        let mut all = all(&["one", "two", "three"]);
        let id = all.kept.copies[1].id;
        all.act(&Action::Delete { id }, 5);
        assert_eq!((texts(&all), all.leaving.len()), (vec!["three", "one"], 1));
        assert!(all.ids().contains(&id));
        all.act(&Action::Undo, 5);
        assert_eq!((texts(&all), all.leaving.len()), (vec!["three", "two", "one"], 0));

        all.act(&Action::Pin { id, pinned: true }, 5);
        all.act(&Action::Clear, 5);
        assert_eq!((texts(&all), all.leaving.len()), (vec!["two"], 2));
        all.add(&text("one"), Kind::Text, None, 9);
        all.act(&Action::Undo, 9);
        assert_eq!(texts(&all), ["one", "three", "two"]);
    }

    #[test]
    fn passwords_and_skipped_apps_are_not_taken() {
        let mut all = All::default();
        assert!(all.takes(None) && all.takes(Some(&app("bank.exe"))));
        assert!(!all.takes(Some(&app("keepassxc.exe"))));
        all.kept.choices.skipped.push(app("bank.exe"));
        assert!(!all.takes(Some(&app("bank.exe"))));
        all.kept.choices.keep = false;
        assert!(!all.takes(None));
    }

    #[test]
    fn files_have_their_names_and_no_size_when_one_is_gone() {
        let new = read(Clip::Files(vec![r"Z:\none\a.pdf".into(), r"Z:\none\b".into()])).unwrap();
        assert_eq!((&*new.text, new.bytes), ("a.pdf\nb", None));
    }

    /// A place with copies of the ids 7 and 8, whose list only has the first; gone at its end.
    struct Disk(PathBuf);

    impl Disk {
        fn new(name: &str) -> Self {
            let place = std::env::temp_dir().join(format!("knoll-{}-copies-{name}", std::process::id()));
            let _ = fs::remove_dir_all(&place);
            let mut kept = all(&["geheim"]).kept;
            (kept.copies[0].id, kept.next_id) = (7, 8);
            let folder = place.join(FOLDER);
            for id in [7, 8] {
                write(&folder, &whole(id), b"geheim");
            }
            load(&folder).1.write(&kept).unwrap();
            Self(place)
        }

        fn path(&self, name: &str) -> PathBuf {
            self.0.join(FOLDER).join(name)
        }

        /// Starts as the app does: the texts, the last id, and which of the two files are still there.
        fn start(&self) -> (Vec<String>, u32, [bool; 2]) {
            let keeper = Keeper::new(&self.0);
            keeper.sweep();
            let all = keeper.all.lock().unwrap();
            let texts = all.kept.copies.iter().map(|copy| copy.text.clone()).collect();
            (texts, all.kept.next_id, [7, 8].map(|id| self.path(&whole(id)).exists()))
        }
    }

    impl Drop for Disk {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn copies_are_sealed_and_open_again() {
        let place = Disk::new("sealed");
        for name in [LIST.to_string(), whole(7)] {
            assert!(!String::from_utf8_lossy(&fs::read(place.path(&name)).unwrap()).contains("geheim"));
        }
        assert_eq!(open(&place.0.join(FOLDER), &whole(7)).unwrap(), b"geheim");
        // The file of no copy goes at the start.
        assert_eq!(place.start(), (vec!["geheim".into()], 8, [true, false]));
    }

    #[test]
    fn a_broken_list_is_set_aside_and_its_files_stay() {
        let place = Disk::new("broken");
        fs::write(place.path(LIST), "oops").unwrap();
        // Also at the start after that, when no new list was written.
        for _ in 0..2 {
            let (texts, last, files) = place.start();
            assert!(texts.is_empty() && last > 1_700_000_000 && files == [true, true]);
            assert!(!place.path(LIST).exists());
        }
    }

    #[test]
    fn a_locked_list_and_its_files_stay() {
        let place = Disk::new("locked");
        let locked = files::lock(&place.path(LIST));
        let (texts, last, files) = place.start();
        assert!(texts.is_empty() && last > 1_700_000_000 && files == [true, true]);
        drop(locked);
        assert_eq!(place.start(), (vec!["geheim".into()], 8, [true, false]));
    }

    #[test]
    fn what_was_copied_while_the_list_was_locked_joins_it() {
        let mut before = all(&["one", "two", "three"]).kept;
        (before.copies[1].pinned, before.copies[1].name) = (true, "IBAN".into());
        before.choices = Choices { hours: Some(72), skipped: vec![app("bank.exe")], ..Choices::default() };
        let mut now = All { kept: Kept { next_id: 1000, ..Kept::default() }, ..All::default() };
        now.add(&text("secret"), Kind::Text, Some(app("bank.exe")), 10);
        now.add(&text("four"), Kind::Text, None, 11);
        now.add(&text("two"), Kind::Text, None, 12);
        now.act(&Action::Choose { choices: Choices { skipped: vec![app("chat.exe")], ..Choices::default() } }, 12);
        now.take_in(before);
        assert_eq!(texts(&now), ["two", "four", "three", "one"]);
        let two = &now.kept.copies[0];
        assert_eq!((two.id, two.pinned, &*two.name, now.kept.next_id), (1003, true, "IBAN", 1003));
        assert_eq!(now.kept.choices, Choices { hours: Some(72), skipped: vec![app("bank.exe"), app("chat.exe")], ..Choices::default() });

        // The user had turned it off.
        let mut now = all(&["one"]);
        now.take_in(Kept { choices: Choices { keep: false, ..Choices::default() }, ..Kept::default() });
        assert!(now.kept.copies.is_empty() && !now.kept.choices.keep);
    }

    #[test]
    fn a_picture_file_is_a_picture() {
        let folder = std::env::temp_dir().join(format!("knoll-{}-picture", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let mut bitmap = Vec::new();
        for number in [40u32, 4, 2, 1 | 24 << 16, 0, 0, 0, 0, 0, 0] {
            bitmap.extend(number.to_le_bytes());
        }
        bitmap.resize(40 + 4 * 3 * 2, 200);
        let (picture, broken) = (folder.join("Kar.BMP"), folder.join("kar.jpg"));
        fs::write(&picture, formats::bmp_of(&bitmap).unwrap()).unwrap();
        fs::write(&broken, "no picture").unwrap();

        let new = read(Clip::Files(vec![picture.clone()])).unwrap();
        assert_eq!((new.kind, &*new.text, new.size), (Some(Kind::Image), "Kar.BMP", Some((4, 2))));
        assert!(new.small.is_some() && new.whole.is_none() && new.paths == [picture.clone()]);

        // One that was kept as a file.
        let mut all = All::default();
        let id = all.add(&new, Kind::File, None, 1);
        assert_eq!(all.files_alone(), [(id, picture.clone())]);
        assert!(all.is_picture(id, (4, 2)) && !all.is_picture(id + 1, (4, 2)));
        assert_eq!(all.find(id).unwrap().kind, Kind::Image);
        assert!(all.files_alone().is_empty());
        assert_eq!(read(Clip::Files(vec![broken.clone()])).unwrap().kind, Some(Kind::File));
        assert_eq!(read(Clip::Files(vec![picture, broken])).unwrap().kind, Some(Kind::File));
        fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_picture_becomes_a_png_and_a_small_one() {
        // 800 × 2 pixels of 24 bits.
        let mut bitmap = Vec::new();
        for number in [40u32, 800, 2, 1 | 24 << 16, 0, 0, 0, 0, 0, 0] {
            bitmap.extend(number.to_le_bytes());
        }
        bitmap.resize(40 + 800 * 3 * 2, 200);
        let new = read(Clip::Picture(formats::bmp_of(&bitmap).unwrap())).unwrap();
        assert_eq!(new.size, Some((800, 2)));
        assert!(new.whole.unwrap().starts_with(b"\x89PNG"));
        let small = win32::bmp_of(&new.small.unwrap()).unwrap();
        assert_eq!(small.width, SMALL);
        assert!(small.bytes.starts_with(b"BM"));
        assert!(read(Clip::Picture(b"no picture".to_vec())).is_none());
    }
}
