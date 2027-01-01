//! What the user looks at: an event that happens in the window in front is not told, because it is seen there. One that was
//! told is taken back once the user goes to its window. `win32.rs` reads the window. See docs/systems/events.md.

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::win32;

/// How often the window in front is compared with what was told, while there is anything.
const LOOK_EVERY: Duration = Duration::from_millis(300);
/// After this, what was told stays told.
const LONGEST: Duration = Duration::from_secs(30 * 60);

/// The window that typing goes to.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Front {
    pub window: isize,
    /// Its id in Windows, for an app from the Store.
    pub app: Option<String>,
    /// The file of its program, like "chrome.exe".
    pub program: String,
    /// A browser writes the title of the page on show in it.
    pub title: String,
}

impl Front {
    /// Whether a page with this title is on show. Spaces and the size of letters do not count.
    pub fn shows(&self, title: &str) -> bool {
        let plain = |text: &str| text.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase();
        let title = plain(title);
        !title.is_empty() && plain(&self.title).contains(&title)
    }

    /// Whether the title names exactly this repo, pull request or commit, and not one whose name only begins alike.
    pub fn names(&self, what: &str) -> bool {
        let goes_on = |letter: char| letter.is_alphanumeric() || "-_.".contains(letter);
        self.title.match_indices(what).any(|(at, _)| !self.title[at + what.len()..].starts_with(goes_on))
    }
}

/// An event that was told, and where the user sees it by themselves.
pub struct Told {
    id: u32,
    at: Instant,
    is_seen: Box<dyn Fn(&Front) -> bool + Send>,
}

/// Takes out what is seen now, and forgets what is too old.
fn take_seen(told: &mut Vec<Told>, front: &Front, now: Instant) -> Vec<u32> {
    told.retain(|one| now - one.at < LONGEST);
    told.extract_if(.., |one| (one.is_seen)(front)).map(|one| one.id).collect()
}

pub struct Keeper {
    wake: Sender<Told>,
    last: AtomicU32,
}

impl Keeper {
    pub fn new(wake: Sender<Told>) -> Self {
        Self { wake, last: AtomicU32::new(0) }
    }

    /// For one that is told with `send` and taken back with `take_back`.
    pub fn number(&self) -> u32 {
        self.last.fetch_add(1, Ordering::Relaxed) + 1
    }

    /// Tells an event, unless the user already looks at where it happens. `false` when it was not told.
    pub fn tell(&self, app: &AppHandle, event: &impl Serialize, is_seen: impl Fn(&Front) -> bool + Send + 'static) -> bool {
        if is_seen(&win32::front()) {
            return false;
        }
        let id = self.number();
        send(app, event, id);
        let _ = self.wake.send(Told { id, at: Instant::now(), is_seen: Box::new(is_seen) });
        true
    }
}

/// The web side knows it by `told`; see `Incoming` in src/events/catalogue.ts.
pub fn send(app: &AppHandle, event: &impl Serialize, id: u32) {
    if let Ok(Value::Object(mut event)) = serde_json::to_value(event) {
        event.insert("told".into(), id.into());
        let _ = app.emit("island://event", event);
    }
}

/// Its capsule goes, and so does its row in the missed list.
pub fn take_back(app: &AppHandle, id: u32) {
    let _ = app.emit("island://seen", id);
}

/// Follows the window in front until the app ends. Rests while nothing was told.
pub fn follow(app: &AppHandle, wakes: &Receiver<Told>) {
    let mut told = Vec::new();
    loop {
        let news = if told.is_empty() { wakes.recv().map_err(|_| RecvTimeoutError::Disconnected) } else { wakes.recv_timeout(LOOK_EVERY) };
        match news {
            Ok(one) => told.push(one),
            Err(RecvTimeoutError::Disconnected) => return,
            Err(RecvTimeoutError::Timeout) => {
                for id in take_seen(&mut told, &win32::front(), Instant::now()) {
                    take_back(app, id);
                }
            }
        }
    }
}

/// The app that `Keeper` was given to.
pub fn keeper(app: &AppHandle) -> tauri::State<'_, Keeper> {
    app.state::<Keeper>()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn page(title: &str) -> Front {
        Front { program: "chrome.exe".into(), title: title.into(), ..Front::default() }
    }

    #[test]
    fn what_was_told_is_taken_back_once_and_forgotten_in_time() {
        let now = Instant::now();
        let one = |id: u32, title: &'static str| Told { id, at: now, is_seen: Box::new(move |front| front.shows(title)) };
        let mut told = vec![one(1, "Sürahi"), one(2, "Galiba")];
        assert!(take_seen(&mut told, &page("Gmail"), now).is_empty());
        assert_eq!(take_seen(&mut told, &page("Galiba - YouTube"), now), [2]);
        assert!(take_seen(&mut told, &page("Galiba - YouTube"), now).is_empty());
        assert_eq!(told.len(), 1);
        assert!(take_seen(&mut told, &page("Sürahi - YouTube"), now + LONGEST).is_empty());
        assert!(told.is_empty());
    }

    /// Prints it: `cargo test --lib in_front -- --ignored --nocapture`.
    #[test]
    #[ignore = "reads the window in front of this computer"]
    fn what_is_in_front_now() {
        let front = win32::front();
        println!("{front:?}");
        assert!(front.window == 0 || !front.program.is_empty());
    }

    #[test]
    fn a_page_is_known_by_its_title() {
        let front = page("(3) Sagopa Kajmer -  Sürahi - YouTube - Google Chrome");
        assert!(front.shows("Sagopa Kajmer - Sürahi"));
        assert!(front.shows("sagopa kajmer - sürahi "));
        assert!(!front.shows("Galiba"));
        assert!(!front.shows(" "));
    }

    #[test]
    fn a_name_that_only_begins_alike_is_another() {
        let front = page("Fix by deniz · Pull Request #1 · deniz/web-app · GitHub - Google Chrome");
        assert!(front.names("#1 · deniz/web-app"));
        assert!(!front.names("#1 · deniz/web"));
        assert!(!front.names("#11 · deniz/web-app"));
        assert!(page("#1 · deniz/web").names("#1 · deniz/web"));
    }
}
