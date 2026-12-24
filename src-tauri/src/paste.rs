//! Puts something into the window the user was typing in, as if they had pasted it themselves. For every tab that
//! gives something away: it goes onto the clipboard, and Ctrl+V is typed into that window.

use std::sync::atomic::Ordering;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::formats::Format;
use crate::keyboard::Ask;
use crate::{Island, ask_keyboard, trace, win32};

/// How long the keyboard may take to come back to the window.
const PATIENCE: Duration = Duration::from_millis(600);
const LOOK_EVERY: Duration = Duration::from_millis(10);
/// The window has the keyboard, but the field inside it may get it a moment later.
const SETTLE: Duration = Duration::from_millis(40);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Outcome {
    Pasted,
    /// It is on the clipboard, but the window takes no keys from the island.
    Copied,
    /// It is not there any more.
    Missing,
}

/// The window's title, or the name of its app: where a paste would go.
pub fn target(app: &AppHandle) -> Option<String> {
    let window = app.state::<Island>().typing.load(Ordering::Relaxed);
    let title = win32::title_of(window)?;
    if title.is_empty() { win32::app_of(window).map(|app| app.name) } else { Some(title) }
}

pub fn paste(app: &AppHandle, shapes: Option<&[(Format, Vec<u8>)]>) -> Result<Outcome, String> {
    let Some(shapes) = shapes else { return Ok(Outcome::Missing) };
    win32::put_on_clipboard(shapes)?;
    let island = app.state::<Island>();
    let window = island.typing.load(Ordering::Relaxed);
    if win32::title_of(window).is_none() || !win32::can_type_into(window) {
        return Ok(Outcome::Copied);
    }
    if island.status.lock().unwrap().keyboard {
        ask_keyboard(app, Ask::Release);
        let mut left = PATIENCE;
        while win32::focused_window() != window {
            if left.is_zero() {
                return Ok(Outcome::Copied);
            }
            thread::sleep(LOOK_EVERY);
            left = left.saturating_sub(LOOK_EVERY);
        }
        thread::sleep(SETTLE);
    }
    win32::type_paste();
    trace::mark("pasted", "");
    Ok(Outcome::Pasted)
}
