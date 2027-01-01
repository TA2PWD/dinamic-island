//! What can be deleted from the disk without losing anything: the `node_modules` of projects and old temporary files.
//!
//! Nothing here follows a link, so what lies elsewhere is neither counted nor deleted. See docs/tabs/system.md#free-up-space.

use std::collections::HashSet;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};

use crate::scripts;

const MODULES: &str = "node_modules";
/// `node_modules` gets this name before it is deleted: that works only while no program has anything in it open, so none is
/// left half deleted under a server that runs. What is found under it was left when the app ended meanwhile.
const LEAVING: &str = ".node_modules.deleting";
/// So many folders under a repo folder are looked in, and so many of them at the most.
const DEEP: usize = 8;
const MOST_FOLDERS: usize = 50_000;
const AT_ONCE: usize = 4;
/// A project nothing was done in for so long is an old one.
pub const OLD: Duration = Duration::from_secs(90 * 24 * 60 * 60);
/// A temporary file is left alone for so long.
const FRESH: Duration = Duration::from_secs(24 * 60 * 60);

/// A project with packages that can be installed again.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Project {
    pub path: PathBuf,
    pub modules: Vec<PathBuf>,
    pub bytes: u64,
    /// When a file of it was last changed, or something was committed.
    pub touched: SystemTime,
}

impl Project {
    /// Its packages were not deleted by something else meanwhile.
    pub fn is_there(&self) -> bool {
        self.modules.iter().all(|modules| is_folder(modules))
    }

    pub fn is_old(&self, now: SystemTime) -> bool {
        now.duration_since(self.touched).is_ok_and(|age| age >= OLD)
    }
}

/// A folder itself, and not a link to one.
fn is_folder(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|about| about.is_dir())
}

fn changed(path: &Path) -> SystemTime {
    fs::metadata(path).and_then(|about| about.modified()).unwrap_or(UNIX_EPOCH)
}

/// Looks for projects in a folder. `at`: the one the folder is in, by its place in `found`.
fn look(folder: &Path, at: Option<usize>, deep: usize, left: &mut usize, found: &mut Vec<Project>) {
    let Ok(entries) = fs::read_dir(folder) else { return };
    let has_package = folder.join("package.json").is_file();
    let history = folder.join(".git");
    let at = at.or_else(|| {
        (has_package || history.exists()).then(|| {
            // What the island itself does with `git` leaves the log alone.
            let touched = changed(&history.join("logs").join("HEAD"));
            found.push(Project { path: folder.into(), modules: Vec::new(), bytes: 0, touched });
            found.len() - 1
        })
    });
    if let Some(at) = at.filter(|_| has_package) {
        let there = [MODULES, LEAVING].map(|name| folder.join(name)).into_iter().filter(|path| is_folder(path));
        found[at].modules.extend(there);
    }
    if let Some(project) = at.map(|at| &mut found[at]) {
        let files = entries.flatten().filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_file()));
        let latest = files.filter_map(|file| file.metadata().ok()?.modified().ok()).max();
        project.touched = latest.unwrap_or(UNIX_EPOCH).max(project.touched);
    }
    if deep == 0 {
        return;
    }
    for name in scripts::folders_in(folder) {
        if *left == 0 {
            return;
        }
        *left -= 1;
        look(&folder.join(name), at, deep - 1, left, found);
    }
}

/// The size of everything in a folder.
fn size_of(folder: &Path) -> u64 {
    let (mut size, mut folders) = (0, vec![folder.to_path_buf()]);
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
            match entry.file_type() {
                Ok(kind) if kind.is_dir() => folders.push(entry.path()),
                Ok(kind) if kind.is_file() => size += entry.metadata().map_or(0, |about| about.len()),
                _ => {}
            }
        }
    }
    size
}

/// The projects in these folders that have packages, the largest first.
pub fn projects(folders: &[PathBuf]) -> Vec<Project> {
    let mut found = Vec::new();
    for folder in folders {
        look(folder, None, DEEP, &mut MOST_FOLDERS.clone(), &mut found);
    }
    // One folder may lie in another.
    let mut seen = HashSet::new();
    found.retain(|project| !project.modules.is_empty() && seen.insert(project.path.clone()));
    let (next, sizes) = (AtomicUsize::new(0), Mutex::new(vec![0; found.len()]));
    thread::scope(|scope| {
        for _ in 0..AT_ONCE.min(found.len()) {
            scope.spawn(|| {
                loop {
                    let at = next.fetch_add(1, Ordering::Relaxed);
                    let Some(project) = found.get(at) else { return };
                    let size = project.modules.iter().map(|modules| size_of(modules)).sum();
                    sizes.lock().unwrap()[at] = size;
                }
            });
        }
    });
    for (project, size) in found.iter_mut().zip(sizes.into_inner().unwrap()) {
        project.bytes = size;
    }
    found.sort_by_key(|project| std::cmp::Reverse(project.bytes));
    found
}

/// Deletes a `node_modules` for good. Nothing of it is gone when a program has something in it open.
pub fn delete_modules(modules: &Path) -> io::Result<()> {
    let name = modules.file_name().unwrap_or_default();
    let has_package = modules.with_file_name("package.json").is_file();
    if !(name == MODULES || name == LEAVING) || !has_package || !is_folder(modules) {
        return Err(io::Error::other("not the packages of a project"));
    }
    let leaving = modules.with_file_name(LEAVING);
    if name == MODULES {
        if is_folder(&leaving) {
            fs::remove_dir_all(&leaving)?;
        }
        fs::rename(modules, &leaving)?;
    }
    fs::remove_dir_all(leaving)
}

/// The user's folder for temporary files; `None` when it is not clear that it is one.
pub fn temp_folder() -> Option<PathBuf> {
    let folder = std::env::temp_dir();
    is_temp(&folder).then_some(folder)
}

fn is_temp(folder: &Path) -> bool {
    // A session of a remote desktop has a folder of its own in it.
    let is_named = |name: &str| name.eq_ignore_ascii_case("temp") || name.eq_ignore_ascii_case("tmp");
    folder.is_absolute() && folder.components().count() > 3 && folder.components().any(|part| is_named(&part.as_os_str().to_string_lossy()))
}

/// The size of the temporary files that are older than a day. With `delete` they are deleted, and it is what became free.
pub fn old_files(folder: &Path, now: SystemTime, delete: bool) -> u64 {
    /// Also whether the folder is empty now, and something in it was deleted.
    fn go(folder: &Path, is_old: &dyn Fn(&fs::Metadata) -> bool, delete: bool) -> (u64, bool) {
        let Ok(entries) = fs::read_dir(folder) else { return (0, false) };
        let (mut size, mut stays, mut deleted) = (0, false, false);
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(kind) = entry.file_type() else {
                stays = true;
                continue;
            };
            if kind.is_dir() {
                let (inside, emptied) = go(&path, is_old, delete);
                size += inside;
                if emptied && fs::remove_dir(&path).is_ok() { deleted = true } else { stays = true }
                continue;
            }
            let about = entry.metadata().ok().filter(|about| kind.is_file() && is_old(about));
            // One that a program has open cannot be deleted, and stays.
            match about {
                Some(about) if !delete || fs::remove_file(&path).is_ok() => (size, deleted) = (size + about.len(), delete),
                _ => stays = true,
            }
        }
        (size, delete && deleted && !stays)
    }
    // An installer may give its files old times: when they came here counts too.
    let is_old = |about: &fs::Metadata| {
        let is_past = |time: io::Result<SystemTime>| time.is_ok_and(|time| now.duration_since(time).is_ok_and(|age| age >= FRESH));
        /// `FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS`: it lies in the cloud.
        const ELSEWHERE: u32 = 0x40_0000;
        is_past(about.modified()) && is_past(about.created()) && about.file_attributes() & ELSEWHERE == 0
    };
    go(folder, &is_old, delete).0
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder of its own for each test, gone with it.
    struct Place(PathBuf);

    impl Place {
        fn new(name: &str) -> Self {
            let place = Self(std::env::temp_dir().join(format!("knoll-space-{name}-{}", std::process::id())));
            let _ = fs::remove_dir_all(&place.0);
            fs::create_dir_all(&place.0).unwrap();
            place
        }

        fn file(&self, path: &str, size: usize) -> PathBuf {
            let path = self.0.join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, vec![0; size]).unwrap();
            path
        }
    }

    impl Drop for Place {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn projects_are_found_with_their_packages() {
        let place = Place::new("find");
        place.file("small/package.json", 2);
        place.file("small/node_modules/a/index.js", 10);
        // The packages of its parts belong to the project around them.
        place.file("group/large/package.json", 2);
        place.file("group/large/node_modules/a/node_modules/b/index.js", 100);
        place.file("group/large/packages/web/package.json", 2);
        place.file("group/large/packages/web/node_modules/c/index.js", 50);
        // Without a package.json nothing would bring them back.
        place.file("other/node_modules/a/index.js", 10);
        place.file("bare/package.json", 2);
        let found = projects(&[place.0.clone(), place.0.join("group")]);
        let named = found.iter().map(|project| (project.path.strip_prefix(&place.0).unwrap().to_str().unwrap(), project.bytes, project.modules.len())).collect::<Vec<_>>();
        assert_eq!(named, [(r"group\large", 150, 2), ("small", 10, 1)]);
    }

    #[test]
    fn a_project_is_old_after_three_months_without_a_change() {
        let place = Place::new("old");
        place.file("one/package.json", 2);
        place.file("one/node_modules/a/index.js", 10);
        let project = projects(std::slice::from_ref(&place.0)).remove(0);
        assert!(!project.is_old(SystemTime::now()));
        assert!(project.is_old(SystemTime::now() + OLD + Duration::from_secs(60)));
    }

    #[test]
    fn only_the_packages_of_a_project_are_deleted() {
        let place = Place::new("delete");
        let package = place.file("one/package.json", 2);
        place.file("one/node_modules/a/index.js", 10);
        delete_modules(&place.0.join(r"one\node_modules")).unwrap();
        assert!(package.is_file() && !place.0.join(r"one\node_modules").exists() && !place.0.join("one").join(LEAVING).exists());

        place.file("two/node_modules/a/index.js", 10);
        assert!(delete_modules(&place.0.join(r"two\node_modules")).is_err());
        assert!(delete_modules(&place.0.join("one")).is_err());
        assert!(package.is_file() && place.0.join(r"two\node_modules\a\index.js").is_file());
    }

    #[test]
    fn packages_in_use_stay_whole() {
        use std::os::windows::fs::OpenOptionsExt;
        let place = Place::new("used");
        place.file("one/package.json", 2);
        let first = place.file("one/node_modules/a/index.js", 10);
        // As a server has its native parts open.
        let open = fs::OpenOptions::new().read(true).share_mode(1).open(place.file("one/node_modules/z/native.node", 10)).unwrap();
        assert!(delete_modules(&place.0.join(r"one\node_modules")).is_err());
        assert!(first.is_file());
        drop(open);
        delete_modules(&place.0.join(r"one\node_modules")).unwrap();
    }

    #[test]
    fn a_link_is_not_followed() {
        let place = Place::new("link");
        let kept = place.file("elsewhere/kept.js", 1000);
        place.file("one/package.json", 2);
        place.file("one/node_modules/a/index.js", 10);
        let (link, to) = (place.0.join(r"one\node_modules\linked"), place.0.join("elsewhere"));
        let made = std::process::Command::new("cmd").args(["/c", "mklink", "/J"]).args([&link, &to]).output().unwrap();
        assert!(made.status.success());
        assert_eq!(projects(std::slice::from_ref(&place.0))[0].bytes, 10);
        delete_modules(&place.0.join(r"one\node_modules")).unwrap();
        assert!(kept.is_file());
    }

    #[test]
    fn temporary_files_go_once_they_are_a_day_old() {
        let place = Place::new("temp");
        let file = place.file("app/part/one.tmp", 30);
        fs::create_dir_all(place.0.join("waits")).unwrap();
        let tomorrow = SystemTime::now() + FRESH + Duration::from_secs(60);
        assert_eq!(old_files(&place.0, SystemTime::now(), true), 0);
        assert_eq!(old_files(&place.0, tomorrow, false), 30);
        assert!(file.is_file());
        assert_eq!(old_files(&place.0, tomorrow, true), 30);
        // The folders it emptied go too; one that was empty before may be waited on.
        assert!(!place.0.join("app").exists() && place.0.join("waits").is_dir());
    }

    #[test]
    fn a_folder_that_may_be_something_else_is_no_temporary_one() {
        assert!(is_temp(Path::new(r"C:\Users\deniz\AppData\Local\Temp\")));
        assert!(!is_temp(Path::new(r"C:\")));
        assert!(!is_temp(Path::new(r"C:\Users\deniz\Documents")));
        assert!(!is_temp(Path::new(r"C:\Temp")));
        assert!(!is_temp(Path::new(r"C:\Users\deniz\templates\site")));
    }
}
