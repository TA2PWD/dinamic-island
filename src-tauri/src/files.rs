//! Writing the app's own files, and the lists that tabs keep sealed.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::{fs, io, thread};

use serde::de::DeserializeOwned;
use serde::Serialize;

use crate::win32;

/// Another program, such as a backup, may have a list open for a moment: how often it is tried, and the rest between.
const TRIES: u32 = 20;
const TRY_AGAIN: Duration = Duration::from_millis(50);

/// Replaces the file in a single step, so a crash cannot leave half a file behind.
pub fn replace(dir: &Path, name: &str, what: &(impl AsRef<[u8]> + ?Sized)) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    let new = dir.join(format!("{name}.new"));
    fs::write(&new, what)?;
    fs::rename(&new, dir.join(name))
}

/// As `replace`, but only this user of Windows can read the file.
pub fn replace_sealed(dir: &Path, name: &str, what: &[u8]) -> io::Result<()> {
    let sealed = win32::seal(what).ok_or_else(|| io::Error::other("Windows did not seal it"))?;
    replace(dir, name, &sealed)
}

fn read(file: &Path) -> io::Result<Vec<u8>> {
    for _ in 1..TRIES {
        match fs::read(file) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => thread::sleep(TRY_AGAIN),
            read => return read,
        }
    }
    fs::read(file)
}

fn unpack<T: DeserializeOwned>(sealed: &[u8]) -> Option<T> {
    serde_json::from_slice(&win32::unseal(sealed)?).ok()
}

/// The list of a tab, sealed for this user of Windows. Files that belong to what is in it lie beside it, so one that
/// cannot be read is never written over, and its files are not to be deleted.
///
/// While another program has it locked, what is new is kept in a second file beside it, the waiting list. The two become
/// one when the list can be read again: when the tab asks for it, or at the next start.
pub struct List {
    folder: PathBuf,
    name: &'static str,
    /// One that could not be read lies in its place: it is not written until `catch_up` has read it.
    unread: AtomicBool,
    /// The waiting list of an earlier start could not be read either. It is left for the next start.
    waiting_unread: bool,
}

impl List {
    /// Also gives what is in it, if it is there and can be read. `join` puts what waited, its first argument, into the list
    /// it waited for. It may get both a second time, when the app ended before the waiting list was removed.
    pub fn open<T: DeserializeOwned>(folder: &Path, name: &'static str, join: impl FnOnce(T, T) -> T) -> (Self, Option<T>) {
        let mut list = Self { folder: folder.into(), name, unread: AtomicBool::new(false), waiting_unread: false };
        let (waited, waiting_unread) = list.take(&list.waiting(), read(&list.waiting()));
        list.waiting_unread = waiting_unread;
        let kept = match (waited, list.read_with(read)) {
            (Some(new), Some(before)) => Some(join(new, before)),
            (waited, kept) => waited.or(kept),
        };
        (list, kept)
    }

    /// What was read from `file`, and whether it is still there unread. One that is broken is set aside.
    fn take<T: DeserializeOwned>(&self, file: &Path, read: io::Result<Vec<u8>>) -> (Option<T>, bool) {
        match read {
            Ok(sealed) => {
                let kept = unpack(&sealed);
                let unread = kept.is_none() && fs::rename(file, self.broken()).is_err_and(|error| error.kind() != io::ErrorKind::NotFound);
                (kept, unread)
            }
            // One that is only locked is left alone.
            Err(error) => (None, error.kind() != io::ErrorKind::NotFound),
        }
    }

    fn read_with<T: DeserializeOwned>(&self, read: impl FnOnce(&Path) -> io::Result<Vec<u8>>) -> Option<T> {
        let file = self.folder.join(self.name);
        let (kept, unread) = self.take(&file, read(&file));
        self.unread.store(unread, Ordering::Relaxed);
        kept
    }

    /// Whether another program keeps the list from being read; `false` again once `catch_up` has read it.
    pub fn is_locked(&self) -> bool {
        self.unread.load(Ordering::Relaxed)
    }

    /// Whether a list that could not be read may be read now.
    pub fn is_back(&self) -> bool {
        let still = || fs::File::open(self.folder.join(self.name)).is_err_and(|error| error.kind() != io::ErrorKind::NotFound);
        self.is_locked() && !still()
    }

    /// Reads a list that could not be read before, and gives what is in it to `take_in`. Whether it can be written now, and
    /// has to be.
    pub fn catch_up<T: DeserializeOwned>(&self, take_in: impl FnOnce(T)) -> bool {
        if !self.is_locked() {
            return false;
        }
        if let Some(kept) = self.read_with(|file| fs::read(file)) {
            take_in(kept);
        }
        !self.is_locked()
    }

    fn waiting(&self) -> PathBuf {
        self.folder.join(self.waiting_name())
    }

    fn waiting_name(&self) -> String {
        format!("{}.waiting", self.name)
    }

    /// Where a list that could not be read is moved.
    fn broken(&self) -> PathBuf {
        self.folder.join(format!("{}.broken", self.name))
    }

    /// Writes the list, or the waiting list as long as the list is locked.
    pub fn write(&self, what: &impl Serialize) -> io::Result<()> {
        let what = serde_json::to_vec(what)?;
        if !self.is_locked() {
            replace_sealed(&self.folder, self.name, &what)?;
            if !self.waiting_unread {
                // Everything in it is in the list now.
                let _ = fs::remove_file(self.waiting());
            }
            return Ok(());
        }
        if self.waiting_unread {
            return Err(io::Error::other("another program has the list open, and what waits for it"));
        }
        replace_sealed(&self.folder, &self.waiting_name(), &what)
    }

    /// The number new things count on from when nothing could be read. The numbers in a lost list are not known, so it is one
    /// that counting never reaches: the seconds since 1970.
    pub fn first_id(&self) -> u32 {
        if self.is_lost() { SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_secs() as u32) } else { 0 }
    }

    /// Whether there is a list that could not be read. Files that seem to belong to nothing may be its files.
    pub fn is_lost(&self) -> bool {
        self.is_locked() || self.waiting_unread || self.broken().exists()
    }
}

/// Opens a file as a program that shares it with nobody.
#[cfg(test)]
pub fn lock(file: &Path) -> fs::File {
    use std::os::windows::fs::OpenOptionsExt;
    fs::OpenOptions::new().read(true).share_mode(0).open(file).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder of its own for a test, gone at its end.
    struct Place(PathBuf);

    impl Place {
        fn new(name: &str) -> Self {
            let place = std::env::temp_dir().join(format!("dinamic-island-files-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&place);
            fs::create_dir_all(&place).unwrap();
            Self(place)
        }

        fn open(&self) -> (List, Option<Vec<u32>>) {
            List::open(&self.0, "list", |new: Vec<u32>, before| [new, before].concat())
        }

        fn file(&self) -> PathBuf {
            self.0.join("list")
        }
    }

    impl Drop for Place {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn a_list_is_sealed_and_read_again() {
        let place = Place::new("sealed");
        let (list, kept) = place.open();
        assert!(kept.is_none() && !list.is_lost());
        list.write(&[1234567]).unwrap();
        assert!(!String::from_utf8_lossy(&fs::read(place.file()).unwrap()).contains("1234567"));
        let (list, kept) = place.open();
        assert!(kept == Some(vec![1234567]) && !list.is_lost());
    }

    #[test]
    fn a_locked_list_is_read_once_it_is_free() {
        let place = Place::new("locked");
        let (list, _) = place.open();
        assert_eq!((list.first_id(), list.is_locked()), (0, false));
        list.write(&[1]).unwrap();
        let locked = lock(&place.file());
        let (list, kept) = place.open();
        assert!(kept.is_none() && list.is_lost() && list.is_locked() && !list.is_back() && list.first_id() > 1_700_000_000);
        let mut kept = vec![2];
        list.write(&kept).unwrap();
        assert!(!list.catch_up(|before: Vec<u32>| kept.extend(before)));
        drop(locked);
        // Nothing was written over it.
        assert_eq!(unpack(&fs::read(place.file()).unwrap()), Some(vec![1]));
        assert!(list.is_back() && list.catch_up(|before: Vec<u32>| kept.extend(before)));
        assert_eq!(kept, [2, 1]);
        list.write(&kept).unwrap();
        assert!(!list.is_lost() && !list.is_back() && !list.catch_up(|_: Vec<u32>| unreachable!()));
        assert!(!list.waiting().exists());
        assert_eq!(place.open().1, Some(kept));
    }

    #[test]
    fn what_is_written_beside_a_locked_list_outlasts_the_app() {
        let place = Place::new("waiting");
        place.open().0.write(&[1]).unwrap();
        let locked = lock(&place.file());
        place.open().0.write(&[2]).unwrap();
        // The next start still finds it locked, and goes on with what waits.
        let (list, kept) = place.open();
        assert!(kept == Some(vec![2]) && list.is_locked());
        list.write(&[3, 2]).unwrap();
        drop(locked);
        let (list, kept) = place.open();
        assert!(kept == Some(vec![3, 2, 1]) && !list.is_lost());
        // It waits until the whole is written.
        assert!(list.waiting().exists());
        list.write(&kept).unwrap();
        assert!(!list.waiting().exists());
        assert_eq!(place.open().1, kept);
    }

    #[test]
    fn a_waiting_list_that_is_locked_stays() {
        let place = Place::new("waiting-locked");
        place.open().0.write(&[1]).unwrap();
        let locked = lock(&place.file());
        place.open().0.write(&[2]).unwrap();
        let both = lock(&place.open().0.waiting());
        let (list, kept) = place.open();
        assert!(kept.is_none() && list.write(&[3]).is_err());
        drop(locked);
        let (list, kept) = place.open();
        assert!(kept == Some(vec![1]) && list.is_lost() && !list.is_locked());
        drop(both);
        list.write(&[4, 1]).unwrap();
        assert_eq!(place.open().1, Some(vec![2, 4, 1]));
    }

    #[test]
    fn a_broken_waiting_list_is_set_aside() {
        let place = Place::new("waiting-broken");
        let (list, _) = place.open();
        list.write(&[1]).unwrap();
        fs::write(list.waiting(), "not a list").unwrap();
        let (list, kept) = place.open();
        assert!(kept == Some(vec![1]) && list.is_lost() && !list.waiting().exists());
        assert_eq!(fs::read(list.broken()).unwrap(), b"not a list");
    }

    #[test]
    fn a_locked_list_that_is_broken_or_goes_away_makes_room() {
        for is_broken in [true, false] {
            let place = Place::new(if is_broken { "locked-broken" } else { "locked-gone" });
            fs::write(place.file(), "not a list").unwrap();
            let locked = lock(&place.file());
            let (list, _) = place.open();
            drop(locked);
            if !is_broken {
                fs::remove_file(place.file()).unwrap();
            }
            assert!(list.catch_up(|_: Vec<u32>| unreachable!()));
            list.write(&[2]).unwrap();
            assert_eq!((place.open().1, list.broken().exists()), (Some(vec![2]), is_broken));
        }
    }

    #[test]
    fn a_list_locked_for_a_moment_is_read() {
        let place = Place::new("moment");
        place.open().0.write(&[1]).unwrap();
        let locked = lock(&place.file());
        let other = thread::spawn(move || {
            thread::sleep(TRY_AGAIN * 3);
            drop(locked);
        });
        let (list, kept) = place.open();
        other.join().unwrap();
        assert!(kept == Some(vec![1]) && !list.is_lost());
    }

    #[test]
    fn a_broken_list_is_set_aside() {
        let place = Place::new("broken");
        fs::write(place.file(), "not a list").unwrap();
        let (list, kept) = place.open();
        assert!(kept.is_none() && list.is_lost() && !place.file().exists());
        assert_eq!(fs::read(list.broken()).unwrap(), b"not a list");
        list.write(&[2]).unwrap();
        // Also at the next start.
        let (list, kept) = place.open();
        assert!(kept == Some(vec![2]) && list.is_lost());
    }
}
