//! What the user has put down on the shelf, until it is carried on. Kept here and not by the tab, because copying a large
//! file goes on while the island is closed.
//!
//! The shelf has a copy of its own of every file, so that it still has it when the original is gone; the original is never
//! touched. The list is sealed for this user of Windows, as the copies of the clipboard are. The files are not: other apps
//! open them. See docs/tabs/shelf.md.

use std::collections::HashSet;
use std::fs::File;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use std::{fs, thread};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use zip::write::{SimpleFileOptions, ZipWriter};

use crate::calendar::date_of;
use crate::clipboard::is_link;
use crate::files::List;
use crate::formats::{self, Format, Shapes};
use crate::notes::{file_name, may_open};
use crate::{trace, win32};

const DAY: u64 = 24 * 60 * 60 * 1000;
const MOST: usize = 100;
/// In bytes, of one thing on the shelf; a folder counts with everything in it.
const LARGEST: u64 = 2 * 1024 * 1024 * 1024;
/// Of everything on it.
const ROOM: u64 = 5 * 1024 * 1024 * 1024;
/// Letters; a longer text becomes a file.
const LONGEST_TEXT: usize = 100_000;
const LONGEST_NAME: usize = 80;
/// What left the shelf can be brought back for so long, as in the clipboard.
const UNDO: Duration = Duration::from_secs(5);
/// Its files stay so long: an app may read what was dropped into it only later.
const FILES_STAY: u64 = DAY;
/// Something nobody touched leaves after this, if the user wants that.
const OLD: u64 = 7 * DAY;
/// How often old things are looked for.
const LOOK_EVERY: Duration = Duration::from_secs(10 * 60);
/// How often the web side is told how far a copy is.
const TELL_EVERY: Duration = Duration::from_millis(150);

/// The name of a dragged picture that has none.
pub const PICTURE: &str = "image.png";

/// What was let go over the island.
#[derive(Debug, PartialEq)]
pub enum Load {
    Files(Vec<PathBuf>),
    /// Files that lie nowhere yet, such as a picture from a web page: their names and contents.
    Made(Vec<(String, Vec<u8>)>),
    Link { address: String, title: Option<String> },
    Text(String),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    File,
    Folder,
    Link,
    Text,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Item {
    /// Later ones are higher.
    id: u32,
    kind: Kind,
    /// Of the file, the site of a link, or the first line of a text.
    name: String,
    /// An address or a text; empty for a file.
    whole: String,
    bytes: u64,
    /// The folder the original was in.
    from: Option<PathBuf>,
    /// In milliseconds since the Unix epoch.
    touched: u64,
    /// How much of it is copied, in percent; `None` once it is all there.
    #[serde(skip)]
    copying: Option<u8>,
}

/// Something that left the shelf, whose files stay a while.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Gone {
    item: Item,
    at: u64,
}

/// The tab's settings.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Choices {
    /// The island opens for something dragged onto it.
    open: bool,
    /// What was dragged out leaves the shelf.
    leave: bool,
    /// So does what nobody touched for a week.
    old: bool,
}

impl Default for Choices {
    fn default() -> Self {
        Self { open: true, leave: true, old: false }
    }
}

/// What the user does in the tab.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    Remove { ids: Vec<u32> },
    Clear,
    Undo,
    /// In its own app; a text goes on the clipboard instead.
    Open { id: u32 },
    ShowInFolder { id: u32 },
    Copy { id: u32 },
    Choose { choices: Choices },
    /// Whether a list that was locked can be read now.
    Look,
}

/// The same as in src/shelf/state.ts.
#[derive(Clone, Debug, Serialize)]
struct ShownItem {
    id: u32,
    kind: Kind,
    name: String,
    bytes: u64,
    /// Of a text.
    words: usize,
    /// The name of the folder the original was in.
    from: Option<String>,
    copying: Option<u8>,
}

/// Sent to the web side as `island://shelf`; the same as in src/shelf/state.ts.
#[derive(Clone, Debug, Serialize)]
pub struct Shown {
    items: Vec<ShownItem>,
    choices: Choices,
    /// How many just left and can be brought back.
    left: usize,
    /// Another program has the list open: only what was put here since the start is shown.
    locked: bool,
}

/// Why something was not put on the shelf.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Why {
    TooLarge,
    NoRoom,
    TooMany,
    /// It could not be read, or its copy not written.
    Failed,
}

/// The first thing that was not taken.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Refused {
    name: String,
    why: Why,
}

/// Sent to the web side as `island://event`; the same as in src/events/catalogue.ts.
#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
enum Event {
    Shelved { count: usize, bytes: u64 },
}

// --- The rules ---------------------------------------------------------------------------

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    /// The newest first.
    items: Vec<Item>,
    gone: Vec<Gone>,
    choices: Choices,
    next_id: u32,
}

#[derive(Debug, Default)]
struct All {
    kept: Kept,
    /// Those of `gone` that can be brought back.
    leaving: Vec<u32>,
    /// Counts the removals: one after an undo has its full time again.
    removals: u32,
}

fn start_of(text: &str, letters: usize) -> &str {
    text.char_indices().nth(letters).map_or(text, |(at, _)| &text[..at])
}

/// The site of an address: "figma.com".
fn site_of(address: &str) -> &str {
    let rest = address.split_once("://").map_or(address, |(_, rest)| rest);
    let site = rest.split(['/', '?', '#']).next().unwrap_or(rest);
    site.strip_prefix("www.").unwrap_or(site)
}

fn title_of(text: &str) -> String {
    let line = text.lines().map(str::trim).find(|line| !line.is_empty()).unwrap_or_default();
    start_of(line, LONGEST_NAME).trim_end().into()
}

/// The name, or the name with a number when it is taken: "rapor (2).pdf". Windows does not tell capitals apart.
fn free_name(name: &str, is_taken: impl Fn(&str) -> bool) -> String {
    if !is_taken(&name.to_lowercase()) {
        return name.into();
    }
    let (stem, ending) = name.rsplit_once('.').filter(|(stem, _)| !stem.is_empty()).map_or((name, String::new()), |(stem, ending)| (stem, format!(".{ending}")));
    let mut names = (2..).map(|number| format!("{stem} ({number}){ending}"));
    names.find(|name| !is_taken(&name.to_lowercase())).unwrap_or_default()
}

/// A file that opens an address.
fn link_file(name: &str, address: &str) -> (String, String) {
    (format!("{name}.url"), format!("[InternetShortcut]\r\nURL={address}\r\n"))
}

impl Item {
    fn is_file(&self) -> bool {
        matches!(self.kind, Kind::File | Kind::Folder)
    }

    /// What a text or a link is as a file.
    fn as_file(&self) -> (String, String) {
        let name = file_name(&self.name);
        match self.kind {
            Kind::Link => link_file(&name, &self.whole),
            _ => (format!("{name}.txt"), self.whole.clone()),
        }
    }
}

impl Kept {
    /// As it is written: what is still being copied would be half there at the next start.
    fn whole(&self) -> Self {
        let mut kept = self.clone();
        kept.items.retain(|item| item.copying.is_none());
        kept
    }

    fn ids(&self) -> HashSet<u32> {
        self.items.iter().chain(self.gone.iter().map(|gone| &gone.item)).map(|item| item.id).collect()
    }
}

impl All {
    fn shown(&self, locked: bool) -> Shown {
        let show = |item: &Item| ShownItem {
            id: item.id,
            kind: item.kind,
            name: item.name.clone(),
            bytes: item.bytes,
            words: if item.kind == Kind::Text { item.whole.split_whitespace().count() } else { 0 },
            from: item.from.as_ref().map(|from| from.file_name().unwrap_or(from.as_os_str()).to_string_lossy().into_owned()),
            copying: item.copying,
        };
        Shown { items: self.kept.items.iter().map(show).collect(), choices: self.kept.choices.clone(), left: self.leaving.len(), locked }
    }

    fn find(&mut self, id: u32) -> Option<&mut Item> {
        self.kept.items.iter_mut().find(|item| item.id == id)
    }

    /// Whether so many bytes more may lie here; `instead` leaves its place to them.
    fn fits(&self, bytes: u64, instead: Option<u32>) -> Result<(), Why> {
        let others = self.kept.items.iter().filter(|item| Some(item.id) != instead);
        let (count, full) = others.fold((0, 0), |(count, full), item| (count + 1, full + item.bytes));
        if bytes > LARGEST {
            Err(Why::TooLarge)
        } else if count >= MOST {
            Err(Why::TooMany)
        } else if full + bytes > ROOM {
            Err(Why::NoRoom)
        } else {
            Ok(())
        }
    }

    /// Puts it first and gives its id; its own id does not count.
    fn add(&mut self, item: Item) -> Result<u32, Why> {
        self.fits(item.bytes, None)?;
        self.kept.next_id += 1;
        self.kept.items.insert(0, Item { id: self.kept.next_id, ..item });
        Ok(self.kept.next_id)
    }

    fn remove(&mut self, now: u64, is: impl Fn(&Item) -> bool) {
        let (leaving, staying): (Vec<_>, Vec<_>) = std::mem::take(&mut self.kept.items).into_iter().partition(is);
        self.kept.items = staying;
        // One that is still being copied has nothing to come back to; its copying ends by itself.
        let leaving: Vec<_> = leaving.into_iter().filter(|item| item.copying.is_none()).collect();
        if !leaving.is_empty() {
            self.leaving = leaving.iter().map(|item| item.id).collect();
            self.removals += 1;
            self.kept.gone.extend(leaving.into_iter().map(|item| Gone { item, at: now }));
        }
    }

    fn undo(&mut self, now: u64) {
        let ids = std::mem::take(&mut self.leaving);
        let back = self.kept.gone.extract_if(.., |gone| ids.contains(&gone.item.id));
        self.kept.items.extend(back.map(|gone| Item { touched: now, ..gone.item }));
        self.kept.items.sort_by_key(|item| std::cmp::Reverse(item.id));
    }

    /// Takes in the list that was locked until now. What was put down since comes first.
    fn take_in(&mut self, mut before: Kept) {
        // It may have been taken in already; see `List::open`.
        let known = self.kept.ids();
        before.items.retain(|item| !known.contains(&item.id));
        before.gone.retain(|gone| !known.contains(&gone.item.id));
        let (new, first) = (std::mem::replace(&mut self.kept, before), Choices::default());
        let choices = &mut self.kept.choices;
        for (choice, new, first) in [
            (&mut choices.open, new.choices.open, first.open),
            (&mut choices.leave, new.choices.leave, first.leave),
            (&mut choices.old, new.choices.old, first.old),
        ] {
            if new != first {
                *choice = new;
            }
        }
        self.kept.items.splice(0..0, new.items);
        self.kept.gone.extend(new.gone);
        self.kept.next_id = new.next_id.max(self.kept.next_id);
    }

    fn touch(&mut self, ids: &[u32], now: u64) {
        for item in self.kept.items.iter_mut().filter(|item| ids.contains(&item.id)) {
            item.touched = now;
        }
    }

    /// Lets go of old things, and of the files of those that left long ago.
    fn expire(&mut self, now: u64) {
        let is_over = |since: u64, time: u64| now.saturating_sub(since) >= time;
        self.kept.gone.retain(|gone| !is_over(gone.at, FILES_STAY));
        if self.kept.choices.old {
            let is_old = |item: &mut Item| item.copying.is_none() && is_over(item.touched, OLD);
            let old: Vec<_> = self.kept.items.extract_if(.., is_old).collect();
            self.kept.gone.extend(old.into_iter().map(|item| Gone { item, at: now }));
        }
    }
}

// --- Files -------------------------------------------------------------------------------

/// A file or a folder with everything in it.
#[derive(Debug, Default)]
struct Tree {
    bytes: u64,
    /// The path within it, empty for itself; whether it is a folder.
    parts: Vec<(PathBuf, bool)>,
}

impl Tree {
    /// Without what only leads elsewhere, which could go round in a circle.
    fn read(path: &Path) -> Result<Self, Why> {
        let mut tree = Self::default();
        let about = fs::metadata(path).map_err(|_| Why::Failed)?;
        tree.parts.push((PathBuf::new(), about.is_dir()));
        if !about.is_dir() {
            tree.bytes = about.len();
            return if tree.bytes > LARGEST { Err(Why::TooLarge) } else { Ok(tree) };
        }
        let mut folders = vec![PathBuf::new()];
        while let Some(folder) = folders.pop() {
            for part in fs::read_dir(path.join(&folder)).map_err(|_| Why::Failed)? {
                let part = part.map_err(|_| Why::Failed)?;
                let (kind, within) = (part.file_type().map_err(|_| Why::Failed)?, folder.join(part.file_name()));
                if kind.is_dir() {
                    folders.push(within.clone());
                } else if kind.is_file() {
                    tree.bytes += part.metadata().map_err(|_| Why::Failed)?.len();
                    if tree.bytes > LARGEST {
                        return Err(Why::TooLarge);
                    }
                } else {
                    continue;
                }
                tree.parts.push((within, kind.is_dir()));
            }
        }
        Ok(tree)
    }
}

/// `path` itself for its empty part: `join` would put a slash behind the name of a file.
fn within(path: &Path, part: &Path) -> PathBuf {
    if part.as_os_str().is_empty() { path.into() } else { path.join(part) }
}

/// Copies it as Windows does, with the mark that a file came from the internet. `done` is told of each new part of it, in
/// bytes, and stops it with `false`.
fn copy_tree(tree: &Tree, from: &Path, to: &Path, done: &mut dyn FnMut(u64) -> bool) -> io::Result<()> {
    for (part, is_folder) in &tree.parts {
        let (from, to) = (within(from, part), within(to, part));
        if *is_folder {
            fs::create_dir_all(to)?;
            continue;
        }
        let mut before = 0;
        win32::copy_file(&from, &to, &mut |now| done(now - std::mem::replace(&mut before, now)))?;
        // It must be possible to delete it later.
        let mut rights = fs::metadata(&to)?.permissions();
        if rights.readonly() {
            #[allow(clippy::permissions_set_readonly_false, reason = "on Windows this is only the mark of the file")]
            rights.set_readonly(false);
            fs::set_permissions(&to, rights)?;
        }
    }
    Ok(())
}

/// One thing that goes into a zip, under this name.
enum Part {
    File(PathBuf, Tree),
    Text(String),
}

/// When a file was changed, by the clock on the wall here.
fn changed(path: &Path) -> Option<zip::DateTime> {
    let ago = fs::metadata(path).ok()?.modified().ok()?.elapsed().ok()?.as_secs() / 60;
    let minutes = win32::local_minutes() - ago as i64;
    let (year, month, day) = date_of(minutes.div_euclid(24 * 60));
    let minute = minutes.rem_euclid(24 * 60);
    zip::DateTime::from_date_and_time(year.try_into().ok()?, month.try_into().ok()?, day.try_into().ok()?, (minute / 60) as u8, (minute % 60) as u8, 0).ok()
}

fn write_zip(to: &Path, parts: &[(String, Part)], done: &mut dyn FnMut(u64) -> bool) -> io::Result<()> {
    let mut zip = ZipWriter::new(File::create(to)?);
    let plain = SimpleFileOptions::default();
    let mut piece = vec![0; 1024 * 1024];
    for (name, part) in parts {
        let (path, tree) = match part {
            Part::Text(text) => {
                zip.start_file(name, plain)?;
                zip.write_all(text.as_bytes())?;
                continue;
            }
            Part::File(path, tree) => (path, tree),
        };
        for (part, is_folder) in &tree.parts {
            let inside = part.iter().fold(name.clone(), |all, one| format!("{all}/{}", one.to_string_lossy()));
            if *is_folder {
                zip.add_directory(inside, plain)?;
                continue;
            }
            let path = within(path, part);
            zip.start_file(inside, changed(&path).map_or(plain, |at| plain.last_modified_time(at)))?;
            let mut file = File::open(path)?;
            loop {
                let read = file.read(&mut piece)?;
                if read == 0 {
                    break;
                }
                zip.write_all(&piece[..read])?;
                if !done(read as u64) {
                    return Err(io::ErrorKind::Interrupted.into());
                }
            }
        }
    }
    zip.finish()?;
    Ok(())
}

/// A place in the folder for a file of this name.
fn free_place(folder: &Path, name: &str) -> PathBuf {
    folder.join(free_name(name, |name| folder.join(name).exists()))
}

/// What was let go over the island as files, for a program that takes only those. What is no file yet is made in `folder`,
/// and a folder becomes a zip there. `done` is told of each part of a zip, in bytes, and stops it with `false`.
pub fn pack(load: Load, folder: &Path, done: &mut dyn FnMut(u64) -> bool) -> io::Result<Vec<PathBuf>> {
    let make = |name: &str, contents: &[u8]| {
        let path = free_place(folder, &file_name(name));
        fs::create_dir_all(folder)?;
        fs::write(&path, contents).map(|()| path)
    };
    match load {
        Load::Files(paths) => paths
            .into_iter()
            .map(|path| {
                if !fs::metadata(&path)?.is_dir() {
                    return Ok(path);
                }
                let name = path.file_name().ok_or(io::ErrorKind::InvalidInput)?.to_string_lossy().into_owned();
                let tree = Tree::read(&path).map_err(|why| io::Error::other(format!("{why:?}")))?;
                let zip = free_place(folder, &format!("{name}.zip"));
                fs::create_dir_all(folder)?;
                write_zip(&zip, &[(name, Part::File(path, tree))], done).map(|()| zip)
            })
            .collect(),
        Load::Made(files) => files.iter().map(|(name, contents)| make(name, contents)).collect(),
        Load::Link { address, .. } => {
            let (name, text) = link_file(site_of(&address), &address);
            Ok(vec![make(&name, text.as_bytes())?])
        }
        Load::Text(text) => Ok(vec![make(&format!("{}.txt", title_of(&text)), text.as_bytes())?]),
    }
}

// --- The running app ---------------------------------------------------------------------

const FOLDER: &str = "shelf";
const LIST: &str = "items";
/// Each item's own folder is in here, by its id.
const FILES: &str = "files";
/// Where texts and links lie as files while they are dragged together with files.
const DRAGGED: &str = "Knoll shelf";

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64)
}

fn folders_in(folder: &Path) -> impl Iterator<Item = (u32, PathBuf)> {
    let all = fs::read_dir(folder.join(FILES)).into_iter().flatten().flatten();
    all.filter_map(|one| Some((one.file_name().to_str()?.parse().ok()?, one.path())))
}

/// The shelf, and the list it is kept in.
fn load(folder: &Path) -> (Kept, List) {
    let (list, kept) = List::open(folder, LIST, |new, before| {
        let mut all = All { kept: new, ..All::default() };
        all.take_in(before);
        all.kept
    });
    (kept.unwrap_or_else(|| Kept { next_id: list.first_id(), ..Kept::default() }), list)
}

fn forget_dragged() {
    let _ = fs::remove_dir_all(std::env::temp_dir().join(DRAGGED));
}

/// The shelf of the running app.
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

    fn all(&self) -> MutexGuard<'_, All> {
        self.all.lock().unwrap()
    }

    pub fn shown(&self) -> Shown {
        self.all().shown(self.list.is_locked())
    }

    /// Whether the closed island opens for something dragged onto it.
    pub fn opens(&self) -> bool {
        self.all().kept.choices.open
    }

    fn folder_of(&self, id: u32) -> PathBuf {
        self.folder.join(FILES).join(id.to_string())
    }

    fn path_of(&self, item: &Item) -> PathBuf {
        self.folder_of(item.id).join(&item.name)
    }

    /// Changes the shelf, keeps it in the file and tells the web side.
    fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut All) -> T) -> T {
        let mut all = self.all();
        let (before, ids) = (all.kept.whole(), all.kept.ids());
        let result = change(&mut all);
        let kept = all.kept.whole();
        if kept != before {
            self.write(&kept);
        }
        for gone in ids.difference(&all.kept.ids()) {
            let _ = fs::remove_dir_all(self.folder_of(*gone));
        }
        let _ = app.emit("island://shelf", all.shown(self.list.is_locked()));
        result
    }

    fn write(&self, kept: &Kept) {
        if let Err(error) = self.list.write(kept) {
            eprintln!("the shelf could not be written: {error}");
        }
    }

    /// Takes in a list that was locked at the start, if it is free now.
    fn catch_up(&self, app: &AppHandle) {
        if self.list.is_back() {
            self.change(app, |all| {
                if self.list.catch_up(|before| all.take_in(before)) {
                    self.write(&all.kept.whole());
                }
            });
        }
    }

    /// Removes what was half copied when the app ended. Not next to a list that could not be read: it may be its files.
    fn sweep(&self) {
        if self.list.is_lost() {
            return;
        }
        let all = self.all();
        let ids = all.kept.ids();
        for (_, path) in folders_in(&self.folder).filter(|(id, _)| !ids.contains(id)) {
            let _ = fs::remove_dir_all(path);
        }
    }

    /// Fills the place of an item. `make` writes its file or folder to a path and tells of each part of it, in bytes.
    /// It ends early when the item leaves the shelf.
    fn fill(&self, app: &AppHandle, id: u32, make: impl FnOnce(&Path, &mut dyn FnMut(u64) -> bool) -> io::Result<()>) -> Result<(), Why> {
        let Some(item) = self.all().find(id).cloned() else { return Ok(()) };
        let (mut there, mut told) = (0, Instant::now());
        let mut done = |bytes: u64| {
            there += bytes;
            if told.elapsed() < TELL_EVERY {
                return true;
            }
            told = Instant::now();
            let mut all = self.all();
            let Some(item) = all.find(id) else { return false };
            item.copying = Some((there * 100).checked_div(item.bytes).unwrap_or(0).min(99) as u8);
            let _ = app.emit("island://shelf", all.shown(self.list.is_locked()));
            true
        };
        let folder = self.folder_of(id);
        let made = fs::create_dir_all(&folder).and_then(|()| make(&folder.join(&item.name), &mut done));
        let is_here = self.change(app, |all| all.find(id).map(|item| item.copying = None).is_some());
        if !is_here {
            // It left meanwhile, and that was wanted.
            let _ = fs::remove_dir_all(folder);
            return Ok(());
        }
        made.map_err(|error| {
            eprintln!("something could not be put on the shelf: {error}");
            let _ = fs::remove_dir_all(&folder);
            Why::Failed
        })
    }

    /// A new thing with a file; it goes again when the file could not be made.
    fn add(&self, app: &AppHandle, item: Item, make: impl FnOnce(&Path, &mut dyn FnMut(u64) -> bool) -> io::Result<()>) -> Result<u32, Why> {
        let id = self.change(app, |all| all.add(item))?;
        self.fill(app, id, make).inspect_err(|_| {
            self.change(app, |all| all.kept.items.retain(|item| item.id != id));
        })?;
        Ok(id)
    }

    fn take_path(&self, app: &AppHandle, path: &Path) -> Result<u32, Why> {
        let tree = Tree::read(path)?;
        let kind = if tree.parts[0].1 { Kind::Folder } else { Kind::File };
        // A whole drive has no name.
        let name = path.file_name().ok_or(Why::Failed)?.to_string_lossy().into_owned();
        let from = path.parent().map(Into::into);
        let item = Item { id: 0, kind, name, whole: String::new(), bytes: tree.bytes, from, touched: now(), copying: Some(0) };
        self.add(app, item, |to, done| copy_tree(&tree, path, to, done))
    }

    fn take_made(&self, app: &AppHandle, name: &str, contents: &[u8]) -> Result<u32, Why> {
        let bytes = contents.len() as u64;
        let item = Item { id: 0, kind: Kind::File, name: file_name(name), whole: String::new(), bytes, from: None, touched: now(), copying: Some(0) };
        self.add(app, item, |to, _| fs::write(to, contents))
    }

    fn take_words(&self, app: &AppHandle, kind: Kind, name: String, whole: String) -> Result<u32, Why> {
        self.change(app, |all| all.add(Item { id: 0, kind, name, whole, bytes: 0, from: None, touched: now(), copying: None }))
    }

    /// Puts down what was let go over the island. Comes back once everything is copied.
    pub fn take(&self, app: &AppHandle, load: Load) -> Option<Refused> {
        let took: Vec<(String, Result<u32, Why>)> = match load {
            Load::Files(paths) => {
                let name = |path: &Path| path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().into_owned();
                paths.iter().map(|path| (name(path), self.take_path(app, path))).collect()
            }
            Load::Made(files) => files.iter().map(|(name, contents)| (name.clone(), self.take_made(app, name, contents))).collect(),
            Load::Link { address, .. } => {
                let site = site_of(&address).to_string();
                vec![(site.clone(), self.take_words(app, Kind::Link, site, address))]
            }
            Load::Text(text) => {
                let title = title_of(&text);
                let took = if text.chars().count() > LONGEST_TEXT {
                    self.take_made(app, &format!("{title}.txt"), text.as_bytes())
                } else {
                    self.take_words(app, Kind::Text, title.clone(), text)
                };
                vec![(title, took)]
            }
        };
        let (count, bytes) = {
            let mut all = self.all();
            let here = took.iter().filter_map(|(_, took)| all.find((*took).ok()?).map(|item| item.bytes)).collect::<Vec<_>>();
            (here.len(), here.iter().sum())
        };
        if count > 0 {
            let _ = app.emit("island://event", Event::Shelved { count, bytes });
            trace::mark("event", "shelved");
        }
        took.into_iter().find_map(|(name, took)| Some(Refused { name, why: took.err()? }))
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        let find = |id: u32| {
            self.change(app, |all| all.touch(&[id], now()));
            self.all().find(id).filter(|item| item.copying.is_none()).cloned()
        };
        let log = |done: Result<(), String>| {
            if let Err(error) = done {
                eprintln!("something of the shelf could not be copied: {error}");
            }
        };
        match action {
            Action::Look => self.catch_up(app),
            Action::Open { id } => {
                let Some(item) = find(id) else { return };
                let path = self.path_of(&item);
                match item.kind {
                    Kind::Link => win32::open_address(&item.whole),
                    Kind::Text => log(win32::copy(&item.whole)),
                    _ if !path.exists() => {}
                    Kind::File if !may_open(&item.name, win32::is_dangerous) => win32::show_in_folder(&path),
                    Kind::File | Kind::Folder => win32::open_file(&path),
                }
            }
            Action::ShowInFolder { id } => {
                if let Some(item) = find(id).filter(Item::is_file) {
                    win32::show_in_folder(&self.path_of(&item));
                }
            }
            Action::Copy { id } => {
                let Some(item) = find(id) else { return };
                log(if item.is_file() {
                    win32::put_on_clipboard(&[(Format::Files, formats::write_files(&[self.path_of(&item)]))])
                } else {
                    win32::copy(&item.whole)
                });
            }
            Action::Undo => self.change(app, |all| all.undo(now())),
            Action::Choose { choices } => self.change(app, |all| {
                all.kept.choices = choices;
                all.expire(now());
            }),
            Action::Remove { ids } => self.remove(app, |item| ids.contains(&item.id)),
            Action::Clear => self.remove(app, |_| true),
        }
    }

    fn remove(&self, app: &AppHandle, is: impl Fn(&Item) -> bool) {
        let (before, after) = self.change(app, |all| {
            let before = all.removals;
            all.remove(now(), is);
            (before, all.removals)
        });
        if after > before {
            let app = app.clone();
            thread::spawn(move || {
                thread::sleep(UNDO);
                let keeper = app.state::<Self>();
                keeper.change(&app, |all| {
                    if all.removals == after {
                        all.leaving.clear();
                    }
                });
            });
        }
    }

    /// Those whose copies are gone.
    pub fn missing(&self) -> Vec<u32> {
        let items = self.all().kept.items.clone();
        let files = items.iter().filter(|item| item.is_file() && item.copying.is_none());
        files.filter(|item| !self.path_of(item).exists()).map(|item| item.id).collect()
    }

    /// Whether something is a folder, and where its original was: for looking for it again.
    pub fn place(&self, id: u32) -> Option<(bool, Option<PathBuf>)> {
        self.all().find(id).filter(|item| item.is_file()).map(|item| (item.kind == Kind::Folder, item.from.clone()))
    }

    /// The user has found the file whose copy is gone: it is copied again.
    pub fn found(&self, app: &AppHandle, id: u32, path: &Path) -> Option<Refused> {
        let name = path.file_name()?.to_string_lossy().into_owned();
        let take = || {
            let tree = Tree::read(path)?;
            self.change(app, |all| {
                all.fits(tree.bytes, Some(id))?;
                if let Some(item) = all.find(id) {
                    (item.name, item.bytes, item.from) = (name.clone(), tree.bytes, path.parent().map(Into::into));
                    (item.touched, item.copying) = (now(), Some(0));
                }
                Ok(())
            })?;
            self.fill(app, id, |to, done| copy_tree(&tree, path, to, done))
        };
        take().err().map(|why| Refused { name, why })
    }

    /// Makes a zip of these, and puts it on the shelf; gives its id.
    pub fn zip(&self, app: &AppHandle, ids: &[u32], name: &str) -> Result<u32, Refused> {
        let (items, name) = {
            let all = self.all();
            let is_taken = |name: &str| all.kept.items.iter().any(|item| item.name.to_lowercase() == name);
            let items = all.kept.items.iter().filter(|item| ids.contains(&item.id) && item.copying.is_none());
            (items.cloned().collect::<Vec<_>>(), free_name(&file_name(&format!("{name}.zip")), is_taken))
        };
        let make = || {
            let mut parts: Vec<(String, Part)> = Vec::new();
            let mut bytes = 0;
            for item in &items {
                let (name, part) = if item.is_file() {
                    let path = self.path_of(item);
                    let tree = Tree::read(&path)?;
                    bytes += tree.bytes;
                    (item.name.clone(), Part::File(path, tree))
                } else {
                    let (name, text) = item.as_file();
                    (name, Part::Text(text))
                };
                let name = free_name(&name, |name| parts.iter().any(|(other, _)| other.to_lowercase() == name));
                parts.push((name, part));
            }
            let item = Item { id: 0, kind: Kind::File, name: name.clone(), whole: String::new(), bytes, from: None, touched: now(), copying: Some(0) };
            let id = self.add(app, item, |to, done| write_zip(to, &parts, done))?;
            // It is smaller than what is in it.
            self.change(app, |all| {
                if let Some(item) = all.find(id) {
                    item.bytes = fs::metadata(self.path_of(item)).map_or(item.bytes, |file| file.len());
                }
            });
            Ok(id)
        };
        make().map_err(|why| Refused { name: name.clone(), why })
    }

    /// These as other apps take them; `None` when a file is gone. Texts and links alone are words, and with files among
    /// them they become files too.
    pub fn dragged(&self, ids: &[u32]) -> Option<Shapes> {
        let items: Vec<Item> = self.all().kept.items.iter().filter(|item| ids.contains(&item.id)).cloned().collect();
        if items.is_empty() || items.iter().any(|item| item.copying.is_some()) {
            return None;
        }
        if !items.iter().any(Item::is_file) {
            let words = items.iter().map(|item| &*item.whole).collect::<Vec<_>>().join("\r\n");
            let link = matches!(&*items, [Item { kind: Kind::Link, .. }]).then(|| (Format::Address, formats::write_text(&words)));
            return Some([(Format::Text, formats::write_text(&words))].into_iter().chain(link).collect());
        }
        forget_dragged();
        let paths = self.as_files(&items, &std::env::temp_dir().join(DRAGGED))?;
        Some(vec![(Format::Files, formats::write_files(&paths))])
    }

    /// Where these lie. Texts and links become files in `folder`; `None` when a file is gone.
    fn as_files(&self, items: &[Item], folder: &Path) -> Option<Vec<PathBuf>> {
        let path_of = |item: &Item| {
            if item.is_file() {
                return Some(self.path_of(item)).filter(|path| path.exists());
            }
            let (name, text) = item.as_file();
            let path = free_place(folder, &name);
            fs::create_dir_all(folder).and_then(|()| fs::write(&path, text)).ok()?;
            Some(path)
        };
        items.iter().map(path_of).collect()
    }

    /// These as they would be dropped, for sending them elsewhere; `None` when one of them is gone or not there yet.
    pub fn load_of(&self, ids: &[u32], folder: &Path) -> Option<Load> {
        let items: Vec<Item> = self.all().kept.items.iter().filter(|item| ids.contains(&item.id)).cloned().collect();
        if items.is_empty() || items.iter().any(|item| item.copying.is_some()) {
            return None;
        }
        self.as_files(&items, folder).map(Load::Files)
    }

    /// Another app has taken them.
    pub fn carried_out(&self, app: &AppHandle, ids: &[u32]) {
        if self.all().kept.choices.leave {
            self.remove(app, |item| ids.contains(&item.id));
        } else {
            self.change(app, |all| all.touch(ids, now()));
        }
    }
}

/// Something a web page or another app gives as a text: an address on its own is a link.
pub fn load_of_text(text: String, title: Option<String>) -> Option<Load> {
    let alone = text.trim();
    if is_link(alone) {
        return Some(Load::Link { address: alone.into(), title: title.filter(|title| title != alone) });
    }
    (!alone.is_empty()).then_some(Load::Text(text))
}

/// Lets go of old things from time to time, until the app ends.
pub fn tidy(app: &AppHandle) {
    forget_dragged();
    let keeper = app.state::<Keeper>();
    keeper.sweep();
    loop {
        let is_due = {
            let all = keeper.all();
            let mut later = All { kept: all.kept.clone(), ..All::default() };
            later.expire(now());
            later.kept != all.kept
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
    use crate::files;

    fn item(kind: Kind, name: &str, bytes: u64) -> Item {
        Item { id: 0, kind, name: name.into(), whole: String::new(), bytes, from: None, touched: 0, copying: None }
    }

    fn all(names: &[&str]) -> All {
        let mut all = All::default();
        for name in names {
            all.add(item(Kind::File, name, 1)).unwrap();
        }
        all
    }

    fn names(all: &All) -> Vec<&str> {
        all.kept.items.iter().map(|item| &*item.name).collect()
    }

    /// A folder of its own for a test, gone at its end.
    struct Place(PathBuf);

    impl Place {
        fn new(name: &str) -> Self {
            let place = std::env::temp_dir().join(format!("knoll-shelf-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&place);
            fs::create_dir_all(place.join("Raporlar/Aralık")).unwrap();
            fs::write(place.join("Raporlar/özet.txt"), "özet").unwrap();
            fs::write(place.join("Raporlar/Aralık/rapor.txt"), "rapor".repeat(1000)).unwrap();
            Self(place)
        }
    }

    impl Drop for Place {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn the_newest_is_first_and_what_left_comes_back_to_its_place() {
        let mut all = all(&["a", "b", "c"]);
        assert_eq!(names(&all), ["c", "b", "a"]);
        all.remove(5, |item| item.name == "b");
        assert_eq!((names(&all), all.leaving.len(), all.kept.gone.len()), (vec!["c", "a"], 1, 1));
        all.undo(9);
        assert_eq!((names(&all), all.leaving.len(), all.kept.gone.len()), (vec!["c", "b", "a"], 0, 0));
        assert_eq!(all.kept.items[1].touched, 9);
    }

    #[test]
    fn only_the_last_removal_comes_back() {
        let mut all = all(&["a", "b"]);
        all.remove(1, |item| item.name == "a");
        all.remove(2, |item| item.name == "b");
        all.undo(3);
        assert_eq!((names(&all), all.kept.gone.len()), (vec!["b"], 1));
    }

    #[test]
    fn there_is_only_so_much_room() {
        let mut all = All::default();
        assert_eq!(all.add(item(Kind::File, "a", LARGEST + 1)), Err(Why::TooLarge));
        let first = all.add(item(Kind::File, "a", LARGEST)).unwrap();
        all.add(item(Kind::File, "b", LARGEST)).unwrap();
        assert_eq!(all.add(item(Kind::File, "c", LARGEST)), Err(Why::NoRoom));
        assert_eq!(all.fits(LARGEST, Some(first)), Ok(()));
        all.remove(0, |_| true);
        for _ in 0..MOST {
            all.add(item(Kind::Text, "x", 0)).unwrap();
        }
        assert_eq!(all.add(item(Kind::Text, "x", 0)), Err(Why::TooMany));
    }

    #[test]
    fn files_stay_a_day_and_things_a_week_only_if_wanted() {
        let mut all = all(&["a", "b"]);
        all.remove(0, |item| item.name == "a");
        all.expire(FILES_STAY - 1);
        assert_eq!(all.kept.gone.len(), 1);
        all.expire(FILES_STAY);
        assert_eq!(all.kept.gone.len(), 0);
        all.expire(OLD);
        assert_eq!(names(&all), ["b"]);
        all.kept.choices.old = true;
        all.expire(OLD);
        assert_eq!((names(&all).len(), all.kept.gone.len()), (0, 1));
    }

    #[test]
    fn what_is_half_copied_is_not_written_and_leaves_for_good() {
        let mut all = all(&["a", "b"]);
        all.kept.items[0].copying = Some(40);
        assert_eq!(all.kept.whole().items.len(), 1);
        all.remove(0, |_| true);
        assert_eq!((all.leaving.len(), all.kept.gone.len()), (1, 1));
    }

    #[test]
    fn a_name_that_is_taken_gets_a_number() {
        let taken = ["rapor.pdf", "rapor (2).pdf", "klasör"];
        let free = |name: &str| free_name(name, |name| taken.contains(&name));
        assert_eq!(free("Rapor.pdf"), "Rapor (3).pdf");
        assert_eq!(free("klasör"), "klasör (2)");
        assert_eq!(free("başka.pdf"), "başka.pdf");
    }

    #[test]
    fn a_text_is_a_link_or_a_text() {
        let link = |address: &str, title: Option<&str>| Some(Load::Link { address: address.into(), title: title.map(Into::into) });
        assert_eq!(load_of_text(" https://www.figma.com/file\n".into(), Some("Figma".into())), link("https://www.figma.com/file", Some("Figma")));
        assert_eq!(load_of_text("https://a.bc".into(), Some("https://a.bc".into())), link("https://a.bc", None));
        assert_eq!(load_of_text("\nToplantı\n15.30".into(), None), Some(Load::Text("\nToplantı\n15.30".into())));
        assert_eq!(load_of_text(" \n".into(), None), None);
        assert_eq!(site_of("https://www.figma.com/file?x"), "figma.com");
        assert_eq!(title_of("\n  Toplantı \n15.30"), "Toplantı");
    }

    #[test]
    fn a_folder_is_copied_with_everything_in_it() {
        let place = Place::new("copy");
        let (from, to) = (place.0.join("Raporlar"), place.0.join("kopya"));
        let mut locked = fs::metadata(from.join("özet.txt")).unwrap().permissions();
        locked.set_readonly(true);
        fs::set_permissions(from.join("özet.txt"), locked).unwrap();
        let tree = Tree::read(&from).unwrap();
        assert_eq!((tree.bytes, tree.parts.len()), (5 + 5000, 4));
        let mut copied = 0;
        copy_tree(&tree, &from, &to, &mut |bytes| {
            copied += bytes;
            true
        })
        .unwrap();
        assert_eq!(copied, tree.bytes);
        assert_eq!(fs::read_to_string(to.join("özet.txt")).unwrap(), "özet");
        assert!(!fs::metadata(to.join("özet.txt")).unwrap().permissions().readonly());
        assert_eq!(fs::read(to.join("Aralık/rapor.txt")).unwrap().len(), 5000);
        assert!(copy_tree(&tree, &from, &place.0.join("yarım"), &mut |_| false).is_err());
    }

    #[test]
    fn a_zip_opens_again() {
        let place = Place::new("zip");
        let (from, to) = (place.0.join("Raporlar"), place.0.join("raf.zip"));
        let tree = Tree::read(&from).unwrap();
        let parts = [("Raporlar".to_string(), Part::File(from, tree)), ("figma.com.url".to_string(), Part::Text("x".into()))];
        write_zip(&to, &parts, &mut |_| true).unwrap();
        let mut zip = zip::ZipArchive::new(File::open(&to).unwrap()).unwrap();
        let mut inside: Vec<_> = zip.file_names().map(|name| name.unwrap().into_owned()).collect();
        inside.sort();
        assert_eq!(inside, ["Raporlar/", "Raporlar/Aralık/", "Raporlar/Aralık/rapor.txt", "Raporlar/özet.txt", "figma.com.url"]);
        let mut text = String::new();
        zip.by_name("Raporlar/özet.txt").unwrap().read_to_string(&mut text).unwrap();
        assert_eq!(text, "özet");
    }

    #[test]
    fn a_link_and_a_text_as_files() {
        let link = Item { whole: "https://figma.com/x".into(), ..item(Kind::Link, "figma.com", 0) };
        assert_eq!(link.as_file(), ("figma.com.url".into(), "[InternetShortcut]\r\nURL=https://figma.com/x\r\n".into()));
        let text = Item { whole: "15:30".into(), ..item(Kind::Text, "Saat 15:30", 0) };
        assert_eq!(text.as_file(), ("Saat 15_30.txt".into(), "15:30".into()));
    }

    #[test]
    fn a_broken_list_is_set_aside_and_its_files_stay() {
        let place = Place::new("broken");
        fs::create_dir_all(place.0.join("shelf/files/7")).unwrap();
        fs::write(place.0.join("shelf").join(LIST), "not a list").unwrap();
        // Also at the start after that, when no new list was written.
        for _ in 0..2 {
            let keeper = Keeper::new(&place.0);
            keeper.sweep();
            assert!(keeper.all().kept.items.is_empty() && keeper.all().kept.next_id > 1_700_000_000);
            assert!(!place.0.join("shelf").join(LIST).exists() && place.0.join("shelf/files/7").exists());
        }
    }

    #[test]
    fn what_was_put_down_while_the_list_was_locked_joins_it() {
        let mut before = all(&["a.pdf", "b.pdf"]);
        before.remove(5, |item| item.name == "a.pdf");
        before.kept.choices = Choices { leave: false, ..Choices::default() };
        let mut now = All { kept: Kept { next_id: 1000, ..Kept::default() }, ..All::default() };
        now.add(item(Kind::File, "c.pdf", 1)).unwrap();
        now.add(item(Kind::File, "d.pdf", 1)).unwrap();
        now.remove(6, |item| item.name == "c.pdf");
        now.kept.choices.old = true;
        now.take_in(before.kept.clone());
        // It comes a second time when the app ended before the waiting list was removed.
        now.take_in(before.kept);
        assert_eq!((names(&now), now.kept.gone.len(), now.kept.next_id), (vec!["d.pdf", "b.pdf"], 2, 1002));
        assert_eq!(now.kept.choices, Choices { open: true, leave: false, old: true });
        // What left just now can still be brought back.
        now.undo(7);
        assert_eq!(names(&now), ["d.pdf", "c.pdf", "b.pdf"]);
    }

    #[test]
    fn a_locked_list_and_its_files_stay() {
        let place = Place::new("locked");
        for id in ["7", "8"] {
            fs::create_dir_all(place.0.join("shelf/files").join(id)).unwrap();
        }
        let items = vec![Item { id: 7, ..item(Kind::File, "a.pdf", 1) }];
        let kept = Kept { items, next_id: 8, ..Kept::default() };
        load(&place.0.join("shelf")).1.write(&kept).unwrap();

        let locked = files::lock(&place.0.join("shelf").join(LIST));
        let keeper = Keeper::new(&place.0);
        keeper.sweep();
        assert!(keeper.all().kept.items.is_empty() && place.0.join("shelf/files/7").exists());
        assert!(keeper.shown().locked);
        drop(locked);
        // It is taken in once it is free.
        assert!(keeper.list.catch_up(|before| keeper.all().take_in(before)));
        assert_eq!(keeper.all().kept.items, kept.items);
        assert!(!keeper.shown().locked);

        // The next start reads it, and removes only what is not in it.
        let keeper = Keeper::new(&place.0);
        keeper.sweep();
        assert_eq!(keeper.all().kept, kept);
        assert!(place.0.join("shelf/files/7").exists() && !place.0.join("shelf/files/8").exists());
    }

    #[test]
    fn what_goes_to_another_program_is_files() {
        let place = Place::new("pack");
        let made = place.0.join("made");
        let note = place.0.join("Raporlar/özet.txt");
        let files = pack(Load::Files(vec![note.clone(), place.0.join("Raporlar")]), &made, &mut |_| true).unwrap();
        assert_eq!(files, [note, made.join("Raporlar.zip")]);
        assert!(fs::metadata(&files[1]).unwrap().len() > 0);
        let text = pack(Load::Text("Alışveriş\nsüt".into()), &made, &mut |_| true).unwrap();
        assert_eq!((text[0].file_name().unwrap().to_str(), fs::read_to_string(&text[0]).unwrap()), (Some("Alışveriş.txt"), "Alışveriş\nsüt".into()));
        let link = pack(Load::Link { address: "https://www.figma.com/a".into(), title: None }, &made, &mut |_| true).unwrap();
        assert!(link[0].ends_with("figma.com.url"));
        // Two of one name both stay.
        let pictures = pack(Load::Made(vec![("a/b.png".into(), vec![1]), ("a_b.png".into(), vec![2])]), &made, &mut |_| true).unwrap();
        assert_eq!(pictures, [made.join("a_b.png"), made.join("a_b (2).png")]);
        assert!(pack(Load::Files(vec![place.0.join("Raporlar")]), &made, &mut |_| false).is_err());
        assert!(pack(Load::Files(vec![place.0.join("gone.txt")]), &made, &mut |_| true).is_err());
    }
}
