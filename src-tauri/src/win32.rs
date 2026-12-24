//! The few things the island asks Windows: where the pointer is, which windows
//! someone can see, keeping the island above them, where typing goes, shortcuts, and
//! the computer's own signals and its language.

use std::ffi::c_void;
use std::path::Path;
use std::thread;
use std::time::Duration;

use windows::Win32::Foundation::{HANDLE, HWND, LPARAM, LRESULT, POINT, RECT, WAIT_OBJECT_0, WPARAM};
use windows::Win32::Globalization::{GetUserPreferredUILanguages, MUI_LANGUAGE_NAME};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MONITOR_DEFAULTTOPRIMARY, MONITORINFO, MonitorFromPoint};
use windows::Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_MEMORY, SND_NODEFAULT};
use windows::Win32::Networking::NetworkListManager::{
    INetworkListManager, INetworkListManagerEvents, INetworkListManagerEvents_Impl, NLM_CONNECTIVITY, NetworkListManager,
};
use windows::Win32::Storage::FileSystem::{
    FILE_NOTIFY_CHANGE_FILE_NAME, FILE_NOTIFY_CHANGE_LAST_WRITE, FindFirstChangeNotificationW, FindNextChangeNotification,
};
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, IConnectionPoint, IConnectionPointContainer,
};
use windows::Win32::System::Power::{
    DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS, GetSystemPowerStatus, PowerSettingRegisterNotification, SYSTEM_POWER_STATUS,
};
use windows::Win32::System::SystemServices::{GUID_ACDC_POWER_SOURCE, GUID_BATTERY_PERCENTAGE_REMAINING};
use windows::Win32::System::Threading::{INFINITE, WaitForSingleObject};
use windows::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, GetKeyState, HOT_KEY_MODIFIERS, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_KEYUP,
    KEYEVENTF_UNICODE, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN, RegisterHotKey, SendInput, VIRTUAL_KEY, VK_CAPITAL,
    VK_LBUTTON, VK_NUMLOCK, VK_RBUTTON, VK_RMENU,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CHILDID_SELF, DEVICE_NOTIFY_CALLBACK, DispatchMessageW, EVENT_OBJECT_CLOAKED, EVENT_OBJECT_HIDE, EVENT_OBJECT_SHOW,
    EVENT_OBJECT_UNCLOAKED, EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART, GA_ROOT, GetAncestor,
    OBJID_WINDOW, WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, EnumWindows, GWL_EXSTYLE, GWL_STYLE, GetClassNameW, GetCursorPos, GetForegroundWindow, GetMessageW,
    GetShellWindow, GetWindowLongW, GetWindowRect, HWND_TOPMOST, IsIconic, IsWindowVisible, IsZoomed, MSG, RegisterClassW, SWP_NOACTIVATE,
    SWP_NOMOVE, SWP_NOSIZE, SetForegroundWindow, SetWindowPos, WM_DISPLAYCHANGE, WM_DPICHANGED, WM_HOTKEY, WNDCLASSW, WS_CAPTION,
    WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP, WS_THICKFRAME,
};
use windows::core::{BOOL, HSTRING, Interface, PCWSTR, PWSTR, implement, w};

use crate::geometry::Rect;
use crate::shortcuts::{self, Press, Shortcut};
use crate::signals::Battery;
use crate::visibility::Seen;

/// Windows that are part of the desktop and the taskbar, not apps.
const SHELL_CLASSES: [&str; 4] = ["Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"];

/// Calls `changed` after a file in the folder was written, renamed or removed. Returns only if Windows
/// does not tell of them, or no longer.
pub fn follow_folder(folder: &Path, changed: impl Fn()) {
    let what = FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_LAST_WRITE;
    let Ok(changes) = (unsafe { FindFirstChangeNotificationW(&HSTRING::from(folder), false, what) }) else {
        return;
    };
    while unsafe { WaitForSingleObject(changes, INFINITE) } == WAIT_OBJECT_0 {
        // One save is often several changes: let the editor finish.
        thread::sleep(Duration::from_millis(100));
        // Asked for before the file is read, so a change made during the reading is told too.
        let again = unsafe { FindNextChangeNotification(changes) };
        changed();
        if again.is_err() {
            return;
        }
    }
}

/// Plays a WAV file that is built into the app, without waiting for its end.
pub fn play(sound: &'static [u8]) {
    // In memory, the "name" is the address of the file; it must stay there while it plays.
    let _ = unsafe { PlaySoundW(PCWSTR(sound.as_ptr().cast()), None, SND_MEMORY | SND_ASYNC | SND_NODEFAULT) };
}

/// The display language of Windows, like "tr-TR".
pub fn display_language() -> Option<String> {
    unsafe {
        let (mut count, mut length) = (0, 0);
        GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut count, None, &mut length).ok()?;
        let mut names = vec![0u16; length as usize];
        GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut count, Some(PWSTR(names.as_mut_ptr())), &mut length).ok()?;
        // Each name ends with a zero. The first is the display language, the rest stand in for it.
        let first = names.split(|&unit| unit == 0).next()?;
        (!first.is_empty()).then(|| String::from_utf16_lossy(first))
    }
}

/// The main monitor in physical pixels, and its scale. Asked of Windows directly: through Tauri the
/// question went to the main thread and back, about 0.1 ms each time.
pub fn primary_monitor() -> Option<(Rect, f64)> {
    unsafe {
        // The main monitor is the one whose top left corner is at 0, 0.
        let monitor = MonitorFromPoint(POINT { x: 0, y: 0 }, MONITOR_DEFAULTTOPRIMARY);
        let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        GetMonitorInfoW(monitor, &mut info).ok().ok()?;
        let (mut dpi, mut unused) = (0, 0);
        GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut unused).ok()?;
        let r = info.rcMonitor;
        Some((Rect { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, f64::from(dpi) / 96.0))
    }
}

/// The pointer in physical screen pixels.
pub fn pointer() -> Option<(i32, i32)> {
    let mut at = POINT::default();
    unsafe { GetCursorPos(&mut at) }.ok()?;
    Some((at.x, at.y))
}

/// A mouse button is held down, so something may be on the move.
pub fn button_down() -> bool {
    // The sign bit tells whether the key is down now.
    [VK_LBUTTON, VK_RBUTTON].iter().any(|key| unsafe { GetAsyncKeyState(i32::from(key.0)) } < 0)
}

/// The window that typing goes to; 0 while Windows moves between two.
pub fn focused_window() -> isize {
    unsafe { GetForegroundWindow() }.0 as isize
}

/// Whether typing can go to this window: it is still there, and someone can see it. A closed Start menu, for
/// example, stays as a cloaked window.
pub fn takes_keyboard(hwnd: isize) -> bool {
    let hwnd = HWND(hwnd as *mut c_void);
    unsafe { IsWindowVisible(hwnd).as_bool() && !IsIconic(hwnd).as_bool() && !cloaked(hwnd) }
}

pub fn always_on_top(hwnd: isize) -> bool {
    unsafe { GetWindowLongW(HWND(hwnd as *mut c_void), GWL_EXSTYLE) as u32 & WS_EX_TOPMOST.0 != 0 }
}

/// The desktop, for when no app window is left to type in.
pub fn desktop() -> isize {
    unsafe { GetShellWindow() }.0 as isize
}

/// Nothing happens if the window is gone by now.
pub fn focus_window(hwnd: isize) {
    let _ = unsafe { SetForegroundWindow(HWND(hwnd as *mut c_void)) };
}

/// Calls `pressed` at every press, in any app, and keeps the calling thread for it.
/// Returns only if another app already has the shortcut.
pub fn follow_shortcut(shortcut: Shortcut, pressed: impl Fn()) {
    let with = |on: bool, key: HOT_KEY_MODIFIERS| if on { key } else { HOT_KEY_MODIFIERS(0) };
    let modifiers = MOD_NOREPEAT
        | with(shortcut.ctrl, MOD_CONTROL)
        | with(shortcut.alt, MOD_ALT)
        | with(shortcut.shift, MOD_SHIFT)
        | with(shortcut.win, MOD_WIN);
    if unsafe { RegisterHotKey(None, 1, modifiers, u32::from(shortcut.key)) }.is_err() {
        return;
    }
    let mut message = MSG::default();
    while unsafe { GetMessageW(&mut message, None, 0, 0) }.0 > 0 {
        if message.message != WM_HOTKEY {
            continue;
        }
        // AltGr is the right Alt key; see `shortcuts::press`.
        let alt_gr_down = unsafe { GetAsyncKeyState(i32::from(VK_RMENU.0)) } < 0;
        match shortcuts::press(shortcut, alt_gr_down) {
            Press::Shortcut => pressed(),
            Press::TypeSpace => type_space(),
            Press::Ignore => {}
        }
    }
}

fn type_space() {
    let key = |flags: KEYBD_EVENT_FLAGS| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT { wVk: VIRTUAL_KEY(0), wScan: u16::from(b' '), dwFlags: KEYEVENTF_UNICODE | flags, time: 0, dwExtraInfo: 0 },
        },
    };
    let keys = [key(KEYBD_EVENT_FLAGS(0)), key(KEYEVENTF_KEYUP)];
    unsafe { SendInput(&keys, std::mem::size_of::<INPUT>() as i32) };
}

/// Whether Caps Lock and Num Lock are on.
pub fn lock_keys() -> (bool, bool) {
    // The lowest bit is the light on the keyboard.
    let on = |key: i32| unsafe { GetKeyState(key) } & 1 != 0;
    (on(i32::from(VK_CAPITAL.0)), on(i32::from(VK_NUMLOCK.0)))
}

/// `None` on a computer without a battery, or while Windows does not know its charge.
pub fn battery() -> Option<Battery> {
    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut status) }.ok()?;
    let absent = status.BatteryFlag & 128 != 0;
    (!absent && status.BatteryLifePercent <= 100)
        .then_some(Battery { percent: status.BatteryLifePercent, plugged_in: status.ACLineStatus == 1 })
}

/// Calls `changed` when the charger is plugged in or out and when the charge changes, on a thread of
/// Windows's own, until the app ends. Also once at the start for each.
pub fn follow_power(changed: impl Fn() + Send + Sync + 'static) {
    // Kept until the app ends, as Windows keeps calling it.
    let changed: PowerChanged = Box::new(changed);
    let changed: &'static PowerChanged = Box::leak(Box::new(changed));
    let ask =
        DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS { Callback: Some(on_power_change), Context: changed as *const PowerChanged as *mut c_void };
    for setting in [GUID_ACDC_POWER_SOURCE, GUID_BATTERY_PERCENTAGE_REMAINING] {
        let mut registration = std::ptr::null_mut();
        let recipient = HANDLE(&ask as *const _ as *mut c_void);
        let done = unsafe { PowerSettingRegisterNotification(&setting, DEVICE_NOTIFY_CALLBACK, recipient, &mut registration) };
        if done.is_err() {
            eprintln!("Windows does not tell of the battery: {done:?}");
        }
    }
}

type PowerChanged = Box<dyn Fn() + Send + Sync>;

unsafe extern "system" fn on_power_change(context: *const c_void, _: u32, _: *const c_void) -> u32 {
    // SAFETY: `follow_power` passes this pointer and never frees it.
    let changed = unsafe { &*(context as *const PowerChanged) };
    changed();
    0
}

/// Windows's own view of the internet connection. Belongs to the thread that made it.
pub struct Network {
    manager: Option<INetworkListManager>,
    /// Where Windows tells of changes; it stops when this goes.
    _told: Option<IConnectionPoint>,
}

#[implement(INetworkListManagerEvents)]
struct NetworkChanged(Box<dyn Fn() + Send + Sync>);

impl INetworkListManagerEvents_Impl for NetworkChanged_Impl {
    fn ConnectivityChanged(&self, _: NLM_CONNECTIVITY) -> windows::core::Result<()> {
        (self.0)();
        Ok(())
    }
}

impl Network {
    /// Calls `changed` whenever the connection changes, on a thread of Windows's own.
    pub fn new(changed: impl Fn() + Send + Sync + 'static) -> Self {
        let manager: Option<INetworkListManager> = unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            CoCreateInstance(&NetworkListManager, None, CLSCTX_ALL).ok()
        };
        let told = manager.as_ref().and_then(|manager| {
            Self::listen(manager, changed).inspect_err(|e| eprintln!("Windows does not tell of the connection: {e}")).ok()
        });
        Self { manager, _told: told }
    }

    fn listen(manager: &INetworkListManager, changed: impl Fn() + Send + Sync + 'static) -> windows::core::Result<IConnectionPoint> {
        let listener: INetworkListManagerEvents = NetworkChanged(Box::new(changed)).into();
        unsafe {
            let point = manager.cast::<IConnectionPointContainer>()?.FindConnectionPoint(&INetworkListManagerEvents::IID)?;
            point.Advise(&listener)?;
            Ok(point)
        }
    }

    /// Without an answer it counts as connected, so that nobody is alarmed for nothing.
    pub fn online(&self) -> bool {
        self.manager.as_ref().and_then(|n| unsafe { n.IsConnectedToInternet() }.ok()).is_none_or(|v| v.as_bool())
    }
}

thread_local! {
    /// What `follow_windows` calls; the events come to the thread that asked for them.
    static ON_CHANGE: std::cell::RefCell<Option<Box<dyn Fn()>>> = const { std::cell::RefCell::new(None) };
}

/// The events after which the windows may look different: one comes to the front, appears, goes, is
/// minimised or restored, or is cloaked. Not `EVENT_OBJECT_LOCATIONCHANGE`, for one that moves or changes
/// size: the pointer sends it at every move, and each one woke this thread only to be dropped. The window
/// loop looks at the front window's size itself; see `outline`.
const WINDOW_EVENTS: [u32; 7] = [
    EVENT_SYSTEM_FOREGROUND,
    EVENT_SYSTEM_MINIMIZESTART,
    EVENT_SYSTEM_MINIMIZEEND,
    EVENT_OBJECT_SHOW,
    EVENT_OBJECT_HIDE,
    EVENT_OBJECT_CLOAKED,
    EVENT_OBJECT_UNCLOAKED,
];

/// Calls `changed` whenever a window of another app may have changed in a way `visible_windows` sees, or
/// the display changed.
/// Keeps the calling thread for it, until the app ends.
pub fn follow_windows(changed: impl Fn() + 'static) {
    ON_CHANGE.with(|f| *f.borrow_mut() = Some(Box::new(changed)));
    // Out of context: Windows queues the events for this thread, and no other app waits for them.
    let flags = WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS;
    for event in WINDOW_EVENTS {
        unsafe { SetWinEventHook(event, event, None, Some(on_window_event), 0, 0, flags) };
    }
    listen_for_display();
    let mut message = MSG::default();
    while unsafe { GetMessageW(&mut message, None, 0, 0) }.0 > 0 {
        unsafe { DispatchMessageW(&message) };
    }
}

/// A hidden window of this thread, only to be told that the resolution, the main monitor or the scale
/// changed. Windows tells that to top-level windows, not to threads.
fn listen_for_display() {
    let name = w!("DinamicIslandDisplay");
    let class = WNDCLASSW { lpfnWndProc: Some(on_display_message), lpszClassName: name, ..Default::default() };
    unsafe {
        RegisterClassW(&class);
        if let Err(e) = CreateWindowExW(WS_EX_TOOLWINDOW, name, None, WS_POPUP, 0, 0, 0, 0, None, None, None, None) {
            eprintln!("Windows does not tell of the display: {e}");
        }
    }
}

unsafe extern "system" fn on_display_message(hwnd: HWND, message: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    if message == WM_DISPLAYCHANGE || message == WM_DPICHANGED {
        changed();
    }
    unsafe { DefWindowProcW(hwnd, message, w, l) }
}

fn changed() {
    ON_CHANGE.with(|f| {
        if let Some(changed) = &*f.borrow() {
            changed();
        }
    });
}

unsafe extern "system" fn on_window_event(_: HWINEVENTHOOK, _: u32, hwnd: HWND, object: i32, child: i32, _: u32, _: u32) {
    // The pointer and the caret send some of these too: only whole windows count, and only those at the
    // top, not the controls inside them.
    if object != OBJID_WINDOW.0 || child != CHILDID_SELF as i32 || hwnd.is_invalid() {
        return;
    }
    if unsafe { GetAncestor(hwnd, GA_ROOT) } == hwnd {
        changed();
    }
}

/// Puts the island above other always-on-top windows again, without taking focus.
pub fn keep_on_top(hwnd: isize) {
    let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE;
    let _ = unsafe { SetWindowPos(HWND(hwnd as *mut c_void), Some(HWND_TOPMOST), 0, 0, 0, 0, flags) };
}

/// The app windows someone can see, except the island itself, from the top one down.
#[derive(Default)]
pub struct Windows {
    pub all: Vec<Seen>,
    /// How many of them are above the island.
    pub above: usize,
}

pub fn visible_windows(island: isize) -> Windows {
    let mut search = (island, Windows::default());
    let _ = unsafe { EnumWindows(Some(collect), LPARAM(&mut search as *mut (isize, Windows) as isize)) };
    search.1
}

unsafe extern "system" fn collect(hwnd: HWND, search: LPARAM) -> BOOL {
    // SAFETY: `visible_windows` passes this pointer and outlives the enumeration.
    let (island, found) = unsafe { &mut *(search.0 as *mut (isize, Windows)) };
    if hwnd.0 as isize == *island {
        found.above = found.all.len();
    } else if let Some(seen) = unsafe { look_at(hwnd) } {
        found.all.push(seen);
    }
    BOOL(1)
}

/// `None` for windows that are hidden, minimised, part of the shell, or tool windows.
unsafe fn look_at(hwnd: HWND) -> Option<Seen> {
    unsafe {
        if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() || cloaked(hwnd) {
            return None;
        }
        let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if ex & (WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0) != 0 || is_shell(hwnd) {
            return None;
        }
        outline(hwnd.0 as isize).filter(|seen| seen.area.width() > 0 && seen.area.height() > 0)
    }
}

/// One window's area, and whether it is maximised and framed; `None` if there is no such window.
/// Cheap enough to ask at every turn of the window loop.
pub fn outline(id: isize) -> Option<Seen> {
    let hwnd = HWND(id as *mut c_void);
    let mut r = RECT::default();
    unsafe { GetWindowRect(hwnd, &mut r) }.ok()?;
    let area = Rect { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    let style = unsafe { GetWindowLongW(hwnd, GWL_STYLE) } as u32;
    // The title bar is two bits, one of which a plain border has too.
    let framed = style & WS_CAPTION.0 == WS_CAPTION.0 || style & WS_THICKFRAME.0 != 0;
    Some(Seen { hwnd: id, area, maximised: unsafe { IsZoomed(hwnd) }.as_bool(), framed })
}

/// Store apps keep windows that count as visible but that Windows does not draw.
unsafe fn cloaked(hwnd: HWND) -> bool {
    let mut value: u32 = 0;
    let size = std::mem::size_of::<u32>() as u32;
    unsafe { DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, &mut value as *mut u32 as *mut c_void, size) }.is_ok() && value != 0
}

unsafe fn is_shell(hwnd: HWND) -> bool {
    let mut buf = [0u16; 64];
    let len = unsafe { GetClassNameW(hwnd, &mut buf) } as usize;
    let class = String::from_utf16_lossy(&buf[..len.min(buf.len())]);
    SHELL_CLASSES.contains(&class.as_str())
}
