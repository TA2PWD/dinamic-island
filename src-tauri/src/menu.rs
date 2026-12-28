//! The menu of the tray icon, in a small window of its own with its own page (`src/menu/`).
//!
//! It must open when the island's page is stuck, so nothing here waits for that one, and only so long for its own: without
//! an answer the plain menu of Windows opens instead. See docs/systems/tray.md.

use std::sync::Mutex;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::tray::TrayIcon;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::geometry::{MENU_WINDOW_CSS, Rect, behind_menu, menu_at};
use crate::losses::{self, Loss};
use crate::tray::{self, Action};
use crate::{trace, win32};

pub const LABEL: &str = "menu";

/// How long its page may take to draw the menu: the first time, when Windows has to make the window and the page, and after.
const FIRST: Duration = Duration::from_secs(5);
const AGAIN: Duration = Duration::from_millis(700);
/// While it is open, it is seen this often whether the user has turned to something else.
const LOOK_EVERY: Duration = Duration::from_millis(40);
/// The window hides once the menu has shrunk away (`--motion-menu-out`), and a little later: a window shows its last picture for a
/// moment when it is back, and that must be an empty one.
const LEAVING: Duration = Duration::from_millis(200);

pub enum Wake {
    /// Above the icon, whose place on the screen this is.
    Open(Rect),
    /// The page has drawn this opening.
    Drawn(u32),
    Act(Action),
    Close,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Phase {
    /// The window does not show yet.
    #[default]
    Drawing,
    Open,
    Closing,
}

/// What the menu has become: a question before the app closes.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
struct Asking {
    /// The app opens again at once.
    restart: bool,
    /// As things were when the row was pressed: the question does not change under the pointer.
    losses: Vec<Loss>,
}

/// Sent to the menu's page as `island://menu`; the same as in src/menu/store.ts.
#[derive(Clone, Debug, Default, Serialize)]
pub struct Shown {
    /// Counts the times it opened; none while it is closed.
    opening: Option<u32>,
    phase: Phase,
    /// Under the icon instead of above it, for a taskbar at the top.
    below: bool,
    /// How far from its left side the icon is, in CSS pixels.
    from: f64,
    /// The size of the picture of what is behind it.
    behind: (i32, i32),
    asking: Option<Asking>,
}

pub struct Keeper {
    shown: Mutex<Shown>,
    /// Small and coarse, for the glass of an island that is hidden. Only while the menu is open, and only in memory.
    behind: Mutex<Vec<u8>>,
    wake: Sender<Wake>,
}

impl Keeper {
    pub fn new(wake: Sender<Wake>) -> Self {
        Self { shown: Mutex::default(), behind: Mutex::default(), wake }
    }

    pub fn wake(&self, wake: Wake) {
        // Fails only once `follow` has ended.
        let _ = self.wake.send(wake);
    }

    pub fn shown(&self) -> Shown {
        self.shown.lock().unwrap().clone()
    }

    pub fn behind(&self) -> Vec<u8> {
        self.behind.lock().unwrap().clone()
    }
}

/// The menu closes when typing has gone elsewhere, once it was here, and at a press beside it.
fn left(had_focus: bool, focused: isize, own: isize, pressed_beside: bool) -> bool {
    // 0 while Windows moves between two windows.
    pressed_beside || (had_focus && focused != own && focused != 0)
}

struct Open {
    number: u32,
    since: Instant,
    /// How long the page may take to draw it.
    patience: Duration,
    area: Rect,
    on_screen: bool,
    had_focus: bool,
    /// The window that typing went to before.
    former: isize,
}

struct Menu<'a> {
    app: &'a AppHandle,
    icon: &'a TrayIcon,
    /// Made when it is first wanted: who never opens the menu pays nothing for it.
    window: Option<(WebviewWindow, isize)>,
    open: Option<Open>,
    /// When it was closed: it is still to be seen for a moment.
    leaving: Option<Instant>,
    count: u32,
}

impl Menu<'_> {
    fn build(&self) -> Result<(WebviewWindow, isize), String> {
        let built = WebviewWindowBuilder::new(self.app, LABEL, WebviewUrl::App("menu.html".into()))
            .title("Dinamic Island")
            .inner_size(MENU_WINDOW_CSS.0, MENU_WINDOW_CSS.1)
            .visible(false)
            .focused(false)
            .transparent(true)
            .decorations(false)
            .shadow(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .build()
            .map_err(|error| error.to_string())?;
        let hwnd = built.hwnd().map_err(|error| error.to_string())?.0 as isize;
        Ok((built, hwnd))
    }

    /// Asks the page to draw it; `drawn` shows the window.
    fn open(&mut self, icon: Rect) -> Result<(), String> {
        self.close();
        self.hide();
        trace::mark("menu", "asked");
        let former = win32::focused_window();
        let (screen, work, scale) = win32::monitor_at(icon.left, icon.top).ok_or("the screen of the icon is not known")?;
        let place = menu_at(icon, work, scale);
        let (area, size) = behind_menu(place.menu, screen, scale);
        let picture = win32::picture_of_screen(area, size).unwrap_or_default();
        let mut patience = AGAIN;
        if self.window.is_none() {
            patience = FIRST;
            self.window = Some(self.build()?);
        }
        let (window, _) = self.window.as_ref().unwrap();
        let at = place.window;
        window.set_position(PhysicalPosition::new(at.left, at.top)).map_err(|error| error.to_string())?;
        window.set_size(PhysicalSize::new(at.width() as u32, at.height() as u32)).map_err(|error| error.to_string())?;
        self.count += 1;
        self.open = Some(Open { number: self.count, since: Instant::now(), patience, area: at, on_screen: false, had_focus: false, former });
        *self.app.state::<Keeper>().behind.lock().unwrap() = picture;
        self.tell(|shown| *shown = Shown { opening: Some(self.count), phase: Phase::Drawing, below: place.below, from: place.from, behind: size, asking: None });
        Ok(())
    }

    fn tell(&self, change: impl FnOnce(&mut Shown)) {
        let shown = {
            let keeper = self.app.state::<Keeper>();
            let mut shown = keeper.shown.lock().unwrap();
            change(&mut shown);
            shown.clone()
        };
        let _ = self.app.emit("island://menu", shown);
    }

    fn drawn(&mut self, number: u32) {
        let (Some(open), Some((window, _))) = (&mut self.open, &self.window) else { return };
        if open.number != number || open.on_screen {
            return;
        }
        open.on_screen = window.show().is_ok();
        let _ = window.set_focus();
        // Only now does it grow: before, nobody would see it.
        self.tell(|shown| shown.phase = Phase::Open);
        trace::mark("menu", "shown");
    }

    /// One that closed meanwhile does not come back to ask, and nothing is lost unasked.
    fn ask(&self, action: Action, losses: Vec<Loss>) {
        if self.open.is_some() {
            self.tell(|shown| shown.asking = Some(Asking { restart: action == Action::Restart, losses }));
            trace::mark("menu", "asks");
        }
    }

    /// Typing goes back to where it was at once, unless the user has turned to something else already. The window hides later.
    fn close(&mut self) {
        let Some(open) = self.open.take() else { return };
        let Some((_, hwnd)) = &self.window else { return };
        if win32::focused_window() == *hwnd && win32::takes_keyboard(open.former) {
            win32::focus_window(open.former);
        }
        self.app.state::<Keeper>().behind.lock().unwrap().clear();
        self.tell(|shown| shown.phase = Phase::Closing);
        self.leaving = Some(Instant::now());
        trace::mark("menu", "closed");
    }

    fn hide(&mut self) {
        if self.leaving.take().is_none() {
            return;
        }
        self.tell(|shown| *shown = Shown::default());
        if let Some((window, _)) = &self.window {
            let _ = window.hide();
        }
        trace::mark("menu", "hidden");
    }

    /// Its own page cannot be used either.
    fn give_up(&mut self, error: &str) {
        eprintln!("the menu could not be drawn, the one of Windows opens: {error}");
        self.close();
        self.hide();
        if let Some((window, _)) = self.window.take() {
            let _ = window.destroy();
        }
        if let Err(error) = tray::open_plain_menu(self.app, self.icon) {
            eprintln!("the menu of Windows could not open: {error}");
        }
    }

    fn look(&mut self) {
        if self.leaving.is_some_and(|since| since.elapsed() >= LEAVING) {
            self.hide();
        }
        let (Some(open), Some((_, hwnd))) = (&mut self.open, &self.window) else { return };
        if !open.on_screen {
            if open.since.elapsed() >= open.patience {
                self.give_up("its page does not answer");
            }
            return;
        }
        let focused = win32::focused_window();
        open.had_focus |= focused == *hwnd;
        let beside = win32::button_down() && win32::pointer().is_some_and(|(x, y)| !open.area.contains(x, y));
        if left(open.had_focus, focused, *hwnd, beside) {
            self.close();
        }
    }
}

/// Opens and closes the menu until the app ends.
pub fn follow(app: &AppHandle, icon: &TrayIcon, wakes: &Receiver<Wake>) {
    let mut menu = Menu { app, icon, window: None, open: None, leaving: None, count: 0 };
    loop {
        let wake = if menu.open.is_some() || menu.leaving.is_some() { wakes.recv_timeout(LOOK_EVERY) } else { wakes.recv().map_err(|_| RecvTimeoutError::Disconnected) };
        match wake {
            Ok(Wake::Open(icon)) => {
                if let Err(error) = menu.open(icon) {
                    menu.give_up(&error);
                }
            }
            Ok(Wake::Drawn(number)) => menu.drawn(number),
            Ok(Wake::Act(action)) => {
                let losses = losses::of(app, action);
                if !losses.is_empty() {
                    menu.ask(action, losses);
                } else {
                    // A switch stays in sight, to show what it became.
                    if !action.is_switch() {
                        menu.close();
                    }
                    tray::act(app, action);
                }
            }
            Ok(Wake::Close) => menu.close(),
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        menu.look();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_closes_when_the_user_turns_to_something_else() {
        assert!(!left(true, 7, 7, false));
        assert!(left(true, 8, 7, false));
        assert!(left(true, 7, 7, true));
        // Windows is between two windows.
        assert!(!left(true, 0, 7, false));
    }

    #[test]
    fn it_does_not_close_before_it_has_the_keyboard() {
        assert!(!left(false, 8, 7, false));
        // Windows may never give it, and then a press beside it closes it.
        assert!(left(false, 8, 7, true));
    }
}
