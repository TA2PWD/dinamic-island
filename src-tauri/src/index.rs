//! The names of the files and folders on this computer, and finding some of them by a few letters.
//!
//! The disk is read whole once; afterwards only the folders Windows names as changed are read again. `search.rs` does
//! the reading in the background and keeps the list on the disk. See docs/tabs/search.md#the-index-of-files.

use std::cmp::Reverse;
use std::collections::hash_map::DefaultHasher;
use std::collections::{HashMap, HashSet};
use std::fs::{self, DirEntry};
use std::hash::{Hash, Hasher};
use std::os::windows::fs::MetadataExt;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Condvar, Mutex, RwLock};
use std::thread;

/// At the start of the kept list; another number when its shape changes.
const MARK: &[u8; 8] = b"KNOLLIX1";
/// The parent of a drive.
const NONE: u32 = u32::MAX;

/// Folders left out wherever they are, in small letters. Those that start with a dot are too.
const LEFT_OUT: [&str; 3] = ["appdata", "node_modules", "$recycle.bin"];
/// Left out only right on a drive.
const LEFT_OUT_OF_DRIVES: [&str; 2] = ["windows", "programdata"];
/// What stands beside a `target` folder that is made by building.
const BUILDS_TARGET: [&str; 2] = ["cargo.toml", "pom.xml"];

const HIDDEN: u32 = 0x2;
/// What is in the folder is in the cloud: reading it would download it.
const RECALL_ON_OPEN: u32 = 0x4_0000;

/// It is a folder.
const FOLDER: u8 = 1;
/// It lies in the user's own folder.
const OWN: u8 = 2;
/// It is gone.
const DEAD: u8 = 4;

/// Without capitals and accents, one letter for one, so that "kadikoy" finds "Kadıköy". The same as `fold` in
/// src/search/fold.ts.
pub fn fold(text: &str) -> String {
    // The marks that some computers write apart from their letters.
    text.chars().filter(|letter| !('\u{300}'..='\u{36f}').contains(letter)).map(fold_letter).collect()
}

fn fold_letter(letter: char) -> char {
    if letter.is_ascii() {
        return letter.to_ascii_lowercase();
    }
    match letter {
        'ı' | 'İ' | 'ì'..='ï' | 'Ì'..='Ï' | 'ī' | 'Ī' => 'i',
        'à'..='å' | 'À'..='Å' | 'ā' | 'Ā' | 'ă' | 'Ă' | 'ą' | 'Ą' => 'a',
        'ç' | 'Ç' | 'ć' | 'Ć' | 'č' | 'Č' => 'c',
        'ď' | 'Ď' => 'd',
        'è'..='ë' | 'È'..='Ë' | 'ē' | 'Ē' | 'ę' | 'Ę' | 'ě' | 'Ě' => 'e',
        'ğ' | 'Ğ' => 'g',
        'ł' | 'Ł' => 'l',
        'ñ' | 'Ñ' | 'ń' | 'Ń' | 'ň' | 'Ň' => 'n',
        'ò'..='ö' | 'Ò'..='Ö' | 'ō' | 'Ō' | 'ő' | 'Ő' => 'o',
        'ř' | 'Ř' => 'r',
        'ş' | 'Ş' | 'ś' | 'Ś' | 'š' | 'Š' | 'ș' | 'Ș' => 's',
        'ť' | 'Ť' | 'ț' | 'Ț' => 't',
        'ù'..='ü' | 'Ù'..='Ü' | 'ū' | 'Ū' | 'ů' | 'Ů' | 'ű' | 'Ű' => 'u',
        'ý' | 'ÿ' | 'Ý' => 'y',
        'ź' | 'Ź' | 'ż' | 'Ż' | 'ž' | 'Ž' => 'z',
        _ => {
            let mut small = letter.to_lowercase();
            match (small.next(), small.next()) {
                (Some(one), None) => one,
                _ => letter,
            }
        }
    }
}

/// What was typed, ready to be compared with folded names.
pub struct Wanted {
    whole: String,
    words: Vec<String>,
}

impl Wanted {
    /// `None` when there is nothing to look for.
    pub fn new(typed: &str) -> Option<Self> {
        let words = fold(typed).split_whitespace().map(String::from).collect::<Vec<_>>();
        (!words.is_empty()).then(|| Self { whole: words.join(" "), words })
    }

    /// How well a folded name fits: 0 is the name itself, 1 begins with what was typed, 2 has every word at the
    /// beginning of one of its own, 3 only contains them. The same as `rankOf` in src/search/rank.ts.
    pub fn rank(&self, name: &str) -> Option<u8> {
        if !self.words.iter().all(|word| name.contains(word.as_str())) {
            return None;
        }
        if let Some(rest) = name.strip_prefix(self.whole.as_str()) {
            // "rapor" is "rapor.pdf" itself, but only the beginning of "rapor.2.pdf".
            let is_it = rest.is_empty() || rest.strip_prefix('.').is_some_and(|ending| !ending.is_empty() && ending.len() <= 5 && !ending.contains(['.', ' ']));
            return Some(if is_it { 0 } else { 1 });
        }
        Some(if self.words.iter().all(|word| begins_a_word(name, word)) { 2 } else { 3 })
    }
}

fn begins_a_word(name: &str, word: &str) -> bool {
    name.match_indices(word).any(|(at, _)| name[..at].chars().next_back().is_none_or(|before| !before.is_alphanumeric()))
}

#[derive(Clone, Copy)]
struct Entry {
    /// Always an earlier one.
    parent: u32,
    /// Where its name begins and ends in `names`, and the same in `folded`.
    name: (u32, u32),
    folded: (u32, u32),
    flags: u8,
}

/// A file or a folder as it is found while reading the disk.
struct Seen {
    name: String,
    folder: bool,
    /// What is in it is read too.
    entered: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Found {
    pub path: PathBuf,
    pub folder: bool,
    pub rank: u8,
}

/// All names lie behind one another in two long texts: hundreds of thousands of texts of their own would take several
/// times the room, and longer to go through.
#[derive(Default)]
pub struct Index {
    entries: Vec<Entry>,
    names: String,
    folded: String,
    /// Where a folder is, by its parent and name.
    folders: HashMap<u64, u32>,
    dead: usize,
    /// The user's own folder: what is in it comes first.
    own: PathBuf,
}

fn key(parent: u32, name: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    (parent, name.to_lowercase()).hash(&mut hasher);
    hasher.finish()
}

impl Index {
    pub fn new(own: PathBuf) -> Self {
        Self { own, ..Self::default() }
    }

    /// How many files and folders it has.
    pub fn len(&self) -> usize {
        self.entries.len() - self.dead
    }

    fn name(&self, id: u32) -> &str {
        let (from, until) = self.entries[id as usize].name;
        &self.names[from as usize..until as usize]
    }

    fn is(&self, id: u32, flag: u8) -> bool {
        self.entries[id as usize].flags & flag != 0
    }

    fn path(&self, id: u32) -> PathBuf {
        let mut names = vec![self.name(id)];
        let mut at = self.entries[id as usize].parent;
        while at != NONE {
            names.push(self.name(at));
            at = self.entries[at as usize].parent;
        }
        names.iter().rev().collect()
    }

    fn add(&mut self, parent: u32, name: &str, folder: bool) -> u32 {
        let id = self.entries.len() as u32;
        let own = parent != NONE && self.is(parent, OWN);
        let (from, folded) = (self.names.len() as u32, self.folded.len() as u32);
        self.names.push_str(name);
        self.folded.push_str(&fold(name));
        let flags = if folder { FOLDER } else { 0 } | if own { OWN } else { 0 };
        let entry = Entry { parent, name: (from, self.names.len() as u32), folded: (folded, self.folded.len() as u32), flags };
        self.entries.push(entry);
        if folder {
            self.folders.insert(key(parent, name), id);
            if !own && self.path(id) == self.own {
                self.entries[id as usize].flags |= OWN;
            }
        }
        id
    }

    /// The folder at this path, if it is here.
    fn folder(&self, path: &Path) -> Option<u32> {
        let mut at = NONE;
        for name in parts(path) {
            at = *self.folders.get(&key(at, &name)).filter(|id| !self.is(**id, DEAD))?;
        }
        (at != NONE).then_some(at)
    }

    /// Those that fit, the best first. `opens` tells how often a path was opened, in small letters.
    pub fn search(&self, wanted: &Wanted, opens: &HashMap<String, u32>, most: usize) -> Vec<Found> {
        // Only for the few of the same name is the path put together.
        let opened = opens.keys().map(|path| fold(path.rsplit('\\').next().unwrap_or_default())).collect::<HashSet<_>>();
        let mut fitting = Vec::new();
        for (id, entry) in self.entries.iter().enumerate() {
            // A drive has its letter for a name.
            if entry.flags & DEAD != 0 || entry.parent == NONE {
                continue;
            }
            let name = &self.folded[entry.folded.0 as usize..entry.folded.1 as usize];
            if let Some(rank) = wanted.rank(name) {
                let path = || self.path(id as u32).to_string_lossy().to_lowercase();
                let count = if opened.contains(name) { opens.get(&path()).copied().unwrap_or(0) } else { 0 };
                // The place in the list is another one after every reading, so between equals the name decides.
                fitting.push((rank, Reverse(count), entry.flags & OWN == 0, name.len() as u32, name, id as u32));
            }
        }
        if fitting.len() > most && most > 0 {
            fitting.select_nth_unstable(most - 1);
            fitting.truncate(most);
        }
        fitting.sort_unstable();
        fitting.into_iter().map(|(rank, .., id)| Found { path: self.path(id), folder: self.is(id, FOLDER), rank }).collect()
    }

    /// What is in the folders now takes the place of what was there; those not known are passed over. Gives the new folders that
    /// have to be read as well.
    fn renew(&mut self, folders: Vec<(PathBuf, Vec<Seen>)>) -> Vec<(u32, PathBuf)> {
        let mut now = HashMap::new();
        for (path, seen) in folders {
            if let Some(id) = self.folder(&path) {
                now.insert(id, (path, seen.into_iter().map(|one| (one.name.clone(), one)).collect::<HashMap<_, _>>()));
            }
        }
        let mut gone = false;
        for at in 0..self.entries.len() {
            let Entry { parent, name, flags, .. } = self.entries[at];
            let Some((_, seen)) = now.get_mut(&parent).filter(|_| flags & DEAD == 0) else { continue };
            let name = &self.names[name.0 as usize..name.1 as usize];
            // What stays is not new; a file that became a folder is.
            if seen.get(name).is_some_and(|one| one.folder == (flags & FOLDER != 0)) {
                seen.remove(name);
            } else {
                self.entries[at].flags |= DEAD;
                self.dead += 1;
                gone = true;
            }
        }
        if gone {
            self.bury();
        }
        let mut deeper = Vec::new();
        for (parent, (path, seen)) in now {
            if self.is(parent, DEAD) {
                continue;
            }
            for one in seen.into_values() {
                let id = self.add(parent, &one.name, one.folder);
                if one.entered {
                    deeper.push((id, path.join(&one.name)));
                }
            }
        }
        deeper
    }

    /// What is in a folder that is gone is gone too. Each stands behind its folder, so once through is enough.
    fn bury(&mut self) {
        for at in 0..self.entries.len() {
            let Entry { parent, flags, .. } = self.entries[at];
            if flags & DEAD == 0 && parent != NONE && self.is(parent, DEAD) {
                self.entries[at].flags |= DEAD;
                self.dead += 1;
            }
        }
    }

    /// The same without what is gone, if that is much by now.
    fn tidy(&mut self) {
        if self.dead < 1000 || self.dead * 4 < self.entries.len() {
            return;
        }
        let mut new = Self::new(std::mem::take(&mut self.own));
        let mut places = vec![NONE; self.entries.len()];
        for at in 0..self.entries.len() as u32 {
            if !self.is(at, DEAD) {
                let parent = self.entries[at as usize].parent;
                let parent = if parent == NONE { NONE } else { places[parent as usize] };
                places[at as usize] = new.add(parent, self.name(at), self.is(at, FOLDER));
            }
        }
        *self = new;
    }

    /// For keeping it on the disk.
    pub fn pack(&self) -> Vec<u8> {
        let mut bytes = Vec::with_capacity(self.names.len() + self.entries.len() * 7 + 16);
        bytes.extend(MARK);
        let mut places = vec![NONE; self.entries.len()];
        let mut count = 0;
        for at in 0..self.entries.len() as u32 {
            if self.is(at, DEAD) {
                continue;
            }
            places[at as usize] = count;
            count += 1;
            let (parent, name) = (self.entries[at as usize].parent, self.name(at));
            bytes.extend(if parent == NONE { NONE } else { places[parent as usize] }.to_le_bytes());
            bytes.push(u8::from(self.is(at, FOLDER)));
            bytes.extend((name.len() as u16).to_le_bytes());
            bytes.extend(name.as_bytes());
        }
        bytes
    }

    /// `None` for anything but what `pack` made.
    pub fn unpack(bytes: &[u8], own: PathBuf) -> Option<Self> {
        let mut rest = bytes.strip_prefix(MARK)?;
        let mut index = Self::new(own);
        while !rest.is_empty() {
            let (head, after) = rest.split_at_checked(7)?;
            let parent = u32::from_le_bytes(head[..4].try_into().ok()?);
            let (name, after) = after.split_at_checked(u16::from_le_bytes([head[5], head[6]]).into())?;
            if parent != NONE && parent as usize >= index.entries.len() {
                return None;
            }
            index.add(parent, std::str::from_utf8(name).ok()?, head[4] != 0);
            rest = after;
        }
        Some(index)
    }
}

/// A path as the names in the index: "C:\", then each folder.
fn parts(path: &Path) -> Vec<String> {
    let mut parts = Vec::new();
    for part in path.components() {
        match part {
            Component::Prefix(drive) => parts.push(format!("{}\\", drive.as_os_str().to_string_lossy())),
            Component::Normal(name) => parts.push(name.to_string_lossy().into_owned()),
            _ => {}
        }
    }
    parts
}

fn is_left_out(name: &str, on_drive: bool) -> bool {
    let name = name.to_lowercase();
    name.starts_with('.') || LEFT_OUT.contains(&name.as_str()) || on_drive && LEFT_OUT_OF_DRIVES.contains(&name.as_str())
}

/// Whether something at this path may be in the index, by its folders alone. Most of what Windows tells of is not.
pub fn may_have(folder: &Path) -> bool {
    parts(folder).iter().enumerate().skip(1).all(|(depth, name)| !is_left_out(name, depth == 1))
}

/// What is in a folder; `None` when it cannot be read.
fn read(folder: &Path) -> Option<Vec<Seen>> {
    let on_drive = folder.parent().is_none();
    let all = fs::read_dir(folder).ok()?.flatten().filter_map(|entry| see(&entry, on_drive)).collect::<Vec<_>>();
    let builds = all.iter().any(|one| BUILDS_TARGET.contains(&one.name.to_lowercase().as_str()));
    Some(all.into_iter().filter(|one| !(builds && one.folder && one.name.eq_ignore_ascii_case("target"))).collect())
}

fn see(entry: &DirEntry, on_drive: bool) -> Option<Seen> {
    let kind = entry.file_type().ok()?;
    // Neither asks the disk again: Windows gave both with the name.
    let attributes = entry.metadata().ok()?.file_attributes();
    let name = entry.file_name().into_string().ok()?;
    // A link leads to what is here already, or round in a circle.
    let skipped = kind.is_symlink() || attributes & HIDDEN != 0 || kind.is_dir() && is_left_out(&name, on_drive);
    (!skipped).then(|| Seen { name, folder: kind.is_dir(), entered: kind.is_dir() && attributes & RECALL_ON_OPEN == 0 })
}

/// The folders that are still to be read, for several threads.
struct Work {
    folders: Mutex<(Vec<(u32, PathBuf)>, usize)>,
    more: Condvar,
}

impl Work {
    /// Reads the folders and all that is in them into the index. `ready` is called in each thread before it begins.
    fn run(folders: Vec<(u32, PathBuf)>, threads: usize, into: &RwLock<Index>, stop: &AtomicBool, ready: impl Fn() + Sync) {
        let work = Self { folders: Mutex::new((folders, 0)), more: Condvar::new() };
        thread::scope(|scope| {
            for _ in 0..threads {
                scope.spawn(|| {
                    ready();
                    while let Some((id, folder)) = work.next() {
                        let seen = if stop.load(Ordering::Relaxed) { None } else { read(&folder) };
                        let mut deeper = Vec::new();
                        if let Some(seen) = seen.filter(|seen| !seen.is_empty()) {
                            let mut index = into.write().unwrap();
                            for one in &seen {
                                let id = index.add(id, &one.name, one.folder);
                                if one.entered {
                                    deeper.push((id, folder.join(&one.name)));
                                }
                            }
                        }
                        work.done(deeper);
                    }
                });
            }
        });
    }

    /// Waits for one; `None` once all are read.
    fn next(&self) -> Option<(u32, PathBuf)> {
        let mut folders = self.folders.lock().unwrap();
        loop {
            if let Some(one) = folders.0.pop() {
                folders.1 += 1;
                return Some(one);
            }
            // One that is being read may have more in it.
            if folders.1 == 0 {
                return None;
            }
            folders = self.more.wait(folders).unwrap();
        }
    }

    fn done(&self, deeper: Vec<(u32, PathBuf)>) {
        let mut folders = self.folders.lock().unwrap();
        folders.0.extend(deeper);
        folders.1 -= 1;
        self.more.notify_all();
    }
}

/// Reads whole drives, such as "C:\", into an empty index. It can be searched meanwhile.
pub fn read_drives(drives: &[PathBuf], threads: usize, into: &RwLock<Index>, stop: &AtomicBool, ready: impl Fn() + Sync) {
    let roots = {
        let mut index = into.write().unwrap();
        drives.iter().map(|drive| (index.add(NONE, &parts(drive).join("\\"), true), drive.clone())).collect()
    };
    Work::run(roots, threads, into, stop, ready);
}

/// Reads folders again in which something came or went.
pub fn renew(folders: &HashSet<PathBuf>, into: &RwLock<Index>, stop: &AtomicBool) {
    // One that cannot be read is gone, or closed to the user: its own parent changed as well then.
    let read = folders.iter().filter_map(|folder| Some((folder.clone(), read(folder)?))).collect();
    let deeper = {
        let mut index = into.write().unwrap();
        let deeper = index.renew(read);
        // While nothing waits for a place in it.
        if deeper.is_empty() {
            index.tidy();
        }
        deeper
    };
    if !deeper.is_empty() {
        Work::run(deeper, 1, into, stop, || {});
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("knoll-{}-index-{name}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }

        fn write(&self, names: &[&str]) {
            for name in names {
                let file = self.0.join(name);
                fs::create_dir_all(file.parent().unwrap()).unwrap();
                fs::write(file, "").unwrap();
            }
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    /// An index in which `folder` stands where it is on the disk, without what else is there.
    fn index_of(folder: &Path, own: &Path) -> RwLock<Index> {
        let index = RwLock::new(Index::new(own.into()));
        let mut at = NONE;
        for name in parts(folder) {
            at = index.write().unwrap().add(at, &name, true);
        }
        Work::run(vec![(at, folder.into())], 3, &index, &AtomicBool::new(false), || {});
        index
    }

    fn names(index: &RwLock<Index>, typed: &str) -> Vec<String> {
        let index = index.read().unwrap();
        let found = index.search(&Wanted::new(typed).unwrap(), &HashMap::new(), 20);
        found.iter().map(|one| one.path.file_name().unwrap().to_string_lossy().into_owned()).collect()
    }

    #[test]
    fn capitals_and_accents_make_no_difference() {
        assert_eq!(fold("KADIKÖY İşi Çağrı"), "kadikoy isi cagri");
        assert_eq!(fold("o\u{308}ykü"), "oyku");
        assert_eq!(fold("Straße Привет"), "straße привет");
    }

    #[test]
    fn a_name_fits_better_the_nearer_it_is() {
        let rank = |typed: &str, name: &str| Wanted::new(typed).unwrap().rank(&fold(name));
        assert_eq!(rank("rapor", "Rapor.pdf"), Some(0));
        assert_eq!(rank("rapor.pdf", "Rapor.pdf"), Some(0));
        assert_eq!(rank("rapor", "Raporlar"), Some(1));
        assert_eq!(rank("rapor", "rapor.2.pdf"), Some(1));
        assert_eq!(rank("rapor", "eski-rapor.pdf"), Some(2));
        assert_eq!(rank("2025 rap", "rapor 2025.docx"), Some(2));
        assert_eq!(rank("apor", "rapor.pdf"), Some(3));
        assert_eq!(rank("rapor 2024", "rapor 2025.docx"), None);
        assert!(Wanted::new("  ").is_none());
    }

    #[test]
    fn it_reads_what_is_there_and_leaves_out_the_rest() {
        let folder = Folder::new("read");
        folder.write(&[
            "work/rapor.pdf",
            "work/node_modules/rapor.js",
            "work/.git/rapor",
            "work/.env",
            "code/Cargo.toml",
            "code/target/rapor.o",
            "shop/target/rapor.txt",
        ]);
        let index = index_of(&folder.0, Path::new(""));
        assert_eq!(names(&index, "rapor"), ["rapor.pdf", "rapor.txt"]);
        assert_eq!(names(&index, "env"), [".env"]);
        let index = index.read().unwrap();
        let found = &index.search(&Wanted::new("work").unwrap(), &HashMap::new(), 1)[0];
        assert_eq!(found, &Found { path: folder.0.join("work"), folder: true, rank: 0 });
    }

    #[test]
    fn a_stopped_reading_ends() {
        let folder = Folder::new("stopped");
        folder.write(&["a/b.txt"]);
        let index = RwLock::new(Index::default());
        read_drives(std::slice::from_ref(&folder.0), 2, &index, &AtomicBool::new(true), || {});
        assert_eq!(index.read().unwrap().len(), 1);
    }

    #[test]
    fn what_is_opened_often_and_what_is_the_users_own_come_first() {
        let folder = Folder::new("order");
        folder.write(&["other/note a.txt", "own/note bb.txt", "own/note ccc.txt"]);
        let index = index_of(&folder.0, &folder.0.join("own"));
        assert_eq!(names(&index, "note"), ["note bb.txt", "note ccc.txt", "note a.txt"]);
        let often = folder.0.join("other\\note a.txt").to_string_lossy().to_lowercase();
        let index = index.read().unwrap();
        let found = index.search(&Wanted::new("note").unwrap(), &HashMap::from([(often, 2)]), 2);
        assert_eq!(found.iter().map(|one| one.path.file_name().unwrap()).collect::<Vec<_>>(), ["note a.txt", "note bb.txt"]);
    }

    #[test]
    fn a_changed_folder_is_read_again() {
        let folder = Folder::new("changed");
        folder.write(&["a/one.txt", "a/in/two.txt", "b/three.txt"]);
        let index = index_of(&folder.0, Path::new(""));
        let before = index.read().unwrap().len();
        fs::remove_dir_all(folder.0.join("a/in")).unwrap();
        fs::rename(folder.0.join("b"), folder.0.join("moved")).unwrap();
        folder.write(&["a/deep/er/four.txt"]);
        // The new folder is named as well; it is read with its parent already.
        let changed = HashSet::from([folder.0.join("a"), folder.0.clone(), folder.0.join("a\\deep"), folder.0.join("never")]);
        renew(&changed, &index, &AtomicBool::new(false));
        assert!(names(&index, "two").is_empty());
        assert_eq!(names(&index, "three"), ["three.txt"]);
        assert_eq!(names(&index, "four"), ["four.txt"]);
        assert_eq!(names(&index, "one"), ["one.txt"]);
        let index = index.read().unwrap();
        assert_eq!(index.search(&Wanted::new("three").unwrap(), &HashMap::new(), 1)[0].path, folder.0.join("moved\\three.txt"));
        // Two went and three came; the moved ones changed their place.
        assert_eq!(index.len(), before + 1);
    }

    #[test]
    fn it_is_kept_and_taken_up_again_without_what_is_gone() {
        let folder = Folder::new("kept");
        folder.write(&["a/one.txt", "b/iki.txt"]);
        let index = index_of(&folder.0, Path::new(""));
        fs::remove_dir_all(folder.0.join("a")).unwrap();
        renew(&HashSet::from([folder.0.clone()]), &index, &AtomicBool::new(false));
        let bytes = index.read().unwrap().pack();
        let again = RwLock::new(Index::unpack(&bytes, PathBuf::new()).unwrap());
        assert_eq!(again.read().unwrap().len(), index.read().unwrap().len());
        assert_eq!(names(&again, "iki"), ["iki.txt"]);
        assert!(names(&again, "one").is_empty());
        assert!(Index::unpack(&bytes[..bytes.len() - 1], PathBuf::new()).is_none());
        assert!(Index::unpack(b"something else", PathBuf::new()).is_none());
    }

    #[test]
    fn what_is_gone_is_cleared_away_once_it_is_much() {
        let mut index = Index::default();
        let drive = index.add(NONE, "C:\\", true);
        let (old, new) = (index.add(drive, "old", true), index.add(drive, "new", true));
        for at in 0..1500 {
            index.add(old, &format!("{at}.txt"), false);
        }
        index.add(new, "stays.txt", false);
        index.entries[old as usize].flags |= DEAD;
        index.dead += 1;
        index.bury();
        index.tidy();
        assert_eq!((index.entries.len(), index.dead), (3, 0));
        assert_eq!(index.search(&Wanted::new("stays").unwrap(), &HashMap::new(), 1)[0].path, Path::new("C:\\new\\stays.txt"));
    }

    #[test]
    fn changes_in_left_out_folders_are_passed_over() {
        assert!(may_have(Path::new("C:\\")));
        assert!(may_have(Path::new("C:\\Users\\deniz\\Documents\\windows")));
        assert!(!may_have(Path::new("C:\\Windows\\Temp")));
        assert!(!may_have(Path::new("C:\\Users\\deniz\\AppData\\Local")));
        assert!(!may_have(Path::new("D:\\code\\.git\\refs")));
    }

    #[test]
    #[ignore = "reads the whole disk"]
    fn the_real_disk() {
        let own = PathBuf::from(std::env::var_os("USERPROFILE").unwrap());
        let index = RwLock::new(Index::new(own.clone()));
        let started = std::time::Instant::now();
        read_drives(&[PathBuf::from("C:\\")], 4, &index, &AtomicBool::new(false), || {});
        println!("{} names in {:?}", index.read().unwrap().len(), started.elapsed());
        let packed = index.read().unwrap().pack();
        let started = std::time::Instant::now();
        let index = Index::unpack(&packed, own).unwrap();
        println!("{} KB, taken up in {:?}", packed.len() / 1024, started.elapsed());
        for typed in ["r", "rap", "e", "package json"] {
            let started = std::time::Instant::now();
            let found = index.search(&Wanted::new(typed).unwrap(), &HashMap::new(), 30);
            println!("{typed}: {} in {:?}", found.len(), started.elapsed());
        }
    }
}
