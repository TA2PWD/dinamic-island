//! The few things the island asks Windows: where the pointer is, which windows
//! someone can see, keeping the island above them, where typing goes, shortcuts, the
//! computer's own signals and its language, where the computer is, the players of music and their volume,
//! requests to the internet, and secrets.

use std::ffi::c_void;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, mpsc};
use std::thread;
use std::time::Duration;

use windows::Devices::Geolocation::{GeolocationAccessStatus, Geolocator};
use windows::Foundation::{TimeSpan, TypedEventHandler};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Sessions,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus,
};
use windows::Media::{MediaPlaybackAutoRepeatMode, MediaPlaybackType};
use windows::Storage::Streams::DataReader;
use windows::Win32::Devices::DeviceAndDriverInstallation::{
    CM_GETIDLIST_FILTER_ENUMERATOR, CM_GETIDLIST_FILTER_PRESENT, CM_Get_DevNode_PropertyW, CM_Get_Device_ID_List_SizeW,
    CM_Get_Device_ID_ListW, CM_LOCATE_DEVNODE_NORMAL, CM_Locate_DevNodeW, CR_SUCCESS,
};
use windows::Win32::Devices::Properties::{DEVPKEY_Device_ContainerId, DEVPKEY_NAME, DEVPROPTYPE};
use windows::Win32::Foundation::{CloseHandle, DEVPROPKEY, E_FAIL, ERROR_NOT_FOUND, HANDLE, HWND, LPARAM, LRESULT, POINT, RECT, WAIT_OBJECT_0, WPARAM};
use windows::Win32::Globalization::{GetUserPreferredUILanguages, MUI_LANGUAGE_NAME};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MONITOR_DEFAULTTOPRIMARY, MONITORINFO, MonitorFromPoint};
use windows::Win32::Media::Audio::{
    IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator, PlaySoundW, SND_ASYNC,
    SND_MEMORY, SND_NODEFAULT, eMultimedia, eRender,
};
use windows::Win32::Networking::NetworkListManager::{
    INetworkListManager, INetworkListManagerEvents, INetworkListManagerEvents_Impl, NLM_CONNECTIVITY, NetworkListManager,
};
use windows::Win32::Networking::WinHttp::{
    INTERNET_DEFAULT_HTTPS_PORT, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_FLAG_SECURE, WINHTTP_QUERY_FLAG_NUMBER,
    WINHTTP_QUERY_RETRY_AFTER, WINHTTP_QUERY_STATUS_CODE, WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest,
    WinHttpQueryHeaders, WinHttpReadData, WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetTimeouts,
};
use windows::Win32::Security::Credentials::{
    CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredDeleteW, CredFree, CredReadW, CredWriteW,
};
use windows::Win32::Security::Cryptography::{BCRYPT_SHA256_ALG_HANDLE, BCRYPT_USE_SYSTEM_PREFERRED_RNG, BCryptGenRandom, BCryptHash};
use windows::Win32::Storage::FileSystem::{
    FILE_NOTIFY_CHANGE_FILE_NAME, FILE_NOTIFY_CHANGE_LAST_WRITE, FindFirstChangeNotificationW, FindNextChangeNotification,
};
use windows::Win32::Storage::Packaging::Appx::GetApplicationUserModelId;
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, IConnectionPoint, IConnectionPointContainer,
};
use windows::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData};
use windows::Win32::System::Memory::{GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalUnlock};
use windows::Win32::System::Ole::CF_UNICODETEXT;
use windows::Win32::System::Power::{
    DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS, GetSystemPowerStatus, PowerRegisterSuspendResumeNotification, PowerSettingRegisterNotification,
    SYSTEM_POWER_STATUS,
};
use windows::Win32::System::SystemServices::{GUID_ACDC_POWER_SOURCE, GUID_BATTERY_PERCENTAGE_REMAINING};
use windows::Win32::System::Threading::{
    INFINITE, OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW, WaitForSingleObject,
};
use windows::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, GetKeyState, HOT_KEY_MODIFIERS, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_KEYUP,
    KEYEVENTF_UNICODE, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN, RegisterHotKey, SendInput, VIRTUAL_KEY, VK_CAPITAL,
    VK_LBUTTON, VK_NUMLOCK, VK_RBUTTON, VK_RMENU,
};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::{
    CHILDID_SELF, DEVICE_NOTIFY_CALLBACK, DispatchMessageW, EVENT_OBJECT_CLOAKED, EVENT_OBJECT_HIDE, EVENT_OBJECT_SHOW,
    EVENT_OBJECT_UNCLOAKED, EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART, GA_ROOT, GetAncestor,
    OBJID_WINDOW, PBT_APMRESUMEAUTOMATIC, SW_SHOWNORMAL, WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, EnumWindows, GWL_EXSTYLE, GWL_STYLE, GetClassNameW, GetCursorPos, GetForegroundWindow, GetMessageW,
    GetShellWindow, GetWindowLongW, GetWindowRect, HWND_TOPMOST, IsIconic, IsWindowVisible, IsZoomed, MSG, RegisterClassW, SWP_NOACTIVATE,
    SWP_NOMOVE, SWP_NOSIZE, SetForegroundWindow, SetWindowPos, WM_DISPLAYCHANGE, WM_DPICHANGED, WM_HOTKEY, WNDCLASSW, WS_CAPTION,
    WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP, WS_THICKFRAME,
};
use windows::core::{BOOL, GUID, HSTRING, Interface, PCWSTR, PWSTR, implement, w};

use crate::geometry::Rect;
use crate::music::{Can, Command, Reading, Repeat, Sound};
use crate::shortcuts::{self, Press, Shortcut};
use crate::batteries::Entry;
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

/// The charge of a Bluetooth device, whether it is connected, and what it is. Windows shows them in its settings;
/// the first two have no name in its headers.
const BLUETOOTH_BATTERY: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0x104ea319_6ee2_4701_bd47_8ddbf425bbe5), pid: 2 };
const BLUETOOTH_CONNECTED: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0x83da6326_97a6_4088_9453_a1923f573b29), pid: 15 };
const DEVICE_CATEGORY: DEVPROPKEY = DEVPROPKEY { fmtid: GUID::from_u128(0x78c34fc8_104a_4aca_9ea4_524d52996e57), pid: 90 };

/// What Windows keeps for the paired Bluetooth devices, the ones that are not connected included.
pub fn bluetooth_entries() -> Vec<Entry> {
    ["BTHENUM", "BTHLE"].into_iter().flat_map(device_ids).filter_map(|id| bluetooth_entry(&id)).collect()
}

fn device_ids(enumerator: &str) -> Vec<String> {
    let filter = HSTRING::from(enumerator);
    let which = CM_GETIDLIST_FILTER_ENUMERATOR | CM_GETIDLIST_FILTER_PRESENT;
    let mut length = 0;
    if unsafe { CM_Get_Device_ID_List_SizeW(&mut length, &filter, which) } != CR_SUCCESS {
        return Vec::new();
    }
    let mut ids = vec![0; length as usize];
    if unsafe { CM_Get_Device_ID_ListW(&filter, &mut ids, which) } != CR_SUCCESS {
        return Vec::new();
    }
    ids.split(|&c| c == 0).filter(|id| !id.is_empty()).map(String::from_utf16_lossy).collect()
}

fn bluetooth_entry(id: &str) -> Option<Entry> {
    let mut node = 0;
    if unsafe { CM_Locate_DevNodeW(&mut node, &HSTRING::from(id), CM_LOCATE_DEVNODE_NORMAL) } != CR_SUCCESS {
        return None;
    }
    let text = |key| device_property(node, key).map(|bytes| text_of(&bytes)).unwrap_or_default();
    let byte = |key| device_property(node, key).and_then(|bytes| bytes.first().copied());
    let container = device_property(node, &DEVPKEY_Device_ContainerId).unwrap_or_default();
    Some(Entry {
        id: id.to_owned(),
        container: container.iter().map(|byte| format!("{byte:02x}")).collect(),
        name: text(&DEVPKEY_NAME),
        category: text(&DEVICE_CATEGORY),
        percent: byte(&BLUETOOTH_BATTERY),
        connected: byte(&BLUETOOTH_CONNECTED).is_some_and(|yes| yes != 0),
    })
}

/// The bytes of a property; `None` when the device does not have it.
fn device_property(node: u32, key: &DEVPROPKEY) -> Option<Vec<u8>> {
    let mut kind = DEVPROPTYPE::default();
    let mut size = 0;
    unsafe { CM_Get_DevNode_PropertyW(node, key, &mut kind, None, &mut size, 0) };
    if size == 0 {
        return None;
    }
    let mut bytes = vec![0; size as usize];
    let read = unsafe { CM_Get_DevNode_PropertyW(node, key, &mut kind, Some(bytes.as_mut_ptr()), &mut size, 0) };
    (read == CR_SUCCESS).then_some(bytes)
}

/// The first text in UTF-16 bytes; a list has more after it.
fn text_of(bytes: &[u8]) -> String {
    let units = bytes.as_chunks::<2>().0.iter().map(|pair| u16::from_le_bytes(*pair));
    String::from_utf16_lossy(&units.take_while(|&unit| unit != 0).collect::<Vec<_>>())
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

/// Calls `woke` when the computer wakes from sleep, on a thread of Windows's own, until the app ends.
pub fn follow_resume(woke: impl Fn() + Send + Sync + 'static) {
    // Kept until the app ends, as Windows keeps calling it; the parameters too, as they are not copied.
    let woke: PowerChanged = Box::new(woke);
    let woke: &'static PowerChanged = Box::leak(Box::new(woke));
    let ask = Box::leak(Box::new(DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS {
        Callback: Some(on_resume),
        Context: woke as *const PowerChanged as *mut c_void,
    }));
    let mut registration = std::ptr::null_mut();
    let recipient = HANDLE(ask as *const _ as *mut c_void);
    let done = unsafe { PowerRegisterSuspendResumeNotification(DEVICE_NOTIFY_CALLBACK, recipient, &mut registration) };
    if done.is_err() {
        eprintln!("Windows does not tell when the computer wakes: {done:?}");
    }
}

unsafe extern "system" fn on_resume(context: *const c_void, what: u32, _: *const c_void) -> u32 {
    if what == PBT_APMRESUMEAUTOMATIC {
        // SAFETY: `follow_resume` passes this pointer and never frees it.
        let woke = unsafe { &*(context as *const PowerChanged) };
        woke();
    }
    0
}

/// Why there is no location.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NoLocation {
    /// It is turned off in the Windows settings, for everyone or for desktop apps.
    Denied,
    Failed,
}

/// Where the computer is: latitude and longitude. Waits for it, and for the user if Windows asks them.
pub fn location() -> Result<(f64, f64), NoLocation> {
    let access = wait(Duration::from_secs(60), |done| {
        Geolocator::RequestAccessAsync()?.when(move |result| {
            let _ = done.send(result);
        })
    });
    match access {
        Ok(GeolocationAccessStatus::Allowed) => {}
        Ok(_) => return Err(NoLocation::Denied),
        Err(_) => return Err(NoLocation::Failed),
    }
    let seconds = |seconds: i64| TimeSpan { Duration: seconds * 10_000_000 };
    let found = wait(Duration::from_secs(30), |done| {
        Geolocator::new()?.GetGeopositionAsyncWithAgeAndTimeout(seconds(600), seconds(20))?.when(move |result| {
            let _ = done.send(result.and_then(|found| found.Coordinate()?.Point()?.Position()));
        })
    });
    found.map(|at| (at.Latitude, at.Longitude)).map_err(|_| NoLocation::Failed)
}

/// Opens the page of the Windows settings where the location is turned on.
pub fn open_location_settings() {
    unsafe { ShellExecuteW(None, w!("open"), w!("ms-settings:privacy-location"), None, None, SW_SHOWNORMAL) };
}

/// Opens an address in the app Windows has for it, such as the browser. Only for addresses of our own making, and those
/// that were checked (`is_meeting` in `calendar.rs`).
pub fn open_address(address: &str) {
    unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(address), None, None, SW_SHOWNORMAL) };
}

/// Puts a text on the clipboard. The web side cannot: its window does not have the focus.
pub fn copy(text: &str) -> Result<(), String> {
    let text: Vec<u16> = text.encode_utf16().chain([0]).collect();
    let copied = unsafe {
        OpenClipboard(None).and_then(|()| {
            let copied = EmptyClipboard().and_then(|()| {
                let memory = GlobalAlloc(GMEM_MOVEABLE, size_of_val(text.as_slice()))?;
                let place = GlobalLock(memory).cast::<u16>();
                if place.is_null() {
                    return Err(windows::core::Error::from_thread());
                }
                place.copy_from_nonoverlapping(text.as_ptr(), text.len());
                let _ = GlobalUnlock(memory);
                // The memory belongs to the clipboard from here on.
                SetClipboardData(CF_UNICODETEXT.0.into(), Some(HANDLE(memory.0)))
            });
            let _ = CloseClipboard();
            copied.map(|_| ())
        })
    };
    copied.map_err(|e| e.to_string())
}

/// A request to an `https://` address.
#[derive(Clone, Copy, Default)]
pub struct Request<'a> {
    pub method: &'a str,
    pub address: &'a str,
    /// Each as "Name: value".
    pub headers: &'a [String],
    pub body: &'a [u8],
}

pub struct Answer {
    pub status: u32,
    /// How many seconds the service asks to be left alone.
    pub retry_after: Option<u64>,
    pub body: Vec<u8>,
}

/// The text at an `https://` address. Anything but a success is an error.
pub fn fetch(address: &str) -> Result<String, String> {
    let answer = request(Request { method: "GET", address, ..Request::default() })?;
    if answer.status != 200 {
        return Err(format!("the answer was {}", answer.status));
    }
    Ok(String::from_utf8_lossy(&answer.body).into_owned())
}

/// Asks through Windows's own client: it knows the user's proxy and certificates. An error is only when no
/// answer came; every status is an answer.
///
/// WinHTTP, because `Windows.Web.Http` and WinINet cannot agree on a secure connection with
/// api.open-meteo.com (0x80072F8F), while this and the browsers can.
pub fn request(request: Request) -> Result<Answer, String> {
    let rest = request.address.strip_prefix("https://").ok_or("not an https address")?;
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    send(&HSTRING::from(host), &HSTRING::from(format!("/{path}")), request).map_err(|e| e.to_string())
}

/// A handle of WinHTTP, closed at the end.
struct Http(*mut c_void);

impl Http {
    fn new(handle: *mut c_void) -> windows::core::Result<Self> {
        if handle.is_null() { Err(windows::core::Error::from_thread()) } else { Ok(Self(handle)) }
    }
}

impl Drop for Http {
    fn drop(&mut self) {
        let _ = unsafe { WinHttpCloseHandle(self.0) };
    }
}

fn send(host: &HSTRING, path: &HSTRING, asked: Request) -> windows::core::Result<Answer> {
    const TIMEOUT_MS: i32 = 10_000;
    let headers: Vec<u16> = asked.headers.join("\r\n").encode_utf16().collect();
    unsafe {
        // Without a name for the client: the services need to know nothing of it.
        let session = Http::new(WinHttpOpen(None, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, None, None, 0))?;
        WinHttpSetTimeouts(session.0, TIMEOUT_MS, TIMEOUT_MS, TIMEOUT_MS, TIMEOUT_MS)?;
        let connection = Http::new(WinHttpConnect(session.0, host, INTERNET_DEFAULT_HTTPS_PORT, 0))?;
        let method = HSTRING::from(asked.method);
        let request = Http::new(WinHttpOpenRequest(connection.0, &method, path, None, None, std::ptr::null(), WINHTTP_FLAG_SECURE))?;
        let headers = (!headers.is_empty()).then_some(headers.as_slice());
        let body = (!asked.body.is_empty()).then(|| asked.body.as_ptr().cast());
        let length = asked.body.len() as u32;
        WinHttpSendRequest(request.0, headers, body, length, length, 0)?;
        WinHttpReceiveResponse(request.0, std::ptr::null_mut())?;

        let number = |what: u32| {
            let (mut value, mut size) = (0u32, size_of::<u32>() as u32);
            let what = what | WINHTTP_QUERY_FLAG_NUMBER;
            WinHttpQueryHeaders(request.0, what, None, Some((&raw mut value).cast()), &mut size, std::ptr::null_mut()).map(|()| value)
        };
        let status = number(WINHTTP_QUERY_STATUS_CODE)?;
        let retry_after = number(WINHTTP_QUERY_RETRY_AFTER).ok().map(u64::from);
        let (mut body, mut part) = (Vec::new(), [0u8; 8192]);
        loop {
            let mut read = 0;
            WinHttpReadData(request.0, part.as_mut_ptr().cast(), part.len() as u32, &mut read)?;
            if read == 0 {
                return Ok(Answer { status, retry_after, body });
            }
            body.extend_from_slice(&part[..read as usize]);
        }
    }
}

/// Bytes nobody can guess.
pub fn random<const N: usize>() -> Option<[u8; N]> {
    let mut bytes = [0; N];
    unsafe { BCryptGenRandom(None, &mut bytes, BCRYPT_USE_SYSTEM_PREFERRED_RNG) }.is_ok().then_some(bytes)
}

pub fn sha256(text: &[u8]) -> Option<[u8; 32]> {
    let mut hash = [0; 32];
    unsafe { BCryptHash(BCRYPT_SHA256_ALG_HANDLE, None, text, &mut hash) }.is_ok().then_some(hash)
}

/// Keeps a secret in Windows Credential Manager, in place of an older one of this name.
pub fn keep_secret(name: &str, secret: &str) -> Result<(), String> {
    let mut target: Vec<u16> = name.encode_utf16().chain([0]).collect();
    let mut blob = secret.as_bytes().to_vec();
    let credential = CREDENTIALW {
        Type: CRED_TYPE_GENERIC,
        TargetName: PWSTR(target.as_mut_ptr()),
        CredentialBlobSize: blob.len() as u32,
        CredentialBlob: blob.as_mut_ptr(),
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        ..Default::default()
    };
    unsafe { CredWriteW(&credential, 0) }.map_err(|e| e.to_string())
}

pub fn secret(name: &str) -> Option<String> {
    let mut found = std::ptr::null_mut();
    unsafe {
        CredReadW(&HSTRING::from(name), CRED_TYPE_GENERIC, None, &mut found).ok()?;
        let blob = std::slice::from_raw_parts((*found).CredentialBlob, (*found).CredentialBlobSize as usize);
        let secret = String::from_utf8(blob.to_vec()).ok();
        CredFree(found.cast());
        secret
    }
}

pub fn forget_secret(name: &str) -> Result<(), String> {
    match unsafe { CredDeleteW(&HSTRING::from(name), CRED_TYPE_GENERIC, None) } {
        Err(error) if error.code() != ERROR_NOT_FOUND.to_hresult() => Err(error.to_string()),
        _ => Ok(()),
    }
}

/// What a player told of.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MediaNews {
    /// Another song, or its cover.
    Song,
    /// The position, playing or paused, or the players themselves.
    Playback,
}

type Tell = Arc<dyn Fn(MediaNews) + Send + Sync>;

/// The players Windows knows of: every app that shows in its volume panel.
pub struct Media {
    sessions: Sessions,
    tell: Tell,
    /// The players have changed since they were last asked for.
    stale: Arc<AtomicBool>,
    heard: Vec<Heard>,
}

/// A player whose changes are listened to. Windows stops telling when it is dropped.
struct Heard {
    session: Session,
    /// The app, and a number when it has several players.
    id: String,
    tokens: (i64, i64, i64),
}

impl Drop for Heard {
    fn drop(&mut self) {
        let _ = self.session.RemoveMediaPropertiesChanged(self.tokens.0);
        let _ = self.session.RemovePlaybackInfoChanged(self.tokens.1);
        let _ = self.session.RemoveTimelinePropertiesChanged(self.tokens.2);
    }
}

impl Heard {
    fn new(session: Session, id: String, tell: &Tell) -> windows::core::Result<Self> {
        let (song, playback, timeline) = (tell.clone(), tell.clone(), tell.clone());
        let tokens = (
            session.MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
                song(MediaNews::Song);
                Ok(())
            }))?,
            session.PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| {
                playback(MediaNews::Playback);
                Ok(())
            }))?,
            session.TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| {
                timeline(MediaNews::Playback);
                Ok(())
            }))?,
        );
        Ok(Self { session, id, tokens })
    }

    fn read(&self) -> windows::core::Result<Reading> {
        let song = wait(MEDIA_WAIT, |done| {
            self.session.TryGetMediaPropertiesAsync()?.when(move |result| {
                let _ = done.send(result);
            })
        })
        .map_err(|e| windows::core::Error::new(E_FAIL, e))?;
        let (playback, timeline) = (self.session.GetPlaybackInfo()?, self.session.GetTimelineProperties()?);
        let controls = playback.Controls()?;
        let ms = |time: TimeSpan| (time.Duration / 10_000).max(0) as u64;
        let start = ms(timeline.StartTime()?);
        // From the start of 1601 to that of 1970.
        let told = timeline.LastUpdatedTime()?.UniversalTime / 10_000 - 11_644_473_600_000;
        Ok(Reading {
            id: self.id.clone(),
            app: self.session.SourceAppUserModelId()?.to_string(),
            title: song.Title()?.to_string(),
            artist: song.Artist()?.to_string(),
            album: song.AlbumTitle()?.to_string(),
            video: playback.PlaybackType().and_then(|kind| kind.Value()).is_ok_and(|kind| kind == MediaPlaybackType::Video),
            playing: playback.PlaybackStatus()? == PlaybackStatus::Playing,
            length: ms(timeline.EndTime()?).saturating_sub(start),
            position: ms(timeline.Position()?).saturating_sub(start),
            at: u64::try_from(told).unwrap_or(0),
            rate: playback.PlaybackRate().and_then(|rate| rate.Value()).ok().filter(|rate| *rate > 0.0).unwrap_or(1.0),
            shuffle: playback.IsShuffleActive().and_then(|on| on.Value()).unwrap_or(false),
            repeat: match playback.AutoRepeatMode().and_then(|mode| mode.Value()) {
                Ok(MediaPlaybackAutoRepeatMode::Track) => Repeat::One,
                Ok(MediaPlaybackAutoRepeatMode::List) => Repeat::All,
                _ => Repeat::Off,
            },
            can: Can {
                toggle: controls.IsPlayPauseToggleEnabled()? || controls.IsPlayEnabled()? || controls.IsPauseEnabled()?,
                next: controls.IsNextEnabled()?,
                previous: controls.IsPreviousEnabled()?,
                seek: controls.IsPlaybackPositionEnabled()?,
                shuffle: controls.IsShuffleEnabled()?,
                repeat: controls.IsRepeatEnabled()?,
            },
        })
    }

    fn cover(&self) -> Result<Vec<u8>, String> {
        let text = |e: windows::core::Error| e.to_string();
        let song = wait(MEDIA_WAIT, |done| {
            self.session.TryGetMediaPropertiesAsync()?.when(move |result| {
                let _ = done.send(result);
            })
        })?;
        let picture = song.Thumbnail().map_err(text)?;
        // The stream may not go to another thread, so its reader is made in the answer.
        let (reader, size) = wait(MEDIA_WAIT, |done| {
            picture.OpenReadAsync()?.when(move |result| {
                let _ = done.send(result.and_then(|stream| {
                    let size = u32::try_from(stream.Size()?).ok().filter(|size| (1..=LARGEST_COVER).contains(size));
                    let size = size.ok_or_else(|| windows::core::Error::new(E_FAIL, "the cover is empty or too large"))?;
                    Ok((DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?, size))
                }));
            })
        })?;
        let read = wait(MEDIA_WAIT, |done| {
            reader.LoadAsync(size)?.cast::<windows_future::IAsyncOperation<u32>>()?.when(move |result| {
                let _ = done.send(result);
            })
        })?;
        let mut bytes = vec![0; read as usize];
        reader.ReadBytes(&mut bytes).map_err(text)?;
        Ok(bytes)
    }
}

const MEDIA_WAIT: Duration = Duration::from_secs(2);
const LARGEST_COVER: u32 = 8 * 1024 * 1024;

impl Media {
    /// Calls `tell` on a thread of Windows's own.
    pub fn new(tell: impl Fn(MediaNews) + Send + Sync + 'static) -> Result<Self, String> {
        let sessions = wait(Duration::from_secs(10), |done| {
            Sessions::RequestAsync()?.when(move |result| {
                let _ = done.send(result);
            })
        })?;
        let (tell, stale): (Tell, _) = (Arc::new(tell), Arc::new(AtomicBool::new(true)));
        let (told, marked) = (tell.clone(), stale.clone());
        sessions
            .SessionsChanged(&TypedEventHandler::new(move |_, _| {
                marked.store(true, Ordering::Relaxed);
                told(MediaNews::Song);
                Ok(())
            }))
            .map_err(|e| e.to_string())?;
        Ok(Self { sessions, tell, stale, heard: Vec::new() })
    }

    /// Every player and what it plays now. One that gives no answer is left out.
    pub fn players(&mut self) -> Vec<Reading> {
        if self.stale.swap(false, Ordering::Relaxed) {
            self.listen();
        }
        self.heard.iter().filter_map(|heard| heard.read().ok()).collect()
    }

    fn listen(&mut self) {
        self.heard.clear();
        let Ok(sessions) = self.sessions.GetSessions() else { return };
        for session in sessions {
            let Ok(app) = session.SourceAppUserModelId() else { continue };
            let of_app = self.heard.iter().filter(|heard| heard.id.split('#').next() == Some(&app.to_string())).count();
            if let Ok(heard) = Heard::new(session, format!("{app}#{of_app}"), &self.tell) {
                self.heard.push(heard);
            }
        }
    }

    pub fn cover(&self, id: &str) -> Option<Vec<u8>> {
        self.heard.iter().find(|heard| heard.id == id)?.cover().ok()
    }

    /// Asks the player to do something; the player tells what came of it.
    pub fn command(&self, id: &str, command: Command) {
        let Some(Heard { session, .. }) = self.heard.iter().find(|heard| heard.id == id) else { return };
        let asked = match command {
            Command::Play => session.TryPlayAsync(),
            Command::Pause => session.TryPauseAsync(),
            Command::Next => session.TrySkipNextAsync(),
            Command::Previous => session.TrySkipPreviousAsync(),
            Command::Seek { to } => session.TryChangePlaybackPositionAsync(to as i64 * 10_000),
            Command::Shuffle { on } => session.TryChangeShuffleActiveAsync(on),
            Command::Repeat { mode } => session.TryChangeAutoRepeatModeAsync(match mode {
                Repeat::Off => MediaPlaybackAutoRepeatMode::None,
                Repeat::One => MediaPlaybackAutoRepeatMode::Track,
                Repeat::All => MediaPlaybackAutoRepeatMode::List,
            }),
        };
        if let Err(error) = asked {
            eprintln!("the player did not take {command:?}: {error}");
        }
    }
}

/// Turns the volume of the sounds `is` picks by `by` percent, as the volume mixer of Windows does. Gives the
/// new volume; `None` when none of them is there.
pub fn turn_volume(by: i32, is: impl Fn(&Sound) -> bool) -> Option<u8> {
    unsafe {
        // Not an error when it was done before on this thread.
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let manager: IAudioSessionManager2 = devices.GetDefaultAudioEndpoint(eRender, eMultimedia).ok()?.Activate(CLSCTX_ALL, None).ok()?;
        let sessions = manager.GetSessionEnumerator().ok()?;
        let of_player: Vec<ISimpleAudioVolume> = (0..sessions.GetCount().ok()?)
            .filter_map(|i| {
                let session: IAudioSessionControl2 = sessions.GetSession(i).ok()?.cast().ok()?;
                is(&sound_of(session.GetProcessId().ok()?)?).then(|| session.cast().ok())?
            })
            .collect();
        let now = of_player.first()?.GetMasterVolume().ok()?;
        let new = ((now * 100.0).round() as i32 + by).clamp(0, 100);
        for volume in &of_player {
            let _ = volume.SetMasterVolume(new as f32 / 100.0, std::ptr::null());
        }
        Some(new as u8)
    }
}

fn sound_of(process: u32) -> Option<Sound> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process).ok()?;
        let (mut path, mut length) = ([0u16; 1024], 1024);
        let named = QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(path.as_mut_ptr()), &mut length);
        let (mut app, mut app_length) = ([0u16; 256], 256);
        let packaged = GetApplicationUserModelId(handle, &mut app_length, Some(PWSTR(app.as_mut_ptr()))).is_ok();
        let _ = CloseHandle(handle);
        named.ok()?;
        let path = String::from_utf16_lossy(&path[..length as usize]);
        Some(Sound {
            program: path.rsplit('\\').next().unwrap_or_default().to_string(),
            app: packaged.then(|| String::from_utf16_lossy(&app[..(app_length as usize).saturating_sub(1)])),
        })
    }
}

type Done<T> = mpsc::Sender<windows::core::Result<T>>;

/// Starts something that Windows ends on another thread, and waits for it, but no longer than `most`.
fn wait<T>(most: Duration, start: impl FnOnce(Done<T>) -> windows::core::Result<()>) -> Result<T, String> {
    let (done, answer) = mpsc::channel();
    start(done).map_err(|e| e.to_string())?;
    answer.recv_timeout(most).map_err(|e| e.to_string())?.map_err(|e| e.to_string())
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
