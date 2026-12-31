//! The icon beside the clock, its menu, and the watch over the island's page: whether it still answers.
//!
//! The menu is there for the moment the page is stuck, so nothing here waits for it. See docs/systems/tray.md.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, include_image};

use crate::geometry::Rect;
use crate::keyboard::Ask;
use crate::settings::Settings;
use crate::{Island, ask_keyboard, language, losses, menu, old_name, settings, texts, timers, win32};

const DAY: i64 = 24 * 60;

// --- Muting --------------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Length {
    HalfHour,
    Hour,
    /// Until the quiet hours end next, whether or not they are on.
    Tomorrow,
}

/// "08:30" as minutes after midnight.
fn minutes(time: &str) -> Option<i64> {
    let (hour, minute) = time.split_once(':')?;
    let (hour, minute) = (hour.parse::<i64>().ok()?, minute.parse::<i64>().ok()?);
    ((0..24).contains(&hour) && (0..60).contains(&minute)).then_some(hour * 60 + minute)
}

impl Length {
    /// When muting for this long ends. Both times are what the clock on the wall shows (`win32::local_minutes`), so that it
    /// ends at the very time the menu tells. `morning` is the end of the quiet hours.
    fn end(self, now: i64, morning: &str) -> i64 {
        match self {
            Self::HalfHour => now + 30,
            Self::Hour => now + 60,
            Self::Tomorrow => {
                let morning = minutes(morning).unwrap_or(8 * 60);
                // Not shorter than the hour above it in the menu.
                let soonest = now + 60;
                soonest + (morning - soonest).rem_euclid(DAY)
            }
        }
    }
}

/// The time inside "until": "21.09'a", "21:09". The same rule as `clockUntil` in src/island/clock.ts.
fn until(at: i64, language: &str, hour12: bool) -> String {
    const ONES: [&str; 10] = ["a", "e", "ye", "e", "e", "e", "ya", "ye", "e", "a"];
    const TENS: [&str; 6] = ["a", "a", "ye", "a", "a", "ye"];
    let turkish = language == "tr";
    let (day_hour, minute) = (at.rem_euclid(DAY) / 60, at.rem_euclid(60));
    let hour = if hour12 { (day_hour + 11) % 12 + 1 } else { day_hour };
    let point = if turkish { '.' } else { ':' };
    let time = match (hour12, turkish, day_hour < 12) {
        (false, ..) => format!("{hour:02}{point}{minute:02}"),
        (true, true, morning) => format!("{} {hour}{point}{minute:02}", if morning { "ÖÖ" } else { "ÖS" }),
        (true, false, morning) => format!("{hour}{point}{minute:02} {}", if morning { "am" } else { "pm" }),
    };
    if !turkish {
        return time;
    }
    let said = if minute == 0 { hour } else { minute } as usize;
    let ending = if said.is_multiple_of(10) { TENS[said / 10] } else { ONES[said % 10] };
    format!("{time}'{ending}")
}

// --- The watch over the page ---------------------------------------------------------------

/// How often the page is asked whether it is there.
const ASK_EVERY: Duration = Duration::from_secs(5);
/// Silent for this long, the page is taken for stuck.
const SILENT: Duration = Duration::from_secs(10);
/// At the start of the app, which is also the start of the computer, the first drawing may take longer.
const FIRST: Duration = Duration::from_secs(30);
/// Two looks this far apart: the computer slept in between, or was too busy to tell anything about the page.
const ASLEEP: Duration = Duration::from_secs(12);
/// Having answered for this long after a refresh, the page may be refreshed by itself again.
const HEALTHY: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Verdict {
    /// Draw the page anew.
    Refresh,
    /// That was tried and did not help: the user has to know.
    Stuck,
    Back,
}

/// Times are counted from the start of the app.
struct Watch {
    /// When the page last answered, or was given a new start.
    heard: Duration,
    looked: Duration,
    patience: Duration,
    refreshed: Option<Duration>,
    stuck: bool,
}

impl Watch {
    fn new() -> Self {
        Self { heard: Duration::ZERO, looked: Duration::ZERO, patience: FIRST, refreshed: None, stuck: false }
    }

    /// `answered`: the page has, since the last look.
    fn look(&mut self, now: Duration, answered: bool) -> Option<Verdict> {
        let slept = now - self.looked > ASLEEP;
        self.looked = now;
        if answered {
            (self.heard, self.patience) = (now, SILENT);
            if self.refreshed.is_some_and(|at| now - at >= HEALTHY) {
                self.refreshed = None;
            }
            return std::mem::take(&mut self.stuck).then_some(Verdict::Back);
        }
        if slept {
            self.heard = now;
        }
        if self.stuck || now - self.heard < self.patience {
            return None;
        }
        if self.refreshed.is_some() {
            self.stuck = true;
            return Some(Verdict::Stuck);
        }
        Some(Verdict::Refresh)
    }

    /// The page was drawn anew, by itself or by the user: it has time to answer again.
    fn refreshed(&mut self, now: Duration) {
        *self = Self { heard: now, looked: now, patience: SILENT, refreshed: Some(now), stuck: false };
    }
}

// --- When WebView2 itself is gone ----------------------------------------------------------

/// Set for the next start when the app starts itself again.
const BY_ITSELF: &str = "KNOLL_STARTED_BY_ITSELF";

/// Whether the app started itself again, asked once: the programs it opens do not inherit the mark.
fn started_by_itself() -> bool {
    let is = std::env::var_os(BY_ITSELF).is_some();
    // SAFETY: Windows lets several threads use the environment at once.
    unsafe { std::env::remove_var(BY_ITSELF) };
    is
}

fn start_again(app: &AppHandle) -> ! {
    // SAFETY: as above.
    unsafe { std::env::set_var(BY_ITSELF, "1") };
    app.restart()
}

/// `up`: how long the app has run. Starting again did not help if WebView2 ended again this soon: the app does not go on
/// trying for ever.
fn in_vain(by_itself: bool, up: Duration) -> bool {
    by_itself && up < HEALTHY
}

// --- The menu ------------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    Open,
    Mute(Length),
    Unmute,
    Hide,
    StartWithWindows,
    Refresh,
    Restart,
    Quit,
    /// Once the user was asked about what is lost (`losses.rs`).
    RestartAnyway,
    QuitAnyway,
}

impl Action {
    pub fn named(name: &str) -> Option<Self> {
        ACTIONS.iter().find(|(own, _)| *own == name).map(|(_, action)| *action)
    }

    pub fn is_switch(self) -> bool {
        matches!(self, Self::Hide | Self::StartWithWindows)
    }
}

/// Their names in the menu, and the keys of their texts under "tray".
const ACTIONS: [(&str, Action); 12] = [
    ("open", Action::Open),
    ("halfHour", Action::Mute(Length::HalfHour)),
    ("hour", Action::Mute(Length::Hour)),
    ("tomorrow", Action::Mute(Length::Tomorrow)),
    ("unmute", Action::Unmute),
    ("hide", Action::Hide),
    ("startWithWindows", Action::StartWithWindows),
    ("refresh", Action::Refresh),
    ("restart", Action::Restart),
    ("quit", Action::Quit),
    ("restartAnyway", Action::RestartAnyway),
    ("quitAnyway", Action::QuitAnyway),
];

/// What the icon and the menu show.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct Shown {
    /// On the clock on the wall, in minutes since the start of 1970.
    muted_until: Option<i64>,
    hidden: bool,
    stuck: bool,
    /// None in a copy that is not installed: Windows does not start that one.
    starts_with_windows: Option<bool>,
}

impl Shown {
    fn tooltip(&self, settings: &Settings, language: &str) -> String {
        let text = |key| texts::text(language, key);
        if self.stuck {
            text("tray.stuckTip")
        } else if self.hidden {
            match settings.shortcuts.open.as_str() {
                "" => text("tray.hiddenTip"),
                keys => text("tray.hiddenOpensTip").replace("{{shortcut}}", &keys.replace('+', " ")),
            }
        } else if let Some(end) = self.muted_until {
            text("tray.mutedTip").replace("{{time}}", &until(end, language, settings.hour12))
        } else {
            "Knoll".into()
        }
    }

    fn told(&self, settings: &Settings, language: &str) -> Told {
        Told {
            muted_until: self.muted_until.map(|end| until(end, language, settings.hour12)),
            hidden: self.hidden,
            stuck: self.stuck,
            starts_with_windows: self.starts_with_windows,
        }
    }

    /// When several are true, the first of these.
    fn picture(&self) -> Picture {
        match self {
            Self { stuck: true, .. } => Picture::Stuck,
            Self { hidden: true, .. } => Picture::Hidden,
            Self { muted_until: Some(_), .. } => Picture::Muted,
            _ => Picture::Normal,
        }
    }
}

/// Sent to the menu's page as `island://tray`; the same as in src/menu/store.ts.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Told {
    /// The time as it is said after "until".
    muted_until: Option<String>,
    hidden: bool,
    stuck: bool,
    starts_with_windows: Option<bool>,
}

/// For when the menu of the design cannot be drawn: only what may help then. It cannot ask, so it does what it says at once.
pub fn open_plain_menu(app: &AppHandle, icon: &TrayIcon) -> tauri::Result<()> {
    let language = language(&app.state::<Island>().settings.lock().unwrap());
    let menu = Menu::new(app)?;
    for name in ["refresh", "restart", "quit"] {
        menu.append(&MenuItem::with_id(app, name, texts::text(language, &format!("tray.{name}")), true, None::<&str>)?)?;
    }
    icon.set_menu(Some(menu))?;
    icon.show_menu()
}

// --- The icon ------------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Picture {
    Normal,
    Muted,
    Hidden,
    Stuck,
}

/// The sizes the pictures are drawn in by scripts/draw-tray-icons.mjs: 16 px at the scales of Windows.
const SIZES: [u32; 6] = [16, 20, 24, 28, 32, 48];

/// The drawn size for a screen of this scale: Windows makes a smaller one of it sharper than a larger one.
fn size_for(scale: f64) -> usize {
    SIZES.iter().position(|size| f64::from(*size) >= (16.0 * scale).round()).unwrap_or(SIZES.len() - 1)
}

impl Picture {
    fn drawn(self, size: usize) -> Image<'static> {
        static NORMAL: [Image; 6] = [
            include_image!("icons/tray/normal-16.png"),
            include_image!("icons/tray/normal-20.png"),
            include_image!("icons/tray/normal-24.png"),
            include_image!("icons/tray/normal-28.png"),
            include_image!("icons/tray/normal-32.png"),
            include_image!("icons/tray/normal-48.png"),
        ];
        static MUTED: [Image; 6] = [
            include_image!("icons/tray/muted-16.png"),
            include_image!("icons/tray/muted-20.png"),
            include_image!("icons/tray/muted-24.png"),
            include_image!("icons/tray/muted-28.png"),
            include_image!("icons/tray/muted-32.png"),
            include_image!("icons/tray/muted-48.png"),
        ];
        static HIDDEN: [Image; 6] = [
            include_image!("icons/tray/hidden-16.png"),
            include_image!("icons/tray/hidden-20.png"),
            include_image!("icons/tray/hidden-24.png"),
            include_image!("icons/tray/hidden-28.png"),
            include_image!("icons/tray/hidden-32.png"),
            include_image!("icons/tray/hidden-48.png"),
        ];
        static STUCK: [Image; 6] = [
            include_image!("icons/tray/stuck-16.png"),
            include_image!("icons/tray/stuck-20.png"),
            include_image!("icons/tray/stuck-24.png"),
            include_image!("icons/tray/stuck-28.png"),
            include_image!("icons/tray/stuck-32.png"),
            include_image!("icons/tray/stuck-48.png"),
        ];
        let all = match self {
            Self::Normal => &NORMAL,
            Self::Muted => &MUTED,
            Self::Hidden => &HIDDEN,
            Self::Stuck => &STUCK,
        };
        all[size].clone()
    }
}

/// The size of the icon now: the taskbar with the icons is on the main screen.
fn icon_size() -> usize {
    size_for(win32::primary_monitor().map_or(1.0, |(_, scale)| scale))
}

// --- What follows it -----------------------------------------------------------------------

pub enum Wake {
    /// Something that the menu shows may have changed.
    Look,
    /// The user wants the page drawn anew.
    Refresh,
    /// WebView2's main process has ended, and every page with it.
    Gone,
}

/// Muting and hiding are not kept on the disk: both end with the app.
pub struct Keeper {
    shown: Mutex<Shown>,
    wake: Sender<Wake>,
}

impl Keeper {
    pub fn new(wake: Sender<Wake>) -> Self {
        Self { shown: Mutex::default(), wake }
    }

    /// Whether only important events show now, and whether the island is hidden. The window loop asks at every turn, so
    /// muting ends on time by itself.
    pub fn muted_and_hidden(&self) -> (bool, bool) {
        let shown = self.shown.lock().unwrap();
        (shown.muted_until.is_some_and(|end| win32::local_minutes() < end), shown.hidden)
    }

    pub fn told(&self, settings: &Settings, language: &str) -> Told {
        self.shown.lock().unwrap().told(settings, language)
    }

    pub fn wake(&self, wake: Wake) {
        // Fails only once `follow` has ended.
        let _ = self.wake.send(wake);
    }

    fn change(&self, change: impl FnOnce(&mut Shown)) {
        change(&mut self.shown.lock().unwrap());
        self.wake(Wake::Look);
    }
}

pub fn act(app: &AppHandle, action: Action) {
    let keeper = app.state::<Keeper>();
    match action {
        Action::Open => ask_keyboard(app, Ask::Take),
        Action::Mute(length) => {
            let end = length.end(win32::local_minutes(), &app.state::<Island>().settings.lock().unwrap().quiet.to);
            keeper.change(|shown| shown.muted_until = Some(end));
        }
        Action::Unmute => keeper.change(|shown| shown.muted_until = None),
        Action::Hide => {
            keeper.change(|shown| shown.hidden = !shown.hidden);
            // One that is open closes, too.
            ask_keyboard(app, Ask::Release);
        }
        Action::StartWithWindows => {
            let starts = win32::starts_with_windows(&app.package_info().name);
            if let Err(error) = set_start_with_windows(app, !starts) {
                eprintln!("the start with Windows was not changed: {error}");
            }
            keeper.wake(Wake::Look);
        }
        Action::Refresh => keeper.wake(Wake::Refresh),
        Action::Restart | Action::RestartAnyway => app.restart(),
        Action::Quit | Action::QuitAnyway => {
            app.state::<timers::Keeper>().leave(app);
            app.exit(0);
        }
    }
}

/// Only an installed copy is started by Windows: one that is being developed moves, and its page may not be there.
fn installed_at() -> Option<String> {
    let exe = std::env::current_exe().ok().filter(|_| !tauri::is_dev())?;
    exe.with_file_name("uninstall.exe").exists().then(|| format!("\"{}\"", exe.display()))
}

/// Whether this is the copy the user has installed.
pub fn is_installed() -> bool {
    installed_at().is_some()
}

/// The user's choice goes to the settings, which `keep_start` follows, and at once to Windows: it may have been turned off
/// there, and only the user turns it on again.
fn set_start_with_windows(app: &AppHandle, on: bool) -> Result<(), String> {
    let Some(command) = installed_at() else { return Ok(()) };
    let new = Settings { start_with_windows: on, ..app.state::<Island>().settings.lock().unwrap().clone() };
    let folder = app.path().app_config_dir().map_err(|error| error.to_string())?;
    settings::save(&folder, &new).map_err(|error| error.to_string())?;
    win32::start_with_windows(&app.package_info().name, on.then_some(&command))?;
    if on { win32::allow_start(&app.package_info().name) } else { Ok(()) }
}

/// Brings Windows in line with the settings: at the start, as the app may have been installed anew or have moved, and when
/// the settings change. One that the user turned off in Windows itself stays off.
pub fn keep_start(app: &AppHandle) {
    let Some(command) = installed_at() else { return };
    let on = app.state::<Island>().settings.lock().unwrap().start_with_windows;
    if let Err(error) = win32::rename_start(old_name::NAME, &app.package_info().name) {
        eprintln!("Windows still starts the island by its old name: {error}");
    }
    if let Err(error) = win32::start_with_windows(&app.package_info().name, on.then_some(&command)) {
        eprintln!("Windows does not start the island: {error}");
    }
    app.state::<Keeper>().wake(Wake::Look);
}

/// Ends the page's own process and draws it anew. Loading it again alone does not bring back a page that hangs: the new one
/// waits for the same process.
fn refresh(app: &AppHandle, window: &WebviewWindow) {
    /// WebView2 notices only after a moment that the process is gone.
    const SETTLE: Duration = Duration::from_millis(400);
    ask_keyboard(app, Ask::Release);
    let (ended, wait) = mpsc::channel();
    let asked = window.with_webview(move |page| {
        let tell = move || {
            let _ = ended.send(());
        };
        if let Err(error) = win32::end_page(&page, tell) {
            eprintln!("the island's page could not be ended: {error}");
        }
    });
    if asked.is_ok() && wait.recv_timeout(Duration::from_secs(2)).is_ok() {
        thread::sleep(SETTLE);
    }
    if let Err(error) = window.reload() {
        eprintln!("the island's page could not be drawn anew: {error}");
    }
}

/// Puts the icon beside the clock.
pub fn show(app: &AppHandle) -> tauri::Result<TrayIcon> {
    TrayIconBuilder::new()
        .icon(Picture::Normal.drawn(icon_size()))
        .tooltip("Knoll")
        .show_menu_on_left_click(false)
        .show_menu_on_right_click(false)
        .on_tray_icon_event(|icon, event| {
            let TrayIconEvent::Click { button, button_state: MouseButtonState::Up, rect, .. } = event else { return };
            match button {
                MouseButton::Left => act(icon.app_handle(), Action::Open),
                MouseButton::Right => {
                    // Both are in physical pixels already.
                    let (at, size) = (rect.position.to_physical::<i32>(1.0), rect.size.to_physical::<i32>(1.0));
                    let place = Rect { left: at.x, top: at.y, right: at.x + size.width, bottom: at.y + size.height };
                    icon.app_handle().state::<menu::Keeper>().wake(menu::Wake::Open(place));
                }
                MouseButton::Middle => {}
            }
        })
        .on_menu_event(|app, event| {
            if let Some(action) = Action::named(&event.id().0) {
                act(app, action);
            }
        })
        .build(app)
}

/// Keeps the icon, the tooltip and the menu as things are, and watches the page, until the app ends.
pub fn follow(app: &AppHandle, icon: &TrayIcon, window: &WebviewWindow, wakes: &Receiver<Wake>) {
    let keeper = app.state::<Keeper>();
    let started = Instant::now();
    let by_itself = started_by_itself();
    let mut watch = Watch::new();
    // Nothing can be drawn any more until the app starts again.
    let mut gone = false;
    let mut starts_again = false;
    if !tauri::is_dev() {
        let telling = app.clone();
        let _ = window.with_webview(move |page| {
            if let Err(error) = win32::follow_engine(&page, move || telling.state::<Keeper>().wake(Wake::Gone)) {
                eprintln!("WebView2 does not tell when it ends: {error}");
            }
        });
    }
    let answered = Arc::new(AtomicBool::new(false));
    let mut next = started;
    let mut drawn = None;
    loop {
        match wakes.recv_timeout(next.saturating_duration_since(Instant::now())) {
            // Also when nothing changed: a switch that was pressed in vain has to go back.
            Ok(Wake::Look) => drawn = None,
            Ok(Wake::Gone) => {
                eprintln!("WebView2 has ended");
                (gone, starts_again) = (true, !in_vain(by_itself, started.elapsed()));
            }
            // There is no page to refresh: only starting again helps.
            Ok(Wake::Refresh) if gone => starts_again = true,
            Ok(Wake::Refresh) => {
                refresh(app, window);
                watch.refreshed(started.elapsed());
            }
            Err(RecvTimeoutError::Disconnected) => return,
            Err(RecvTimeoutError::Timeout) => {
                next = Instant::now() + ASK_EVERY;
                // While the page is being written it is often away, and its server with it.
                if !tauri::is_dev() && !gone {
                    if watch.look(started.elapsed(), answered.swap(false, Ordering::Relaxed)) == Some(Verdict::Refresh) {
                        eprintln!("the island's page does not answer; it is drawn anew");
                        refresh(app, window);
                        watch.refreshed(started.elapsed());
                    }
                    let answered = answered.clone();
                    // An island that is not drawn is no answer either: an error may have taken it away.
                    let _ = window.eval_with_callback("!!document.querySelector('.island')", move |is| {
                        if is == "true" {
                            answered.store(true, Ordering::Relaxed);
                        }
                    });
                }
            }
        }
        // What would be cut off is waited for; until then the icon tells that the island is not there.
        if starts_again && losses::of(app, Action::Restart).is_empty() {
            start_again(app);
        }
        let shown = {
            let mut shown = keeper.shown.lock().unwrap();
            if shown.muted_until.is_some_and(|end| end <= win32::local_minutes()) {
                shown.muted_until = None;
            }
            shown.stuck = watch.stuck || gone;
            // It can be changed in the settings of Windows, too.
            shown.starts_with_windows = installed_at().map(|_| win32::starts_with_windows(&app.package_info().name));
            *shown
        };
        let settings = app.state::<Island>().settings.lock().unwrap().clone();
        let new = Some((shown, settings, icon_size()));
        if drawn != new {
            let (shown, settings, size) = new.as_ref().unwrap();
            let language = language(settings);
            let _ = app.emit("island://tray", shown.told(settings, language));
            let done = icon.set_icon(Some(shown.picture().drawn(*size))).and_then(|()| icon.set_tooltip(Some(shown.tooltip(settings, language))));
            match done {
                Ok(()) => drawn = new,
                Err(error) => eprintln!("the tray's icon could not be changed: {error}"),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const S: fn(u64) -> Duration = Duration::from_secs;

    #[test]
    fn muting_ends_after_its_length() {
        assert_eq!(Length::HalfHour.end(1000, "08:00"), 1030);
        assert_eq!(Length::Hour.end(1000, "08:00"), 1060);
    }

    #[test]
    fn until_tomorrow_ends_with_the_quiet_hours() {
        let day = 100 * DAY;
        let evening = day + 20 * 60 + 9;
        assert_eq!(Length::Tomorrow.end(evening, "08:00"), day + DAY + 8 * 60);
        // After midnight, the morning of the same day.
        assert_eq!(Length::Tomorrow.end(day + 60, "07:30"), day + 7 * 60 + 30);
        assert_eq!(Length::Tomorrow.end(day + 7 * 60, "08:00"), day + 8 * 60);
        // Shorter than an hour is not until tomorrow.
        assert_eq!(Length::Tomorrow.end(day + 7 * 60 + 1, "08:00"), day + DAY + 8 * 60);
        assert_eq!(Length::Tomorrow.end(day + 8 * 60, "08:00"), day + DAY + 8 * 60);
        assert_eq!(Length::Tomorrow.end(evening, "oops"), day + DAY + 8 * 60);
    }

    #[test]
    fn the_time_in_until_is_as_on_the_web_side() {
        let at = |hour: i64, minute: i64| 7 * DAY + hour * 60 + minute;
        assert_eq!(until(at(21, 9), "tr", false), "21.09'a");
        assert_eq!(until(at(2, 0), "tr", false), "02.00'ye");
        assert_eq!(until(at(8, 0), "tr", false), "08.00'e");
        assert_eq!(until(at(20, 0), "tr", false), "20.00'ye");
        assert_eq!(until(at(0, 0), "tr", false), "00.00'a");
        assert_eq!(until(at(20, 30), "tr", false), "20.30'a");
        assert_eq!(until(at(20, 6), "tr", true), "ÖS 8.06'ya");
        assert_eq!(until(at(0, 0), "tr", true), "ÖÖ 12.00'ye");
        assert_eq!(until(at(20, 9), "en", false), "20:09");
        assert_eq!(until(at(20, 9), "en", true), "8:09 pm");
        assert_eq!(until(at(0, 5), "en", true), "12:05 am");
    }

    /// Looks every five seconds from `from` on, without an answer, until there is a verdict.
    fn silence(watch: &mut Watch, from: u64) -> (u64, Verdict) {
        (1..100).map(|n| from + n * 5).find_map(|at| Some((at, watch.look(S(at), false)?))).expect("a verdict")
    }

    #[test]
    fn a_silent_page_is_refreshed_once_and_then_told() {
        let mut watch = Watch::new();
        assert_eq!(watch.look(S(5), true), None);
        assert_eq!(silence(&mut watch, 5), (15, Verdict::Refresh));
        watch.refreshed(S(16));
        assert_eq!(silence(&mut watch, 16), (26, Verdict::Stuck));
        // Told once.
        assert_eq!(watch.look(S(31), false), None);
        assert_eq!(watch.look(S(36), true), Some(Verdict::Back));
        assert!(!watch.stuck);
    }

    #[test]
    fn the_first_drawing_may_take_longer() {
        assert_eq!(silence(&mut Watch::new(), 0), (30, Verdict::Refresh));
    }

    #[test]
    fn a_page_that_is_well_again_is_refreshed_again() {
        let mut watch = Watch::new();
        watch.refreshed(S(0));
        for at in (5..=60).step_by(5) {
            assert_eq!(watch.look(S(at), true), None);
        }
        assert_eq!(silence(&mut watch, 60), (70, Verdict::Refresh));
        // One that is stuck again soon is not: it would go on for ever.
        watch.refreshed(S(70));
        assert_eq!(watch.look(S(75), true), None);
        assert_eq!(silence(&mut watch, 75), (85, Verdict::Stuck));
    }

    #[test]
    fn sleep_is_not_silence() {
        let mut watch = Watch::new();
        watch.look(S(5), true);
        assert_eq!(watch.look(S(10), false), None);
        assert_eq!(watch.look(S(8 * 3600), false), None);
        assert_eq!(silence(&mut watch, 8 * 3600), (8 * 3600 + 10, Verdict::Refresh));
    }

    #[test]
    fn the_app_starts_itself_again_but_not_over_and_over() {
        assert!(!in_vain(false, S(3)));
        assert!(in_vain(true, S(3)));
        assert!(!in_vain(true, HEALTHY));
    }

    #[test]
    fn refreshing_by_hand_takes_the_notice_away() {
        let mut watch = Watch::new();
        watch.refreshed(S(0));
        assert_eq!(silence(&mut watch, 0), (10, Verdict::Stuck));
        watch.refreshed(S(20));
        assert!(!watch.stuck);
        assert_eq!(silence(&mut watch, 20), (30, Verdict::Stuck));
    }

    #[test]
    fn the_tooltip_tells_what_matters_most() {
        let settings = Settings::default();
        let mut shown = Shown::default();
        assert_eq!(shown.tooltip(&settings, "tr"), "Knoll");
        shown.muted_until = Some(21 * 60 + 9);
        assert_eq!(shown.tooltip(&settings, "tr"), "Sessiz, 21.09'a kadar");
        assert_eq!(shown.tooltip(&settings, "en"), "Muted until 21:09");
        shown.hidden = true;
        assert_eq!(shown.tooltip(&settings, "tr"), "Gizli, Ctrl Alt Space açar");
        shown.stuck = true;
        assert_eq!(shown.tooltip(&settings, "tr"), "Ada yanıt vermiyor");
    }

    #[test]
    fn the_picture_tells_what_matters_most() {
        let mut shown = Shown::default();
        assert_eq!(shown.picture(), Picture::Normal);
        shown.muted_until = Some(5);
        assert_eq!(shown.picture(), Picture::Muted);
        shown.hidden = true;
        assert_eq!(shown.picture(), Picture::Hidden);
        shown.stuck = true;
        assert_eq!(shown.picture(), Picture::Stuck);
    }

    #[test]
    fn every_size_is_drawn_in_its_size() {
        for picture in [Picture::Normal, Picture::Muted, Picture::Hidden, Picture::Stuck] {
            for (at, size) in SIZES.into_iter().enumerate() {
                let drawn = picture.drawn(at);
                assert_eq!((drawn.width(), drawn.height()), (size, size));
            }
        }
    }

    #[test]
    fn the_icon_is_never_made_larger() {
        for (scale, size) in [(1.0, 16), (1.25, 20), (1.5, 24), (1.75, 28), (2.0, 32), (2.25, 48), (3.0, 48), (4.0, 48)] {
            assert_eq!(SIZES[size_for(scale)], size, "{scale}");
        }
    }

    #[test]
    #[ignore = "writes to what Windows starts, and takes it out again"]
    fn windows_starts_what_it_is_told() {
        const NAME: &str = "Knoll Test";
        assert!(!win32::starts_with_windows(NAME));
        win32::start_with_windows(NAME, Some(r#""C:\nowhere\island.exe""#)).unwrap();
        assert!(win32::starts_with_windows(NAME));
        win32::allow_start(NAME).unwrap();
        win32::start_with_windows(NAME, None).unwrap();
        assert!(!win32::starts_with_windows(NAME));
        // Out already.
        win32::start_with_windows(NAME, None).unwrap();
    }

    #[test]
    #[ignore = "writes to what Windows starts, and takes it out again"]
    fn a_new_name_takes_the_place_of_the_old() {
        const OLD: &str = "Knoll Test, old";
        const NEW: &str = "Knoll Test, new";
        win32::start_with_windows(OLD, Some(r#""C:\nowhere\island.exe""#)).unwrap();
        win32::rename_start(OLD, NEW).unwrap();
        assert!(!win32::starts_with_windows(OLD) && !win32::starts_with_windows(NEW));
        // Turned off in Windows, it stays off.
        let off = ["add", r"HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run", "/v", OLD, "/t", "REG_BINARY", "/d", "030000000000000000000000", "/f"];
        assert!(std::process::Command::new("reg").args(off).status().unwrap().success());
        win32::rename_start(OLD, NEW).unwrap();
        win32::start_with_windows(NEW, Some(r#""C:\nowhere\island.exe""#)).unwrap();
        assert!(!win32::starts_with_windows(NEW));
        win32::allow_start(NEW).unwrap();
        assert!(win32::starts_with_windows(NEW));
        win32::start_with_windows(NEW, None).unwrap();
        // Nothing of the old one any more.
        win32::rename_start(OLD, NEW).unwrap();
    }

    #[test]
    fn every_action_has_its_text() {
        for (name, _) in ACTIONS {
            for language in ["tr", "en"] {
                let key = format!("tray.{name}");
                assert_ne!(texts::text(language, &key), key);
            }
        }
    }
}
