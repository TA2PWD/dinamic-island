//! The window: where it sits, when it hides, whether clicks reach it or the app
//! below, and when it takes the keyboard. The rules are in `geometry.rs`,
//! `visibility.rs` and `keyboard.rs`; this follows Windows and applies them.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, Sender};
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

use crate::geometry::{FRAME_CSS, Part, Rect, part_at, top_centre};
use crate::keyboard::{Ask, Keyboard, heir};
use crate::on_top::{Climb, covered};
use crate::visibility::{Presence, as_wanted, presence_on};
use crate::{Island, trace, tray, win32};

const POINTER_EVERY: Duration = Duration::from_millis(40);
/// While the pointer moves near the island, so that it is seen sooner as it comes onto it.
const POINTER_NEAR: Duration = Duration::from_millis(15);
/// Windows tells when a window changes (`win32::follow_windows`), and the loop sees the front window change
/// size. With neither, the windows are still looked at this often, for example for a window behind the
/// front one that changes size.
const WINDOWS_EVERY: Duration = Duration::from_secs(2);
/// While windows change quickly, for example one dragged, they are looked at no more often than this:
/// looking at them takes about 0.35 ms.
const WINDOWS_SOONEST: Duration = Duration::from_millis(110);

/// Whether to look at the windows now, `since` the last time; `None` if they never were.
fn look_at_windows(since: Option<Duration>, changed: bool) -> bool {
    since.is_none_or(|since| since >= WINDOWS_EVERY || (changed && since >= WINDOWS_SOONEST))
}

/// A pointer arriving with a button held is dragging something, perhaps a window
/// to the snap bar Windows shows in the same place: the island stays out of the way.
/// Dragged files are welcome; the caller does not count them as held.
fn pointer_on(before: Option<Part>, hit: Option<Part>, button_down: bool) -> Option<Part> {
    if button_down && before.is_none() { None } else { hit }
}

fn place(window: &WebviewWindow, monitor: Rect, scale: f64) -> tauri::Result<()> {
    let r = top_centre(monitor, scale, FRAME_CSS);
    window.set_position(PhysicalPosition::new(r.left, r.top))?;
    window.set_size(PhysicalSize::new(r.width() as u32, r.height() as u32))
}

/// Whether the window, now at `area`, is somewhere else than it was `placed`. When a monitor comes or goes, or another one
/// becomes the main one, Windows moves the windows along with their old monitor, also after the island was placed. The island
/// would then be drawn on one monitor and wait for the pointer on another.
fn moved_away(area: Option<Rect>, placed: Option<(Rect, f64)>) -> bool {
    matches!((area, placed), (Some(area), Some((monitor, scale))) if area != top_centre(monitor, scale, FRAME_CSS))
}

fn give_keyboard_back(previous: isize, island: isize) {
    let ready = win32::takes_keyboard(previous);
    // Listing the windows takes about 0.35 ms: only when they are needed.
    let windows = if ready { Vec::new() } else { win32::visible_windows(island).all };
    let windows: Vec<_> = windows.iter().map(|w| (w.hwnd, win32::always_on_top(w.hwnd))).collect();
    win32::focus_window(heir(previous, ready, &windows).unwrap_or_else(win32::desktop));
}

/// What wakes the window loop: the time for the next pointer check, or an ask for the keyboard.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wake {
    Tick,
    Ask(Ask),
}

/// Sends a `Tick` every `POINTER_EVERY`, or `POINTER_NEAR` while `near`, until nobody listens.
///
/// A thread of its own because `thread::sleep` keeps time to the millisecond, while a wait with a time
/// limit (`recv_timeout`) ends on Windows's coarse timer: 40 ms became 50 on the median and up to 61.
fn tick(wakes: Sender<Wake>, near: Arc<AtomicBool>) {
    while wakes.send(Wake::Tick).is_ok() {
        thread::sleep(if near.load(Ordering::Relaxed) { POINTER_NEAR } else { POINTER_EVERY });
    }
}

/// Waits for the next wake, and returns the last ask among the wakes that came together.
fn wait(wakes: &Receiver<Wake>) -> Option<Ask> {
    let Ok(first) = wakes.recv() else {
        // Nothing can wake the loop any more; keep the pace instead of spinning.
        thread::sleep(POINTER_EVERY);
        return None;
    };
    std::iter::once(first)
        .chain(wakes.try_iter())
        .filter_map(|wake| match wake {
            Wake::Ask(ask) => Some(ask),
            Wake::Tick => None,
        })
        .last()
}

/// Follows the screen, the open windows, the pointer and the keyboard until the app ends.
/// An ask for the keyboard wakes it at once instead of waiting for the next pointer check.
pub fn follow(app: AppHandle, window: WebviewWindow, hwnd: isize, wakes: Receiver<Wake>) {
    let island = app.state::<Island>();
    let tray = app.state::<tray::Keeper>();
    let ticks = island.wake.clone();
    let near = Arc::new(AtomicBool::new(false));
    thread::spawn({
        let near = near.clone();
        move || tick(ticks, near)
    });
    let mut pointed = None;
    let mut placed: Option<(Rect, f64)> = None;
    // How the island shows by the open windows alone, from the last time they were looked at.
    let mut by_windows = Presence::Normal;
    let mut shown = false;
    let mut climb = Climb::default();
    let mut now = *island.status.lock().unwrap();
    let mut keyboard = Keyboard::Elsewhere;
    // The window that had the keyboard before the island.
    let mut previous = 0;
    let mut first = true;
    let mut catching = false;
    // The window in front, as it was at the last turn.
    let mut front = None;
    // When the windows were last looked at, and whether anything changed since.
    let mut looked: Option<Instant> = None;
    let mut changed = false;
    let mut asked = None;
    loop {
        // Until the web side has drawn once the window stays hidden, and an ask for the keyboard waits:
        // Windows gives a hidden window no focus.
        let drawn = island.drawn.load(Ordering::Relaxed);
        let ask = if drawn { asked.take() } else { None };
        if let Some(ask) = ask {
            trace::mark("ask", format_args!("{ask:?}"));
        }
        let focused = win32::focused_window();
        let had = keyboard;
        keyboard = keyboard.next(ask, focused == hwnd);
        if keyboard == Keyboard::Here && had != Keyboard::Here {
            trace::mark("keyboard-here", "");
        }
        now.keyboard = keyboard != Keyboard::Elsewhere;
        island.typing.store(if focused == hwnd { previous } else { focused }, Ordering::Relaxed);
        let coming = now.keyboard && had == Keyboard::Elsewhere;
        changed |= island.windows_changed.swap(false, Ordering::Relaxed);
        // Going full screen or maximised sends no event the hook listens for.
        let outline = win32::outline(focused);
        changed |= outline != front;
        front = outline;
        let moved = moved_away(win32::outline(hwnd).map(|w| w.area), placed);
        changed |= moved;
        let mut under = false;
        if look_at_windows(looked.map(|at| at.elapsed()), changed) {
            (looked, changed) = (Some(Instant::now()), false);
            if let Some(at) = win32::primary_monitor().filter(|at| moved || placed != Some(*at)) {
                // Tried again next time if Windows is still changing the display.
                placed = place(&window, at.0, at.1).is_ok().then_some(at);
                trace::mark("placed", format_args!("{at:?}"));
            }
            if let Some((monitor, scale)) = placed {
                // While the island has the keyboard, the window it came from still counts as the front one.
                let front = if focused == hwnd { previous } else { focused };
                let windows = win32::visible_windows(hwnd);
                by_windows = presence_on(monitor, &windows.all, front);
                under = covered(top_centre(monitor, scale, FRAME_CSS), &windows.all[..windows.above]);
            }
        }
        // At every turn: the shortcut brings the island over a full screen at once, without looking at
        // the windows again first, and giving the keyboard back hides it again at once.
        let over_maximised = island.settings.lock().unwrap().over_maximised;
        let (muted, hidden) = tray.muted_and_hidden();
        now.muted = muted;
        now.presence = as_wanted(by_windows, over_maximised, hidden, now.keyboard);
        let show = drawn && placed.is_some() && now.presence != Presence::Hidden;
        if show != shown {
            // Always through Tauri: it keeps its own record of whether the window
            // shows, and applies that again whenever anything else changes.
            let done = if show { window.show() } else { window.hide() };
            if done.is_ok() {
                shown = show;
                trace::mark(if show { "shown" } else { "hidden" }, "");
            }
            if shown {
                win32::keep_on_top(hwnd);
            }
        } else if shown && under && climb.due(Instant::now()) {
            win32::keep_on_top(hwnd);
            trace::mark("raised", "");
        }
        // Nothing to point at while the island is hidden.
        let mut catch = None;
        let pointer = match placed.filter(|_| shown) {
            Some((monitor, scale)) => {
                let at = win32::pointer();
                let hit = at.and_then(|at| part_at(monitor, scale, &island.regions.lock().unwrap(), at));
                let area = top_centre(monitor, scale, FRAME_CSS);
                near.store(hit.is_none() && at != pointed && at.is_some_and(|(x, y)| area.contains(x, y)), Ordering::Relaxed);
                pointed = at;
                let held = win32::button_down();
                let files = island.files_over.load(Ordering::Relaxed);
                // Not for a press that began on the island, nor for what is dragged out of it.
                let dragged_here = held && hit.is_some() && (files || now.pointer.is_none());
                catch = (dragged_here && !island.dragging.load(Ordering::Relaxed)).then_some(area);
                pointer_on(now.pointer, hit, held && !files)
            }
            None => {
                near.store(false, Ordering::Relaxed);
                None
            }
        };
        if pointer != now.pointer {
            trace::mark("pointer", format_args!("{pointer:?}"));
        }
        now.pointer = pointer;
        let before = std::mem::replace(&mut *island.status.lock().unwrap(), now);
        if std::mem::take(&mut first) || before.pointer != now.pointer {
            // Beside the island, clicks belong to the app below.
            let _ = window.set_ignore_cursor_events(now.pointer.is_none());
        }
        // Something dragged here does not open the island, but Windows asks the catcher whether it takes files (`files_over`
        // in lib.rs). A window being moved or a text being selected keeps the pointer for itself, so it notices nothing.
        if catch.is_some() != catching {
            catching = catch.is_some();
            win32::lay_catcher(island.catcher.load(Ordering::Relaxed), catch);
        }
        if before != now {
            let _ = app.emit("island://status", now);
            trace::mark("status", format_args!("{now:?}"));
        }
        // After the status: taking the focus keeps the main thread and the page busy for about 10 ms, and a
        // status sent behind it waited for that. Giving it back still delays the status, as Windows hands
        // the island its activation messages before the status. See docs/planning/performance.md.
        if coming {
            if focused != hwnd {
                previous = focused;
            }
            let _ = window.set_focusable(true);
            let _ = window.set_focus();
            trace::mark("focus-asked", "");
        } else if !now.keyboard && had != Keyboard::Elsewhere {
            // From now on a click on the island leaves the keyboard where it is.
            let _ = window.set_focusable(false);
            if focused == hwnd {
                give_keyboard_back(previous, hwnd);
                trace::mark("focus-returned", "");
            }
        } else if !now.keyboard && focused == hwnd {
            // Nobody asked: when a window closes, Windows gives its focus to the one that had it before,
            // and that may be the island, although it is not focusable. The window that had it is gone.
            give_keyboard_back(0, hwnd);
            trace::mark("focus-refused", "");
        }
        asked = wait(&wakes).or(asked);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_are_looked_at_when_told_but_not_too_often() {
        assert!(look_at_windows(None, false));
        assert!(look_at_windows(Some(WINDOWS_SOONEST), true));
        assert!(!look_at_windows(Some(WINDOWS_SOONEST / 2), true));
        assert!(!look_at_windows(Some(WINDOWS_SOONEST), false));
        assert!(look_at_windows(Some(WINDOWS_EVERY), false));
    }

    #[test]
    fn a_window_that_windows_moved_is_noticed() {
        // An external monitor above the laptop's own became the main one, and the window stayed with the laptop's.
        let external = Rect { left: 0, top: 0, right: 1920, bottom: 1080 };
        let laptop = Rect { left: 0, top: 1080, right: 1920, bottom: 2280 };
        let on = |monitor, scale| Some(top_centre(monitor, scale, FRAME_CSS));
        assert!(moved_away(on(laptop, 1.0), Some((external, 1.0))));
        assert!(!moved_away(on(external, 1.0), Some((external, 1.0))));
        // Still as large as on a monitor of another scale.
        assert!(moved_away(on(external, 1.0), Some((external, 1.25))));
        // Not placed yet, or the window is gone.
        assert!(!moved_away(on(laptop, 1.0), None));
        assert!(!moved_away(None, Some((external, 1.0))));
    }

    #[test]
    fn something_dragged_onto_the_island_does_not_open_it() {
        assert_eq!(pointer_on(None, Some(Part::Island), true), None);
        assert_eq!(pointer_on(None, Some(Part::Island), false), Some(Part::Island));
    }

    #[test]
    fn the_last_of_asks_that_came_together_counts() {
        let (wake, wakes) = std::sync::mpsc::channel();
        for w in [Wake::Ask(Ask::Take), Wake::Tick, Wake::Ask(Ask::Release), Wake::Tick] {
            wake.send(w).unwrap();
        }
        assert_eq!(wait(&wakes), Some(Ask::Release));
        wake.send(Wake::Tick).unwrap();
        assert_eq!(wait(&wakes), None);
    }

    #[test]
    fn an_ask_wakes_the_loop_at_once() {
        let (wake, wakes) = std::sync::mpsc::channel();
        let started = std::time::Instant::now();
        thread::spawn(move || wake.send(Wake::Ask(Ask::Toggle)).unwrap());
        assert_eq!(wait(&wakes), Some(Ask::Toggle));
        assert!(started.elapsed() < POINTER_EVERY);
    }

    #[test]
    fn ticks_keep_the_pace() {
        let (wake, wakes) = std::sync::mpsc::channel();
        thread::spawn(move || tick(wake, Arc::default()));
        let started = std::time::Instant::now();
        for _ in 0..10 {
            assert_eq!(wait(&wakes), None);
        }
        // Nine gaps; Windows's coarse timer would make them about ten milliseconds longer each.
        let took = started.elapsed();
        assert!(took >= POINTER_EVERY * 9 && took < POINTER_EVERY * 10, "{took:?}");
    }

    #[test]
    fn a_press_that_began_on_the_island_stays_on_it() {
        assert_eq!(pointer_on(Some(Part::Island), Some(Part::Island), true), Some(Part::Island));
        assert_eq!(pointer_on(Some(Part::Island), None, true), None);
    }
}
