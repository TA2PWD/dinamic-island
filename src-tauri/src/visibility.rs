//! How the island shows on a monitor, worked out from the windows open on it.
//! No Windows calls here; `win32.rs` gathers the windows.
//!
//! - The front window fills the whole monitor (a game, a video, a slideshow, a browser
//!   in full screen): the island hides. One behind another window does not count.
//! - A maximised window on the monitor: the island shrinks to a thin line, so it
//!   does not cover that window's title bar.
//!   The settings can make this the usual island, or none.
//! - Otherwise it shows as usual.

use serde::Serialize;

use crate::geometry::Rect;
use crate::settings::OverMaximised;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Presence {
    Normal,
    Slim,
    Hidden,
}

/// What the rules need to know about one window that someone can see.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Seen {
    /// Windows's handle of it, to tell which one is in front.
    pub hwnd: isize,
    pub area: Rect,
    pub maximised: bool,
    /// It has a title bar or a sizing border.
    pub framed: bool,
}

impl Seen {
    fn fills(&self, monitor: Rect) -> bool {
        // A maximised window also covers the monitor when the taskbar hides itself,
        // but keeps its frame. A browser that goes from maximised to full screen still
        // counts as maximised for Windows and only loses the frame.
        self.area.covers(&monitor) && !(self.maximised && self.framed)
    }

    fn is_on(&self, monitor: Rect) -> bool {
        let (x, y) = ((self.area.left + self.area.right) / 2, (self.area.top + self.area.bottom) / 2);
        monitor.contains(x, y)
    }
}

/// `windows` from the top one down; `focused` is the window that typing goes to.
///
/// The front window is the focused one. When that is not among the windows on this monitor (it is on
/// another monitor, or it is the desktop or the taskbar), the top one on this monitor stands in for it:
/// a video stays in full screen while the user works on the other monitor.
pub fn presence_on(monitor: Rect, windows: &[Seen], focused: isize) -> Presence {
    let mut here = windows.iter().filter(|w| w.fills(monitor) || w.is_on(monitor));
    let front = here.clone().find(|w| w.hwnd == focused).or_else(|| here.clone().next());
    if front.is_some_and(|w| w.fills(monitor)) {
        Presence::Hidden
    } else if here.any(|w| w.maximised && !w.fills(monitor)) {
        // A browser in full screen behind the front window may still count as maximised, but has no
        // title bar to keep clear.
        Presence::Slim
    } else {
        Presence::Normal
    }
}

/// What the user makes of it. An island called with the shortcut shows even over a
/// full screen, and while it is `hidden` from the tray.
pub fn as_wanted(presence: Presence, over_maximised: OverMaximised, hidden: bool, called: bool) -> Presence {
    let presence = match (presence, over_maximised) {
        _ if hidden => Presence::Hidden,
        (Presence::Slim, OverMaximised::Notch) => Presence::Normal,
        (Presence::Slim, OverMaximised::Hidden) => Presence::Hidden,
        (presence, _) => presence,
    };
    if called && presence == Presence::Hidden { Presence::Normal } else { presence }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MONITOR: Rect = Rect { left: 0, top: 0, right: 1920, bottom: 1080 };
    const OTHER: Rect = Rect { left: 1920, top: 0, right: 3840, bottom: 1080 };

    fn window(area: Rect) -> Seen {
        Seen { hwnd: 1, area, maximised: false, framed: true }
    }

    #[test]
    fn shows_as_usual_with_nothing_open() {
        assert_eq!(presence_on(MONITOR, &[], 0), Presence::Normal);
    }

    #[test]
    fn shows_as_usual_beside_an_ordinary_window() {
        let w = window(Rect { left: 100, top: 0, right: 900, bottom: 700 });
        assert_eq!(presence_on(MONITOR, &[w], w.hwnd), Presence::Normal);
    }

    #[test]
    fn is_a_thin_line_over_a_maximised_window() {
        // Windows puts the sizing border of a maximised window off the screen.
        let w = Seen { maximised: true, ..window(Rect { left: -8, top: -8, right: 1928, bottom: 1040 }) };
        assert_eq!(presence_on(MONITOR, &[w], w.hwnd), Presence::Slim);
    }

    #[test]
    fn hides_for_a_window_filling_the_monitor() {
        let w = window(MONITOR);
        assert_eq!(presence_on(MONITOR, &[w], w.hwnd), Presence::Hidden);
    }

    #[test]
    fn hides_for_a_maximised_browser_gone_full_screen() {
        let w = Seen { maximised: true, framed: false, ..window(MONITOR) };
        assert_eq!(presence_on(MONITOR, &[w], w.hwnd), Presence::Hidden);
    }

    #[test]
    fn only_the_front_window_hides_it() {
        let full = window(MONITOR);
        let small = Seen { hwnd: 2, ..window(Rect { left: 100, top: 100, right: 900, bottom: 700 }) };
        let max = Seen { hwnd: 3, maximised: true, ..window(MONITOR) };
        assert_eq!(presence_on(MONITOR, &[small, full], small.hwnd), Presence::Normal);
        assert_eq!(presence_on(MONITOR, &[max, full], max.hwnd), Presence::Slim);
        assert_eq!(presence_on(MONITOR, &[full, max], full.hwnd), Presence::Hidden);
        // An always-on-top window above the one in use.
        assert_eq!(presence_on(MONITOR, &[small, full], full.hwnd), Presence::Hidden);
    }

    #[test]
    fn a_full_screen_browser_behind_is_not_a_maximised_window() {
        let browser = Seen { maximised: true, framed: false, ..window(MONITOR) };
        let small = Seen { hwnd: 2, ..window(Rect { left: 100, top: 100, right: 900, bottom: 700 }) };
        assert_eq!(presence_on(MONITOR, &[small, browser], small.hwnd), Presence::Normal);
    }

    #[test]
    fn the_top_window_of_the_monitor_counts_while_another_place_has_the_focus() {
        let full = window(MONITOR);
        let elsewhere = Seen { hwnd: 2, ..window(OTHER) };
        let small = Seen { hwnd: 3, ..window(Rect { left: 100, top: 100, right: 900, bottom: 700 }) };
        assert_eq!(presence_on(MONITOR, &[elsewhere, full], elsewhere.hwnd), Presence::Hidden);
        // The desktop or the taskbar, which are not among the windows.
        assert_eq!(presence_on(MONITOR, &[full, small], 99), Presence::Hidden);
        assert_eq!(presence_on(MONITOR, &[small, full], 99), Presence::Normal);
    }

    #[test]
    fn a_maximised_window_as_big_as_the_monitor_is_only_maximised() {
        // With the taskbar set to hide itself, a maximised window covers the monitor.
        let w = Seen { maximised: true, ..window(Rect { left: -8, top: -8, right: 1928, bottom: 1088 }) };
        assert_eq!(presence_on(MONITOR, &[w], w.hwnd), Presence::Slim);
    }

    #[test]
    fn a_window_smaller_than_the_monitor_does_not_hide_it() {
        let w = window(Rect { left: 0, top: 0, right: 1920, bottom: 1000 });
        assert_eq!(presence_on(MONITOR, &[w], w.hwnd), Presence::Normal);
    }

    #[test]
    fn windows_on_another_monitor_do_not_count() {
        let full = window(OTHER);
        let max = Seen { maximised: true, ..window(OTHER) };
        assert_eq!(presence_on(MONITOR, &[full, max], full.hwnd), Presence::Normal);
    }

    #[test]
    fn the_settings_choose_what_shows_over_a_maximised_window() {
        assert_eq!(as_wanted(Presence::Slim, OverMaximised::Line, false, false), Presence::Slim);
        assert_eq!(as_wanted(Presence::Slim, OverMaximised::Notch, false, false), Presence::Normal);
        assert_eq!(as_wanted(Presence::Slim, OverMaximised::Hidden, false, false), Presence::Hidden);
        assert_eq!(as_wanted(Presence::Hidden, OverMaximised::Notch, false, false), Presence::Hidden);
    }

    #[test]
    fn the_shortcut_brings_it_over_anything() {
        assert_eq!(as_wanted(Presence::Hidden, OverMaximised::Line, false, true), Presence::Normal);
        assert_eq!(as_wanted(Presence::Slim, OverMaximised::Hidden, false, true), Presence::Normal);
        assert_eq!(as_wanted(Presence::Slim, OverMaximised::Line, false, true), Presence::Slim);
    }

    #[test]
    fn hidden_from_the_tray_it_shows_only_when_called() {
        for presence in [Presence::Normal, Presence::Slim, Presence::Hidden] {
            assert_eq!(as_wanted(presence, OverMaximised::Notch, true, false), Presence::Hidden);
            assert_eq!(as_wanted(presence, OverMaximised::Line, true, true), Presence::Normal);
        }
    }
}
