//! The recent sessions of Claude Code, out of its records in `~/.claude/projects/<project>/<session>.jsonl`. A record can be over 100 MB, so
//! only its beginning and its end are read. The user pins some: Claude Code deletes a record after a month, so the island keeps a copy of
//! theirs. See docs/tabs/claude-code.md#sessions-and-history.

use std::fs::{self, File};
use std::io::{self, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::claude::{project_of, visible};
use crate::claude_sessions::Place;
use crate::files;

/// Besides the pinned ones.
const MOST: usize = 30;
/// Bytes read at each end; the title is written again and again, and was never farther than half of it from the end.
const PART: u64 = 64 * 1024;
const PINS: &str = "claude-pins.json";
/// The folder of the copies, `<session>.jsonl`.
const COPIES: &str = "claude-pins";

/// The same as in src/claude/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Past {
    pub id: String,
    project: String,
    pub folder: String,
    pub place: Place,
    title: Option<String>,
    /// When something was last written into it, in milliseconds since the Unix epoch.
    at: u64,
    pinned: bool,
    /// Where Claude Code keeps it, or did.
    #[serde(skip)]
    record: PathBuf,
}

impl Past {
    /// All there is of it: the record, and the folder beside it with what its subagents and tools wrote.
    pub fn files(&self) -> Vec<PathBuf> {
        [self.record.clone(), self.record.with_extension("")].into_iter().filter(|file| file.exists()).collect()
    }
}

/// Sent to the web side as `island://claude-history`; the same as in src/claude/state.ts.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct History {
    /// The pinned ones first, and then the newest.
    past: Vec<Past>,
    /// One was deleted a moment ago, and can come back.
    deleted: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Pin {
    id: String,
    /// The folder its record is kept in, by the name Claude Code gave it.
    project: String,
}

/// A session is named by letters, digits and dashes only. What goes into a command is nothing else.
fn is_name(id: &str) -> bool {
    !id.is_empty() && !id.starts_with('-') && id.chars().all(|letter| letter.is_ascii_alphanumeric() || letter == '-')
}

/// The name Claude Code gives the folder of a project's records.
fn folder_name(cwd: &str) -> String {
    cwd.chars().map(|letter| if letter.is_ascii_alphanumeric() { letter } else { '-' }).collect()
}

fn part(file: &mut File, from: u64) -> Option<Vec<Value>> {
    file.seek(SeekFrom::Start(from)).ok()?;
    let mut bytes = Vec::new();
    file.take(PART).read_to_end(&mut bytes).ok()?;
    // Lines that are only half there are not JSON.
    Some(String::from_utf8_lossy(&bytes).lines().filter_map(|line| serde_json::from_str(line).ok()).collect())
}

fn written(file: &Path) -> Option<u64> {
    Some(file.metadata().ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64)
}

/// `record`: where it belongs. `path`: where it is read, which may be the copy.
fn read_one(record: &Path, path: &Path, at: u64) -> Option<Past> {
    let id = record.file_stem()?.to_str().filter(|id| is_name(id))?;
    let mut file = File::open(path).ok()?;
    let length = file.metadata().ok()?.len();
    let start = part(&mut file, 0)?;
    let end = part(&mut file, length.saturating_sub(PART))?;
    let text = |row: &Value, name: &str| row[name].as_str().filter(|text| !text.trim().is_empty()).map(String::from);
    let last = |name: &str| end.iter().rev().chain(start.iter().rev()).find_map(|row| text(row, name));
    let place = Place::of(&last("entrypoint")?)?;
    // A session may have gone to another folder meanwhile; it belongs to the one its record is kept under.
    let own = record.parent()?.file_name()?.to_str()?;
    let folders = || start.iter().chain(&end).filter_map(|row| text(row, "cwd"));
    let folder = folders().find(|cwd| folder_name(cwd) == own).or_else(|| folders().next())?;
    let title = last("customTitle").or_else(|| last("aiTitle")).map(|title| visible(title.trim()));
    Some(Past { id: id.into(), project: project_of(Path::new(&folder)), folder, place, title, at, pinned: false, record: record.into() })
}

/// The newest first, without those in `but`.
fn read(projects: &Path, but: &[&str]) -> Vec<Past> {
    let inside = |folder: PathBuf| fs::read_dir(folder).into_iter().flatten().flatten();
    let files = inside(projects.into()).flat_map(|project| inside(project.path())).filter_map(|file| {
        let path = file.path();
        let id = path.file_stem()?.to_str()?;
        if path.extension()? != "jsonl" || but.contains(&id) {
            return None;
        }
        Some((written(&path)?, path))
    });
    let mut files: Vec<_> = files.collect();
    files.sort_by(|a, b| b.cmp(a));
    files.iter().filter_map(|(at, path)| read_one(path, path, *at)).take(MOST).collect()
}

/// Whole or not at all. `fs::copy` keeps the time it was written at.
fn copy(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to.parent().unwrap_or(to))?;
    let new = to.with_extension("new");
    fs::copy(from, &new)?;
    fs::rename(&new, to)
}

/// Copies the record of a pinned session again when something was written into it since. Slow for a long one.
pub fn keep_copy(record: &Path, to: &Path) -> io::Result<()> {
    let state = |file: &Path| file.metadata().ok().map(|file| (file.len(), file.modified().ok()));
    let is_same = state(record).is_none_or(|now| state(to) == Some(now));
    if is_same { Ok(()) } else { copy(record, to) }
}

// --- What the user does with them ---------------------------------------------------------

#[derive(Debug, Default)]
pub struct Archive {
    /// Where Claude Code keeps the records.
    projects: PathBuf,
    /// Where the island keeps its own files.
    folder: PathBuf,
    pins: Vec<Pin>,
    /// As it was read last.
    past: Vec<Past>,
    /// Still where it was, until the time for an undo is over.
    deleted: Option<Past>,
    /// Counts the deletions: each has its full time for an undo.
    deletions: u64,
    /// On their way to the Recycle Bin.
    leaving: Vec<String>,
}

impl Archive {
    pub fn new(folder: PathBuf, projects: PathBuf) -> Self {
        let pins: Vec<Pin> = fs::read(folder.join(PINS)).ok().and_then(|text| serde_json::from_slice(&text).ok()).unwrap_or_default();
        // Both become parts of a path.
        let pins = pins.into_iter().filter(|pin| is_name(&pin.id) && folder_name(&pin.project) == pin.project).collect();
        Self { projects, folder, pins, ..Self::default() }
    }

    pub fn shown(&self) -> History {
        History { past: self.past.clone(), deleted: self.deleted.is_some() }
    }

    pub fn find(&self, id: &str) -> Option<&Past> {
        self.past.iter().find(|past| past.id == id)
    }

    pub fn is_pinned(&self, id: &str) -> bool {
        self.pins.iter().any(|pin| pin.id == id)
    }

    fn copy_of(&self, id: &str) -> PathBuf {
        self.folder.join(COPIES).join(format!("{id}.jsonl"))
    }

    /// The pinned sessions: the name, the record and its copy.
    pub fn copies(&self) -> Vec<(String, PathBuf, PathBuf)> {
        let one = |pin: &Pin| (pin.id.clone(), self.projects.join(&pin.project).join(format!("{}.jsonl", pin.id)), self.copy_of(&pin.id));
        // Without Claude Code there is no place they belong to.
        self.pins.iter().filter(|_| !self.projects.as_os_str().is_empty()).map(one).collect()
    }

    /// Reads the files anew, without the sessions that are open.
    pub fn read(&mut self, open: &[String]) {
        let mut but: Vec<_> = open.iter().chain(&self.leaving).map(String::as_str).collect();
        but.extend(self.deleted.iter().map(|past| past.id.as_str()));
        let pinned = self.copies().into_iter().filter(|(id, ..)| !but.contains(&id.as_str())).filter_map(|(_, record, copy)| {
            let path = if record.exists() { &record } else { &copy };
            Some(Past { pinned: true, ..read_one(&record, path, written(path)?)? })
        });
        let mut past: Vec<_> = pinned.collect();
        past.sort_by_key(|past| std::cmp::Reverse(past.at));
        but.extend(self.pins.iter().map(|pin| pin.id.as_str()));
        past.extend(read(&self.projects, &but));
        self.past = past;
    }

    fn change_pins(&mut self, pins: Vec<Pin>) -> io::Result<()> {
        files::replace(&self.folder, PINS, &serde_json::to_vec(&pins)?)?;
        self.pins = pins;
        Ok(())
    }

    fn drop_pin(&mut self, id: &str) -> io::Result<()> {
        self.change_pins(self.pins.iter().filter(|pin| pin.id != id).cloned().collect())?;
        let copy = self.copy_of(id);
        if copy.exists() { fs::remove_file(copy) } else { Ok(()) }
    }

    /// The copy is made by `keep_copy`.
    pub fn pin(&mut self, id: &str, pinned: bool) -> io::Result<()> {
        if !pinned {
            // The copy may be the only one there is.
            self.put_back(id)?;
            return self.drop_pin(id);
        }
        let Some(past) = self.find(id).filter(|_| !self.is_pinned(id)) else { return Ok(()) };
        let project = past.record.parent().and_then(Path::file_name).and_then(|name| name.to_str()).unwrap_or_default().into();
        let pin = Pin { id: id.into(), project };
        self.change_pins(self.pins.iter().cloned().chain([pin]).collect())
    }

    /// Where Claude Code has deleted the record of a pinned session, the copy takes its place.
    pub fn put_back(&self, id: &str) -> io::Result<()> {
        let Some((_, record, kept)) = self.copies().into_iter().find(|(one, ..)| one == id) else { return Ok(()) };
        if record.exists() || !kept.exists() {
            return Ok(());
        }
        copy(&kept, &record)?;
        // As old as it was, Claude Code would delete it at once.
        File::options().write(true).open(&record)?.set_modified(SystemTime::now())
    }

    /// Off the list; the files stay until `leave`. Gives the number of this deletion. The one before has to leave first.
    pub fn delete(&mut self, id: &str) -> Option<u64> {
        let at = self.past.iter().position(|past| past.id == id)?;
        self.deleted = Some(self.past.remove(at));
        self.deletions += 1;
        Some(self.deletions)
    }

    /// `read` lists it again.
    pub fn undo(&mut self) {
        self.deleted = None;
    }

    /// The time for an undo is over, of this deletion or of whichever there is.
    pub fn leave(&mut self, deletion: Option<u64>) -> Option<Past> {
        let past = self.deleted.take_if(|_| deletion.is_none_or(|one| one == self.deletions))?;
        self.leaving.push(past.id.clone());
        Some(past)
    }

    /// It is in the Recycle Bin now, or could not be brought there.
    pub fn has_left(&mut self, id: &str, gone: bool) -> io::Result<()> {
        self.leaving.retain(|one| one != id);
        if gone && self.is_pinned(id) { self.drop_pin(id) } else { Ok(()) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn the_recent_sessions_are_read_from_both_ends() {
        let folder = std::env::temp_dir().join(format!("dinamic-island-{}-history", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        let project = folder.join("C--x-ssh-control");
        fs::create_dir_all(project.join("a/subagents")).unwrap();
        let row = |cwd: &str, from: &str| json!({ "type": "user", "cwd": cwd, "entrypoint": from }).to_string();
        let long = "{\"type\":\"x\"}\n".repeat(20_000);
        let title = |text: &str| json!({ "type": "ai-title", "aiTitle": text }).to_string();
        let first = [row(r"C:\elsewhere", "cli"), row(r"C:\x\ssh-control", "cli"), title("Old"), long, title("New"), row(r"C:\x\ssh-control\src", "claude-vscode"), "{ half".into()];
        fs::write(project.join("a.jsonl"), first.join("\n")).unwrap();
        fs::write(project.join("b.jsonl"), row(r"C:\x\ssh-control", "cli")).unwrap();
        fs::write(project.join("script.jsonl"), row(r"C:\x\ssh-control", "sdk-cli")).unwrap();
        fs::write(project.join("it's.jsonl"), row(r"C:\x\ssh-control", "cli")).unwrap();
        fs::write(project.join("empty.jsonl"), "").unwrap();
        let mut all = read(&folder, &["b"]);
        assert_eq!(all.len(), 1);
        let one = all.remove(0);
        assert_eq!((one.id.as_str(), one.project.as_str(), one.folder.as_str()), ("a", "ssh-control", r"C:\x\ssh-control"));
        assert_eq!((one.place, one.title.as_deref()), (Place::Editor, Some("New")));
        assert_eq!(read(&folder, &[]).len(), 2);
        assert!(read(&folder.join("none"), &[]).is_empty());
        fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_pinned_session_outlives_its_record() {
        let folder = std::env::temp_dir().join(format!("dinamic-island-{}-pins", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        let (own, projects) = (folder.join("own"), folder.join("projects"));
        let record = |id: &str| projects.join("C--x-shop").join(format!("{id}.jsonl"));
        let row = json!({ "cwd": r"C:\x\shop", "entrypoint": "cli" }).to_string();
        fs::create_dir_all(record("a").parent().unwrap()).unwrap();
        for (id, days) in [("a", 9), ("b", 1), ("c", 2)] {
            fs::write(record(id), &row).unwrap();
            let at = SystemTime::now() - std::time::Duration::from_secs(days * 86_400);
            File::options().write(true).open(record(id)).unwrap().set_modified(at).unwrap();
        }
        let ids = |all: &Archive| all.past.iter().map(|past| (past.id.clone(), past.pinned)).collect::<Vec<_>>();
        let named = |all: &[(&str, bool)]| all.iter().map(|(id, pinned)| (id.to_string(), *pinned)).collect::<Vec<_>>();
        let keep = |all: &Archive| all.copies().iter().for_each(|(_, record, copy)| keep_copy(record, copy).unwrap());

        let mut all = Archive::new(own.clone(), projects.clone());
        all.read(&[]);
        all.pin("a", true).unwrap();
        all.pin("unknown", true).unwrap();
        keep(&all);
        all.read(&["b".into()]);
        assert_eq!(ids(&all), named(&[("a", true), ("c", false)]));

        // Claude Code deletes it, and the island was started anew.
        fs::remove_file(record("a")).unwrap();
        let mut all = Archive::new(own.clone(), projects.clone());
        keep(&all);
        all.read(&[]);
        assert_eq!(ids(&all), named(&[("a", true), ("b", false), ("c", false)]));
        all.put_back("a").unwrap();
        assert_eq!(fs::read_to_string(record("a")).unwrap(), row);
        assert!(record("a").metadata().unwrap().modified().unwrap().elapsed().unwrap().as_secs() < 60);

        // The last copy there is comes back before the pin is gone.
        fs::remove_file(record("a")).unwrap();
        all.pin("a", false).unwrap();
        assert!(record("a").exists() && !all.copy_of("a").exists() && Archive::new(own, projects).pins.is_empty());
        fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_deleted_session_can_come_back_until_it_leaves() {
        let folder = std::env::temp_dir().join(format!("dinamic-island-{}-deleted", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        let projects = folder.join("projects");
        let project = projects.join("C--x-shop");
        fs::create_dir_all(project.join("a/subagents")).unwrap();
        for id in ["a", "b"] {
            fs::write(project.join(format!("{id}.jsonl")), json!({ "cwd": r"C:\x\shop", "entrypoint": "cli" }).to_string()).unwrap();
        }
        let mut all = Archive::new(folder.join("own"), projects);
        all.read(&[]);
        let first = all.delete("a").unwrap();
        all.read(&[]);
        assert!(all.find("a").is_none() && all.shown().deleted && project.join("a.jsonl").exists());
        all.undo();
        all.read(&[]);
        assert!(all.find("a").is_some() && !all.shown().deleted);
        // The time of the first deletion ends during the second one.
        let second = all.delete("a").unwrap();
        assert!(all.leave(Some(first)).is_none());
        let past = all.leave(Some(second)).unwrap();
        assert_eq!(past.files(), [project.join("a.jsonl"), project.join("a")]);
        all.read(&[]);
        assert!(all.find("a").is_none());
        all.has_left("a", false).unwrap();
        all.read(&[]);
        assert!(all.find("a").is_some());
        fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_name_that_could_be_more_than_a_name_is_refused() {
        assert!(is_name("65486552-6bdc-42cd-b982-11921702df7e"));
        assert!(!is_name("a;b") && !is_name("--help") && !is_name("") && !is_name("a b"));
    }
}
