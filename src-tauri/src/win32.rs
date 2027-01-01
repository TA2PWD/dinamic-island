//! The few things the island asks Windows: where the pointer is, which windows
//! someone can see, keeping the island above them, where typing goes, shortcuts, the
//! computer's own signals and its language, where the computer is, the players of music and their volume,
//! requests to the internet, secrets, the clipboard, pictures, the computer's load and the programs that run, and a pipe
//! that its own hooks call, the names on the disks, the apps of the Start menu, and the power and the brightness.

use std::ffi::{OsString, c_void};
use std::fs::File;
use std::io::{Read, Write};
use std::os::windows::ffi::OsStringExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, mpsc};
use std::thread;
use std::time::Duration;

use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED, COREWEBVIEW2_PROCESS_KIND,
    COREWEBVIEW2_PROCESS_KIND_RENDERER, ICoreWebView2Environment13, ICoreWebView2ProcessExtendedInfoCollection,
};
use webview2_com::{GetProcessExtendedInfosCompletedHandler, ProcessFailedEventHandler};
use windows::Data::Pdf::PdfDocument;
use windows::Devices::Geolocation::{GeolocationAccessStatus, Geolocator};
use windows::Foundation::{TimeSpan, TypedEventHandler};
use windows::Globalization::Calendar;
use windows::Graphics::Imaging::BitmapDecoder;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Sessions,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus,
};
use windows::Media::Ocr::OcrEngine;
use windows::Media::{MediaPlaybackAutoRepeatMode, MediaPlaybackType};
use windows::Storage::StorageFile;
use windows::Storage::Streams::{DataReader, DataWriter, InMemoryRandomAccessStream};
use windows::Wdk::System::SystemInformation::{NtQuerySystemInformation, SYSTEM_INFORMATION_CLASS, SystemProcessInformation};
use windows::Wdk::System::Threading::{NtQueryInformationProcess, ProcessCommandLineInformation};
use windows::Win32::Devices::DeviceAndDriverInstallation::{
    CM_GETIDLIST_FILTER_ENUMERATOR, CM_GETIDLIST_FILTER_PRESENT, CM_Get_DevNode_PropertyW, CM_Get_Device_ID_List_SizeW,
    CM_Get_Device_ID_ListW, CM_LOCATE_DEVNODE_NORMAL, CM_Locate_DevNodeW, CR_SUCCESS,
};
use windows::Win32::Devices::Properties::{DEVPKEY_Device_ContainerId, DEVPKEY_NAME, DEVPROPTYPE};
use windows::Win32::Foundation::{
    SIZE,
    COLORREF, CloseHandle, DEVPROPKEY, E_ACCESSDENIED, PROPERTYKEY, DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS, E_ABORT, E_FAIL, ERROR_ALREADY_EXISTS, ERROR_FILE_NOT_FOUND, GetLastError, ERROR_NOT_FOUND, ERROR_PIPE_CONNECTED, GlobalFree, HANDLE,
    HGLOBAL, HLOCAL, HWND, LPARAM, LRESULT, LocalFree, POINT, POINTL, RECT, S_OK, STATUS_INFO_LENGTH_MISMATCH, UNICODE_STRING, WAIT_OBJECT_0,
    WPARAM,
};
use windows::Win32::Globalization::{GetUserPreferredUILanguages, MUI_LANGUAGE_NAME};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE, IDXGIFactory1};
use windows::Win32::Graphics::Gdi::{
    BITMAPINFO, BITMAPINFOHEADER, CreateCompatibleDC, CreateDIBSection, DIB_RGB_COLORS, DeleteDC, DeleteObject, GdiFlush, GetDC, GetMonitorInfoW, HALFTONE,
    MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromPoint, ReleaseDC, SRCCOPY, SelectObject, SetStretchBltMode, StretchBlt, HPALETTE,
};
use windows::Win32::Graphics::Imaging::{
    CLSID_WICImagingFactory, GUID_ContainerFormatBmp, GUID_ContainerFormatPng, GUID_WICPixelFormat24bppBGR, GUID_WICPixelFormat32bppBGRA,
    IWICBitmapSource, IWICImagingFactory, WICBitmapCacheOnLoad, WICBitmapEncoderNoCache, WICBitmapInterpolationModeFant,
    WICBitmapTransformRotate90, WICBitmapTransformRotate180, WICBitmapTransformRotate270, WICConvertBitmapSource,
    WICDecodeMetadataCacheOnDemand, WICBitmapUsePremultipliedAlpha,
};
use windows::Win32::Devices::Display::{
    DISPLAY_BRIGHTNESS, DISPLAYPOLICY_AC, DISPLAYPOLICY_DC, IOCTL_VIDEO_QUERY_DISPLAY_BRIGHTNESS, IOCTL_VIDEO_SET_DISPLAY_BRIGHTNESS,
};
use windows::Win32::Media::Audio::Endpoints::{IAudioEndpointVolume, IAudioMeterInformation};
use windows::Win32::Media::Audio::{
    AUDCLNT_SHAREMODE_SHARED, AudioSessionStateActive, DEVICE_STATE, DEVICE_STATE_ACTIVE, EDataFlow, ERole, IAudioCaptureClient, IAudioClient,
    IAudioSessionControl2, IAudioSessionManager2, IMMDevice, IMMDeviceEnumerator, IMMEndpoint, IMMNotificationClient, IMMNotificationClient_Impl,
    ISimpleAudioVolume, MMDeviceEnumerator, PlaySoundW, SND_ASYNC, SND_MEMORY, SND_NODEFAULT, eCapture, eCommunications, eConsole, eMultimedia,
    eRender,
};
use windows::Win32::NetworkManagement::IpHelper::{
    GetExtendedTcpTable, MIB_TCP6ROW_OWNER_PID, MIB_TCPROW_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER,
};
use windows::Win32::Networking::NetworkListManager::{
    INetworkListManager, INetworkListManagerEvents, INetworkListManagerEvents_Impl, NLM_CONNECTIVITY, NetworkListManager,
};
use windows::Win32::Networking::WinHttp::{
    INTERNET_DEFAULT_HTTPS_PORT, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_FLAG_SECURE, WINHTTP_OPTION_REDIRECT_POLICY,
    WINHTTP_OPTION_REDIRECT_POLICY_NEVER, WINHTTP_QUERY_ETAG, WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_LOCATION, WINHTTP_QUERY_RETRY_AFTER,
    WINHTTP_QUERY_STATUS_CODE, WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest, WinHttpQueryHeaders, WinHttpReadData,
    WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetOption, WinHttpSetTimeouts,
};
use windows::Win32::Networking::WinSock::{AF_INET, AF_INET6};
use windows::Win32::Security::Credentials::{
    CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredDeleteW, CredEnumerateW, CredFree, CredReadW, CredWriteW,
};
use windows::Win32::Security::Cryptography::{
    BCRYPT_SHA256_ALG_HANDLE, BCRYPT_USE_SYSTEM_PREFERRED_RNG, BCryptGenRandom, BCryptHash, CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN,
    CryptProtectData, CryptUnprotectData,
};
use windows::Win32::Security::{
    AdjustTokenPrivileges, GetTokenInformation, LUID_AND_ATTRIBUTES, LookupPrivilegeValueW, SE_PRIVILEGE_ENABLED, SE_SHUTDOWN_NAME, TOKEN_ADJUST_PRIVILEGES,
    TOKEN_ELEVATION, TOKEN_PRIVILEGES, TOKEN_QUERY, TokenElevation,
};
use windows::Win32::Storage::FileSystem::{
    COPYFILE_FLAGS, FILE_FLAG_FIRST_PIPE_INSTANCE, FILE_FLAGS_AND_ATTRIBUTES, PIPE_ACCESS_DUPLEX, COPYPROGRESSROUTINE_PROGRESS, CopyFileExW, FILE_NOTIFY_CHANGE_FILE_NAME, FILE_NOTIFY_CHANGE_LAST_WRITE,
    FindFirstChangeNotificationW, FindNextChangeNotification, LPPROGRESS_ROUTINE_CALLBACK_REASON, PROGRESS_CANCEL, PROGRESS_CONTINUE,
    CreateFileW, FILE_FLAG_BACKUP_SEMANTICS, FILE_LIST_DIRECTORY, FILE_NOTIFY_CHANGE_DIR_NAME, FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE,
    GetDriveTypeW, GetLogicalDrives, OPEN_EXISTING, ReadDirectoryChangesW,
    GetDiskFreeSpaceExW, GetFileVersionInfoSizeW, GetFileVersionInfoW, QueryDosDeviceW, VerQueryValueW,
};
use windows::Win32::Storage::Packaging::Appx::GetApplicationUserModelId;
use windows::Win32::Storage::EnhancedStorage::{PKEY_AppUserModel_ID, PKEY_Link_Arguments, PKEY_Link_TargetParsingPath};
use windows::Win32::System::Com::StructuredStorage::{PROPVARIANT, PropVariantToGUID};
use windows::Win32::System::Com::{
    CLSCTX_ALL, STGM_READ, COINIT_APARTMENTTHREADED, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, DVASPECT_CONTENT, FORMATETC, IConnectionPoint,
    IConnectionPointContainer, IDataObject, STGMEDIUM, STGMEDIUM_0, STREAM_SEEK_END, STREAM_SEEK_SET, TYMED_HGLOBAL, TYMED_ISTREAM,
};
use windows::Win32::System::DataExchange::{
    AddClipboardFormatListener, CloseClipboard, EmptyClipboard, GetClipboardData, GetClipboardOwner, IsClipboardFormatAvailable, OpenClipboard,
    RegisterClipboardFormatW, SetClipboardData,
};
use windows::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JobObjectExtendedLimitInformation, SetInformationJobObject, TerminateJobObject,
};
use windows::Win32::System::Memory::{GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock};
use windows::Win32::System::Ole::{
    CF_DIB, CF_HDROP, CF_UNICODETEXT, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_NONE, DoDragDrop, IDropSource, IDropSource_Impl, IDropTarget,
    IDropTarget_Impl, OleInitialize, RegisterDragDrop, ReleaseStgMedium,
};
use windows::Win32::System::Console::{AttachConsole, FreeConsole, GetConsoleWindow};
use windows::Win32::System::Performance::{
    PDH_FMT, PDH_FMT_COUNTERVALUE, PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY, PDH_MORE_DATA, PdhAddEnglishCounterW,
    PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW, PdhGetFormattedCounterValue, PdhOpenQueryW,
};
use windows::Win32::System::Pipes::{
    ConnectNamedPipe, CreateNamedPipeW, PIPE_REJECT_REMOTE_CLIENTS, PIPE_TYPE_BYTE, PIPE_UNLIMITED_INSTANCES, PIPE_WAIT, PeekNamedPipe,
};
use windows::Win32::System::Power::{
    DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS, GetSystemPowerStatus, PowerRegisterSuspendResumeNotification, PowerSettingRegisterNotification,
    SYSTEM_POWER_STATUS, SetSuspendState,
};
use windows::Win32::System::Registry::{
    HKEY_CURRENT_USER, REG_BINARY, REG_SZ, RRF_RT_REG_BINARY, RRF_RT_REG_SZ, RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW,
};
use windows::Win32::System::IO::DeviceIoControl;
use windows::Win32::System::Shutdown::{
    EWX_HYBRID_SHUTDOWN, EWX_REBOOT, EWX_SHUTDOWN, ExitWindowsEx, LockWorkStation, SHTDN_REASON_FLAG_PLANNED, SHTDN_REASON_MAJOR_OTHER,
};
use windows::Win32::System::SystemInformation::{GetLocalTime, GlobalMemoryStatusEx, MEMORYSTATUSEX};
use windows::Win32::System::SystemServices::{GUID_ACDC_POWER_SOURCE, GUID_BATTERY_PERCENTAGE_REMAINING, MK_LBUTTON, MODIFIERKEYS_FLAGS};
use windows::Win32::System::WinRT::RoGetActivationFactory;
use windows::Win32::System::Threading::{
    CreateMutexW, GetCurrentProcess, GetCurrentThread, GetCurrentThreadId, SetThreadPriority, THREAD_MODE_BACKGROUND_BEGIN, GetProcessTimes, INFINITE, OpenProcess, OpenProcessToken, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
    OpenMutexW, PROCESS_TERMINATE, QueryFullProcessImageNameW, SYNCHRONIZATION_SYNCHRONIZE, TerminateProcess, WaitForSingleObject,
};
use windows::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, GetKeyState, HOT_KEY_MODIFIERS, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_KEYUP,
    KEYEVENTF_UNICODE, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN, RegisterHotKey, SendInput, UnregisterHotKey,
    VIRTUAL_KEY, VK_CAPITAL, VK_CONTROL, VK_LBUTTON, VK_LMENU, VK_LSHIFT, VK_LWIN, VK_NUMLOCK, VK_RBUTTON, VK_RMENU, VK_RSHIFT, VK_RWIN, VK_V,
};
use windows::Win32::UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow};
use windows::Win32::UI::Shell::{
    ASSOCF_NONE, ASSOCSTR_EXECUTABLE, AssocIsDangerous, AssocQueryStringW, DragQueryFileW, HDROP, FOS_ALLOWMULTISELECT, FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS, FILEOPENDIALOGOPTIONS, FileOpenDialog, IFileOpenDialog, IShellItem,
    FOF_ALLOWUNDO, FOF_NO_UI, FOFX_EARLYFAILURE, FOFX_RECYCLEONDELETE, FileOperation, IFileOperation, IFileOperationProgressSink, IFileOperationProgressSink_Impl,
    TSF_DELETE_RECYCLE_IF_POSSIBLE, SHCreateItemFromParsingName, SHCreateDataObject,
    BHID_EnumItems, FOLDERID_Desktop, FOLDERID_Documents, FOLDERID_Downloads, FOLDERID_Music, FOLDERID_Pictures, FOLDERID_Profile, FOLDERID_Recent, FOLDERID_Videos, IEnumShellItems, IShellItem2, IShellItemImageFactory, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING, SIIGBF_ICONONLY,
    FOLDERID_LocalAppData, FOLDERID_RoamingAppData, KF_FLAG_DEFAULT, SHCreateMemStream, SHGetKnownFolderPath, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND, SHEmptyRecycleBinW, SHOpenFolderAndSelectItems, SHParseDisplayName, SHQUERYRBINFO, SHQueryRecycleBinW, SIGDN_FILESYSPATH, ShellExecuteW,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CHILDID_SELF, DEVICE_NOTIFY_CALLBACK, DispatchMessageW, EVENT_OBJECT_CLOAKED, EVENT_OBJECT_HIDE, EVENT_OBJECT_SHOW,
    EVENT_OBJECT_UNCLOAKED, EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART, GA_ROOT, GA_ROOTOWNER, GetAncestor,
    OBJID_WINDOW, PBT_APMRESUMEAUTOMATIC, SW_SHOWNORMAL, WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowTextW, GetWindowThreadProcessId, HWND_MESSAGE, PM_NOREMOVE, PeekMessageW, PostThreadMessageW, WINDOW_EX_STYLE, WINDOW_STYLE, WM_APP,
    WM_CLIPBOARDUPDATE,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, EnumChildWindows, EnumWindows, GW_OWNER, GetWindow, IsHungAppWindow, PostMessageW, WM_CLOSE, GWL_EXSTYLE, GWL_STYLE, GetClassNameW, GetCursorPos, GetForegroundWindow, GetMessageW,
    GetShellWindow, GetWindowLongW, GetWindowRect, HWND_TOPMOST, IsIconic, IsWindowVisible, IsZoomed, MSG, RegisterClassW, SWP_NOACTIVATE,
    SWP_NOMOVE, SWP_NOSIZE, SetForegroundWindow, SetWindowPos, WM_DISPLAYCHANGE, WM_DPICHANGED, WM_HOTKEY, WNDCLASSW, WS_CAPTION,
    LWA_ALPHA, SW_HIDE, SW_RESTORE, SWP_ASYNCWINDOWPOS, SWP_SHOWWINDOW, SetLayeredWindowAttributes, ShowWindowAsync, WS_EX_LAYERED, WS_EX_NOACTIVATE,
    WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP, WS_THICKFRAME, IDRETRY, MB_ICONINFORMATION, MB_RETRYCANCEL, MB_SETFOREGROUND, MB_TOPMOST, MessageBoxW,
};
use windows::core::{BOOL, GUID, HRESULT, HSTRING, Interface, PCWSTR, PWSTR, Ref, implement, w};

use crate::clipboard::{App, Clip};
use crate::formats::{self, Format};
use crate::geometry::Rect;
use crate::in_front::Front;
use crate::music::{Can, Command, Reading, Repeat, Sound, Volume};
use crate::shortcuts::{self, Press, Shortcut};
use crate::batteries::Entry;
use crate::calendar;
use crate::shelf::{self, Load};
use crate::signals::Battery;
use crate::sound::{Endpoint, Session as SoundSession, Unheard};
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

/// A program that has opened the pipe. It gets no more once this is dropped.
pub struct Caller(File);

impl Caller {
    /// Whether nobody waits for the answer any more.
    pub fn has_left(&self) -> bool {
        unsafe { PeekNamedPipe(HANDLE(self.0.as_raw_handle()), None, 0, None, None, None) }.is_err()
    }

    pub fn answer(mut self, what: &[u8]) {
        // Closed at once, what was not read yet would be lost. It fails only when the program has left.
        let _ = self.0.write_all(what).and_then(|()| self.0.sync_all());
    }
}

impl Read for Caller {
    fn read(&mut self, into: &mut [u8]) -> std::io::Result<usize> {
        self.0.read(into)
    }
}

/// Gives `called` everyone who opens the pipe; it must not keep them. Programs of this user can, those of other users and computers
/// cannot. Ends only when Windows refuses, such as when another program has the pipe already.
pub fn serve_pipe(name: &str, called: impl Fn(Caller)) -> windows::core::Result<()> {
    const ROOM: u32 = 64 * 1024;
    let name = HSTRING::from(name);
    let next = |first: FILE_FLAGS_AND_ATTRIBUTES| unsafe {
        let how = PIPE_TYPE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS;
        let pipe = CreateNamedPipeW(&name, PIPE_ACCESS_DUPLEX | first, how, PIPE_UNLIMITED_INSTANCES, ROOM, ROOM, 0, None);
        if pipe.is_invalid() { Err(windows::core::Error::from_thread()) } else { Ok(File::from_raw_handle(pipe.0)) }
    };
    let mut pipe = next(FILE_FLAG_FIRST_PIPE_INSTANCE)?;
    loop {
        let came = unsafe { ConnectNamedPipe(HANDLE(pipe.as_raw_handle()), None) };
        // Before this one is taken up, so that there is always one to open.
        let caller = std::mem::replace(&mut pipe, next(FILE_FLAGS_AND_ATTRIBUTES(0))?);
        // It may have come before it was waited for. One that has left again already is let go.
        if came.is_ok() || came.is_err_and(|error| error.code() == ERROR_PIPE_CONNECTED.to_hresult()) {
            called(Caller(caller));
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
    // The main monitor is the one whose top left corner is at 0, 0.
    monitor_at(0, 0).map(|(all, _, scale)| (all, scale))
}

/// The monitor at this point or nearest to it: all of it, what the taskbar leaves of it, and its scale.
pub fn monitor_at(x: i32, y: i32) -> Option<(Rect, Rect, f64)> {
    unsafe {
        let monitor = MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONEAREST);
        let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        GetMonitorInfoW(monitor, &mut info).ok().ok()?;
        let (mut dpi, mut unused) = (0, 0);
        GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut unused).ok()?;
        let rect = |r: RECT| Rect { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        Some((rect(info.rcMonitor), rect(info.rcWork), f64::from(dpi) / 96.0))
    }
}

/// What a part of the screen shows now, made this small: four bytes for each pixel (red, green, blue, 255), row by row from the top.
pub fn picture_of_screen(area: Rect, (width, height): (i32, i32)) -> Option<Vec<u8>> {
    let header = BITMAPINFOHEADER {
        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
        biWidth: width,
        // Below zero: the first row is the top one.
        biHeight: -height,
        biPlanes: 1,
        biBitCount: 32,
        ..Default::default()
    };
    let info = BITMAPINFO { bmiHeader: header, ..Default::default() };
    unsafe {
        let screen = GetDC(None);
        let drawing = CreateCompatibleDC(Some(screen));
        let mut pixels = std::ptr::null_mut();
        let picture = CreateDIBSection(Some(drawing), &info, DIB_RGB_COLORS, &mut pixels, None, 0).ok().filter(|_| !pixels.is_null());
        let taken = picture.and_then(|picture| {
            let before = SelectObject(drawing, picture.into());
            // Each small pixel is the mean of what it stands for.
            SetStretchBltMode(drawing, HALFTONE);
            let done = StretchBlt(drawing, 0, 0, width, height, Some(screen), area.left, area.top, area.width(), area.height(), SRCCOPY);
            let _ = GdiFlush();
            let bytes = done.as_bool().then(|| std::slice::from_raw_parts(pixels.cast::<u8>(), (width * height * 4) as usize).to_vec());
            SelectObject(drawing, before);
            let _ = DeleteObject(picture.into());
            bytes
        });
        let _ = DeleteDC(drawing);
        ReleaseDC(None, screen);
        let mut taken = taken?;
        // Windows gives blue first, and nothing for how solid a pixel is.
        for pixel in taken.as_chunks_mut::<4>().0 {
            pixel.swap(0, 2);
            pixel[3] = 255;
        }
        Some(taken)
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

/// The same, but `None` while it goes to the island itself, or to no window at all.
pub fn focused_elsewhere() -> Option<isize> {
    let window = focused_window();
    process_of(window).filter(|process| *process != std::process::id()).map(|_| window)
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

/// The same for one that may be minimised, after a press on the island while another app has the keyboard. Windows lets only the
/// process with the last input do it, and the press went to the one of WebView2: a mouse input that does nothing makes it this one.
pub fn bring_forward(hwnd: isize) {
    let window = HWND(hwnd as *mut c_void);
    let nothing = INPUT { r#type: INPUT_MOUSE, ..Default::default() };
    unsafe { SendInput(&[nothing], std::mem::size_of::<INPUT>() as i32) };
    if unsafe { IsIconic(window) }.as_bool() {
        let _ = unsafe { ShowWindowAsync(window, SW_RESTORE) };
    }
    focus_window(hwnd);
}

/// The window that shows the console of a process, such as Windows Terminal. A process has one console at a time and gives up its own for
/// this, so the app itself never calls it: `hook.rs` starts it once more only to ask.
pub fn console_window(process: u32) -> Option<isize> {
    unsafe {
        let _ = FreeConsole();
        AttachConsole(process).ok()?;
        let shown = GetAncestor(GetConsoleWindow(), GA_ROOTOWNER);
        let _ = FreeConsole();
        (!shown.is_invalid() && IsWindowVisible(shown).as_bool()).then_some(shown.0 as isize)
    }
}

/// When a process started, in Windows' own count; `None` when there is none.
pub fn started(process: u32) -> Option<u64> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process).ok()?;
        let (mut start, mut end, mut kernel, mut user) = Default::default();
        let read = GetProcessTimes(handle, &mut start, &mut end, &mut kernel, &mut user);
        let _ = CloseHandle(handle);
        read.ok()?;
        // One that has ended can still be asked for while someone holds on to it.
        (end.dwLowDateTime == 0 && end.dwHighDateTime == 0).then_some(u64::from(start.dwHighDateTime) << 32 | u64::from(start.dwLowDateTime))
    }
}

/// A program together with everything it starts, so that all of it can be ended.
pub struct Job(HANDLE);

// SAFETY: a handle of a job is not bound to a thread.
unsafe impl Send for Job {}
unsafe impl Sync for Job {}

impl Job {
    /// `with_us`: it ends when the island does, however that comes about.
    pub fn new(with_us: bool) -> std::io::Result<Self> {
        let job = Self(unsafe { CreateJobObjectW(None, None) }?);
        if with_us {
            let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let size = size_of_val(&limits) as u32;
            unsafe { SetInformationJobObject(job.0, JobObjectExtendedLimitInformation, (&raw const limits).cast(), size) }?;
        }
        Ok(job)
    }

    /// What it has started before this is left out, so it is called right after the start.
    pub fn take(&self, program: &std::process::Child) -> std::io::Result<()> {
        Ok(unsafe { AssignProcessToJobObject(self.0, HANDLE(program.as_raw_handle())) }?)
    }

    pub fn end(&self) {
        let _ = unsafe { TerminateJobObject(self.0, 1) };
    }
}

impl Drop for Job {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.0) };
    }
}

/// The windows of these programs, the minimised ones too, with their titles; the one in front first.
pub fn windows_of(programs: &[&str]) -> Vec<(isize, String)> {
    unsafe extern "system" fn take(hwnd: HWND, all: LPARAM) -> BOOL {
        // SAFETY: `windows_of` passes this pointer and outlives the enumeration.
        let all = unsafe { &mut *(all.0 as *mut Vec<isize>) };
        if unsafe { IsWindowVisible(hwnd) }.as_bool() {
            all.push(hwnd.0 as isize);
        }
        BOOL(1)
    }
    let mut all: Vec<isize> = Vec::new();
    let _ = unsafe { EnumWindows(Some(take), LPARAM(&mut all as *mut Vec<isize> as isize)) };
    let named = all.into_iter().filter_map(|window| Some((window, title_of(window).filter(|title| !title.is_empty())?)));
    named.filter(|(window, _)| program_of(*window).is_some_and(|program| programs.contains(&program.as_str()))).collect()
}

/// The program Windows opens addresses of this kind with, such as "vscode".
pub fn program_for(scheme: &str) -> Option<PathBuf> {
    let (mut path, mut length) = ([0u16; 1024], 1024);
    let found = unsafe { AssocQueryStringW(ASSOCF_NONE, ASSOCSTR_EXECUTABLE, &HSTRING::from(scheme), w!("open"), Some(PWSTR(path.as_mut_ptr())), &mut length) };
    found.ok().ok()?;
    Some(PathBuf::from(String::from_utf16_lossy(&path[..(length as usize).saturating_sub(1)]))).filter(|path| path.is_file())
}

fn register(id: i32, shortcut: Shortcut) -> bool {
    let with = |on: bool, key: HOT_KEY_MODIFIERS| if on { key } else { HOT_KEY_MODIFIERS(0) };
    let modifiers = MOD_NOREPEAT
        | with(shortcut.ctrl, MOD_CONTROL)
        | with(shortcut.alt, MOD_ALT)
        | with(shortcut.shift, MOD_SHIFT)
        | with(shortcut.win, MOD_WIN);
    unsafe { RegisterHotKey(None, id, modifiers, u32::from(shortcut.key)) }.is_ok()
}

/// Whether no app, this one included, follows the shortcut now.
pub fn is_free(shortcut: Shortcut) -> bool {
    /// Not one of those `follow_shortcuts` gives.
    const TRIAL: i32 = 0xB000;
    let free = register(TRIAL, shortcut);
    if free {
        let _ = unsafe { UnregisterHotKey(None, TRIAL) };
    }
    free
}

/// Tells the thread of `follow_shortcuts` to ask for the wanted ones again.
pub fn shortcuts_changed(thread: u32) {
    let _ = unsafe { PostThreadMessageW(thread, WM_APP, WPARAM(0), LPARAM(0)) };
}

/// Calls `pressed` with its place in `wanted` at every press of a shortcut, in any app, and `taken` for those another
/// app already has. Gives `ready` the thread for `shortcuts_changed`, and keeps the calling thread.
pub fn follow_shortcuts(ready: impl FnOnce(u32), wanted: impl Fn() -> Vec<Option<Shortcut>>, pressed: impl Fn(usize), taken: impl Fn(usize)) {
    let mut message = MSG::default();
    // Without a queue, which the first look makes, a message to the thread would be lost.
    let _ = unsafe { PeekMessageW(&mut message, None, WM_APP, WM_APP, PM_NOREMOVE) };
    ready(unsafe { GetCurrentThreadId() });
    let mut now: Vec<Option<Shortcut>> = Vec::new();
    loop {
        let new = wanted();
        if new != now {
            for id in 0..now.len() {
                let _ = unsafe { UnregisterHotKey(None, id as i32) };
            }
            for (id, shortcut) in new.iter().enumerate() {
                if shortcut.is_some_and(|shortcut| !register(id as i32, shortcut)) {
                    taken(id);
                }
            }
            now = new;
        }
        loop {
            if unsafe { GetMessageW(&mut message, None, 0, 0) }.0 <= 0 {
                return;
            }
            if message.message == WM_APP {
                break;
            }
            let Some(shortcut) = now.get(message.wParam.0).copied().flatten().filter(|_| message.message == WM_HOTKEY) else { continue };
            // AltGr is the right Alt key; see `shortcuts::press`.
            match shortcuts::press(shortcut, is_down(VK_RMENU)) {
                Press::Shortcut => pressed(message.wParam.0),
                Press::TypeSpace => type_space(),
                Press::Ignore => {}
            }
        }
    }
}

fn is_down(key: VIRTUAL_KEY) -> bool {
    unsafe { GetAsyncKeyState(i32::from(key.0)) < 0 }
}

fn type_keys(keys: &[KEYBDINPUT]) {
    let keys: Vec<INPUT> = keys.iter().map(|key| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: *key } }).collect();
    unsafe { SendInput(&keys, size_of::<INPUT>() as i32) };
}

fn type_space() {
    let key = |flags| KEYBDINPUT { wScan: u16::from(b' '), dwFlags: KEYEVENTF_UNICODE | flags, ..Default::default() };
    type_keys(&[key(KEYBD_EVENT_FLAGS(0)), key(KEYEVENTF_KEYUP)]);
}

/// Types Ctrl+V into the window that has the keyboard.
pub fn type_paste() {
    let key = |key, flags| KEYBDINPUT { wVk: key, dwFlags: flags, ..Default::default() };
    // Still held from a shortcut, these would make it another one.
    let held = [VK_LMENU, VK_RMENU, VK_LSHIFT, VK_RSHIFT, VK_LWIN, VK_RWIN].into_iter().filter(|held| is_down(*held));
    let mut keys: Vec<_> = held.map(|held| key(held, KEYEVENTF_KEYUP)).collect();
    let down = KEYBD_EVENT_FLAGS(0);
    keys.extend([key(VK_CONTROL, down), key(VK_V, down), key(VK_V, KEYEVENTF_KEYUP), key(VK_CONTROL, KEYEVENTF_KEYUP)]);
    type_keys(&keys);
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

/// Opens a page of the Windows settings, such as "sound".
pub fn open_settings(page: &str) {
    open_address(&format!("ms-settings:{page}"));
}

/// Opens an address in the app Windows has for it, such as the browser. Only for addresses of our own making, and those
/// that were checked (`is_meeting` in `calendar.rs`).
pub fn open_address(address: &str) {
    unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(address), None, None, SW_SHOWNORMAL) };
}

/// The clipboard, open for this thread. Only one app has it at a time, and each only for a moment.
struct Clipboard;

impl Drop for Clipboard {
    fn drop(&mut self) {
        let _ = unsafe { CloseClipboard() };
    }
}

impl Clipboard {
    fn open() -> windows::core::Result<Self> {
        let mut tries = 0;
        loop {
            match unsafe { OpenClipboard(None) } {
                Ok(()) => return Ok(Self),
                Err(error) if tries == 20 => return Err(error),
                Err(_) => tries += 1,
            }
            thread::sleep(Duration::from_millis(15));
        }
    }

    fn has(&self, format: u32) -> bool {
        unsafe { IsClipboardFormatAvailable(format) }.is_ok()
    }

    fn take(&self, format: u32) -> Option<Vec<u8>> {
        if !self.has(format) {
            return None;
        }
        unsafe {
            let memory = HGLOBAL(GetClipboardData(format).ok()?.0);
            let place = GlobalLock(memory).cast::<u8>();
            if place.is_null() {
                return None;
            }
            let bytes = std::slice::from_raw_parts(place, GlobalSize(memory)).to_vec();
            let _ = GlobalUnlock(memory);
            Some(bytes)
        }
    }
}

fn named_format(name: PCWSTR) -> u32 {
    unsafe { RegisterClipboardFormatW(name) }
}

fn number_of(format: Format) -> u32 {
    match format {
        Format::Text => CF_UNICODETEXT.0.into(),
        Format::Files => CF_HDROP.0.into(),
        Format::Bitmap => CF_DIB.0.into(),
        Format::Html => named_format(w!("HTML Format")),
        Format::Rtf => named_format(w!("Rich Text Format")),
        Format::Png => named_format(w!("PNG")),
        Format::Address => named_format(w!("UniformResourceLocatorW")),
    }
}

/// Marks what the island itself put there.
fn own_format() -> u32 {
    named_format(w!("Knoll"))
}

/// Memory as the clipboard and a drag take it. Whoever is given it frees it.
fn memory_of(bytes: &[u8]) -> windows::core::Result<HGLOBAL> {
    unsafe {
        let memory = GlobalAlloc(GMEM_MOVEABLE, bytes.len())?;
        let place = GlobalLock(memory).cast::<u8>();
        if place.is_null() {
            let error = windows::core::Error::from_thread();
            let _ = GlobalFree(Some(memory));
            return Err(error);
        }
        place.copy_from_nonoverlapping(bytes.as_ptr(), bytes.len());
        let _ = GlobalUnlock(memory);
        Ok(memory)
    }
}

/// Marks what must not be kept, such as a password.
const NOT_TO_BE_KEPT: PCWSTR = w!("ExcludeClipboardContentFromMonitorProcessing");
/// Zero: the app asks that it goes into no history.
const IN_HISTORY: PCWSTR = w!("CanIncludeInClipboardHistory");
/// Zero: nor to the user's other computers.
const TO_CLOUD: PCWSTR = w!("CanUploadToCloudClipboard");

/// Puts something on the clipboard, in place of what lies there.
pub fn put_on_clipboard(shapes: &[(Format, Vec<u8>)]) -> Result<(), String> {
    put_marked(shapes, false)
}

/// `secret`: the history of Windows does not keep it.
fn put_marked(shapes: &[(Format, Vec<u8>)], secret: bool) -> Result<(), String> {
    let marks: &[PCWSTR] = if secret { &[NOT_TO_BE_KEPT, IN_HISTORY, TO_CLOUD] } else { &[] };
    let put = || {
        let _clipboard = Clipboard::open()?;
        unsafe { EmptyClipboard() }?;
        let marks = marks.iter().map(|name| (named_format(*name), &[0; 4][..]));
        // First, so that nobody sees the text without them.
        let all = marks.chain(shapes.iter().map(|(format, bytes)| (number_of(*format), &**bytes))).chain([(own_format(), &[1][..])]);
        for (format, bytes) in all {
            let memory = memory_of(bytes)?;
            // The memory belongs to the clipboard from here on, unless this fails.
            if let Err(error) = unsafe { SetClipboardData(format, Some(HANDLE(memory.0))) } {
                let _ = unsafe { GlobalFree(Some(memory)) };
                return Err(error);
            }
        }
        Ok(())
    };
    put().map_err(|error: windows::core::Error| error.to_string())
}

/// Puts a text on the clipboard. The web side cannot: its window does not have the focus.
pub fn copy(text: &str) -> Result<(), String> {
    put_on_clipboard(&[(Format::Text, formats::write_text(text))])
}

/// As `copy`, for a password or a key.
pub fn copy_secret(text: &str) -> Result<(), String> {
    put_marked(&[(Format::Text, formats::write_text(text))], true)
}

/// The text on the clipboard. `unasked`: the user has not asked for it now, so what the island put there and what must not
/// be kept is left alone.
pub fn clipboard_text(unasked: bool) -> Option<String> {
    let clipboard = Clipboard::open().ok()?;
    if unasked && (clipboard.has(own_format()) || is_secret(&clipboard)) {
        return None;
    }
    clipboard.take(number_of(Format::Text)).map(|bytes| formats::read_text(&bytes)).filter(|text| !text.trim().is_empty())
}

/// Whether what lies there must not be kept.
fn is_secret(clipboard: &Clipboard) -> bool {
    [NOT_TO_BE_KEPT, w!("Clipboard Viewer Ignore")].into_iter().any(|name| clipboard.has(named_format(name)))
        || clipboard.take(named_format(IN_HISTORY)).is_some_and(|allowed| allowed.iter().all(|byte| *byte == 0))
}

/// Calls `copied` whenever something was put on the clipboard. Keeps the calling thread; returns only if Windows does
/// not tell of it.
pub fn follow_clipboard(copied: impl Fn()) {
    let made = unsafe {
        CreateWindowExW(WINDOW_EX_STYLE(0), w!("STATIC"), None, WINDOW_STYLE(0), 0, 0, 0, 0, Some(HWND_MESSAGE), None, None, None)
            .and_then(|window| AddClipboardFormatListener(window))
    };
    if let Err(error) = made {
        eprintln!("Windows does not tell of the clipboard: {error}");
        return;
    }
    let mut message = MSG::default();
    while unsafe { GetMessageW(&mut message, None, 0, 0) }.0 > 0 {
        if message.message == WM_CLIPBOARDUPDATE {
            copied();
        } else {
            unsafe { DispatchMessageW(&message) };
        }
    }
}

/// What lies on the clipboard, in the first of these forms it has. `None` for what the island itself put there, for
/// what must not be kept, such as a password, and for anything else.
pub fn read_clipboard() -> Option<Clip> {
    let clipboard = Clipboard::open().ok()?;
    if clipboard.has(own_format()) || is_secret(&clipboard) {
        return None;
    }
    let take = |format| clipboard.take(number_of(format));
    let files = take(Format::Files).map(|bytes| formats::read_files(&bytes)).unwrap_or_default();
    if !files.is_empty() {
        return Some(Clip::Files(files));
    }
    let text = take(Format::Text).map(|bytes| formats::read_text(&bytes)).unwrap_or_default();
    if !text.trim().is_empty() {
        // Both end with a zero, which is put back when they are pasted.
        let rich = |format| take(format).and_then(|bytes| String::from_utf8(bytes).ok()).map(|text| text.trim_end_matches('\0').to_string());
        return Some(Clip::Text { text, html: rich(Format::Html), rtf: rich(Format::Rtf) });
    }
    take(Format::Png).or_else(|| formats::bmp_of(&take(Format::Bitmap)?)).map(Clip::Picture)
}

/// The app that put something on the clipboard last, or else the one in front.
pub fn clipboard_app() -> Option<App> {
    let owner = unsafe { GetClipboardOwner() }.ok().map(|owner| owner.0 as isize);
    owner.and_then(app_of).or_else(|| app_of(focused_window()))
}

fn process_of(window: isize) -> Option<u32> {
    let mut process = 0;
    unsafe { GetWindowThreadProcessId(HWND(window as *mut c_void), Some(&mut process)) };
    (process != 0).then_some(process)
}

/// Gives the windows of a WebView2's own program the identity of the app, `id`. What plays there is then told to Windows as
/// the app's, whose name comes from its shortcut in the Start menu; by itself WebView2 is an "Unknown app". Only what begins
/// to play afterwards has it, so this comes right after the page is opened, on the thread of its window.
pub fn name_player(page: &tauri::webview::PlatformWebview, id: &str) -> Result<(), String> {
    unsafe extern "system" fn take(hwnd: HWND, all: LPARAM) -> BOOL {
        // SAFETY: `name_player` passes this pointer and outlives the enumeration.
        unsafe { &mut *(all.0 as *mut Vec<isize>) }.push(hwnd.0 as isize);
        BOOL(1)
    }
    let text = |error: windows::core::Error| error.to_string();
    let mut program = 0;
    unsafe { page.controller().CoreWebView2().and_then(|view| view.BrowserProcessId(&mut program)) }.map_err(text)?;
    let mut all: Vec<isize> = Vec::new();
    unsafe { EnumWindows(Some(take), LPARAM(&mut all as *mut Vec<isize> as isize)) }.map_err(text)?;
    all.retain(|window| process_of(*window) == Some(program));
    if all.is_empty() {
        return Err("WebView2 has no window".into());
    }
    for window in all {
        unsafe {
            let store: IPropertyStore = SHGetPropertyStoreForWindow(HWND(window as *mut c_void)).map_err(text)?;
            store.SetValue(&PKEY_AppUserModel_ID, &PROPVARIANT::from(id)).and_then(|()| store.Commit()).map_err(text)?;
        }
    }
    Ok(())
}

/// Calls `gone` when WebView2's main process has ended by itself. Every page of the app that shares it is lost then, and no
/// page can be loaded into their windows any more. On the thread of the page's window.
pub fn follow_engine(page: &tauri::webview::PlatformWebview, gone: impl Fn() + 'static) -> Result<(), String> {
    let text = |error: windows::core::Error| error.to_string();
    let failed = ProcessFailedEventHandler::create(Box::new(move |_, what| {
        let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
        if let Some(what) = what {
            unsafe { what.ProcessFailedKind(&mut kind) }?;
            if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED {
                gone();
            }
        }
        Ok(())
    }));
    // Listened to until the app ends.
    let mut token = 0;
    unsafe { page.controller().CoreWebView2().and_then(|view| view.add_ProcessFailed(&failed, &mut token)) }.map_err(text)
}

/// Ends the process that draws a page, and calls `done` when it is ended or was not there. Other pages of WebView2 have
/// processes of their own, so that music goes on. On the thread of its window.
pub fn end_page(page: &tauri::webview::PlatformWebview, done: impl FnOnce() + 'static) -> Result<(), String> {
    let text = |error: windows::core::Error| error.to_string();
    unsafe {
        let view = page.controller().CoreWebView2().map_err(text)?;
        let own = told(|address| view.Source(address)).map_err(text)?;
        let all: ICoreWebView2Environment13 = page.environment().cast().map_err(text)?;
        let mut done = Some(done);
        let found = GetProcessExtendedInfosCompletedHandler::create(Box::new(move |_, all| {
            let ended = all.map_or(Ok(()), |all| end_drawing(&all, &own));
            if let Some(done) = done.take() {
                done();
            }
            ended
        }));
        all.GetProcessExtendedInfos(&found).map_err(text)
    }
}

/// A text that WebView2 hands over; it is freed here.
fn told(ask: impl FnOnce(*mut PWSTR) -> windows::core::Result<()>) -> windows::core::Result<String> {
    let mut text = PWSTR::null();
    ask(&mut text)?;
    Ok(webview2_com::take_pwstr(text))
}

/// Ends the processes that draw the page at `address`.
unsafe fn end_drawing(all: &ICoreWebView2ProcessExtendedInfoCollection, address: &str) -> windows::core::Result<()> {
    unsafe {
        let mut count = 0;
        all.Count(&mut count)?;
        for at in 0..count {
            let one = all.GetValueAtIndex(at)?;
            let process = one.ProcessInfo()?;
            let (mut kind, mut id) = (COREWEBVIEW2_PROCESS_KIND::default(), 0);
            process.Kind(&mut kind)?;
            process.ProcessId(&mut id)?;
            if kind != COREWEBVIEW2_PROCESS_KIND_RENDERER {
                continue;
            }
            let frames = one.AssociatedFrameInfos()?.GetIterator()?;
            let mut more = BOOL(0);
            frames.HasCurrent(&mut more)?;
            while more.as_bool() {
                let frame = frames.GetCurrent()?;
                if told(|source| frame.Source(source))? == address {
                    let process = OpenProcess(PROCESS_TERMINATE, false, id as u32)?;
                    let ended = TerminateProcess(process, 1);
                    let _ = CloseHandle(process);
                    ended?;
                    break;
                }
                frames.MoveNext(&mut more)?;
            }
        }
        Ok(())
    }
}

/// Where Windows keeps what it starts when the user signs in, and what the user turned off there.
const STARTS: PCWSTR = w!(r"Software\Microsoft\Windows\CurrentVersion\Run");
const APPROVED: PCWSTR = w!(r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run");

/// Whether Windows starts what is kept under `name` when the user signs in.
pub fn starts_with_windows(name: &str) -> bool {
    let name = HSTRING::from(name);
    let there = unsafe { RegGetValueW(HKEY_CURRENT_USER, STARTS, &name, RRF_RT_REG_SZ, None, None, None) }.is_ok();
    // The first byte is even while it is allowed; without a value it is, too.
    let mut approved = [0u8; 12];
    let mut size = approved.len() as u32;
    let into = Some(approved.as_mut_ptr() as *mut c_void);
    let read = unsafe { RegGetValueW(HKEY_CURRENT_USER, APPROVED, &name, RRF_RT_REG_BINARY, None, into, Some(&mut size)) };
    there && (read.is_err() || approved[0].is_multiple_of(2))
}

/// Has Windows run `command` when the user signs in, or nothing. It does not undo what the user turned off in Windows.
pub fn start_with_windows(name: &str, command: Option<&str>) -> Result<(), String> {
    let name = HSTRING::from(name);
    let done = match command {
        Some(command) => {
            let text: Vec<u16> = command.encode_utf16().chain([0]).collect();
            let bytes = size_of_val(text.as_slice()) as u32;
            unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, STARTS, &name, REG_SZ.0, Some(text.as_ptr() as *const c_void), bytes) }
        }
        None => unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, STARTS, &name) },
    };
    if done == ERROR_FILE_NOT_FOUND { Ok(()) } else { done.ok().map_err(|error| error.to_string()) }
}

/// Undoes what the user turned off in Windows.
pub fn allow_start(name: &str) -> Result<(), String> {
    let done = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, APPROVED, &HSTRING::from(name)) };
    if done == ERROR_FILE_NOT_FOUND { Ok(()) } else { done.ok().map_err(|error| error.to_string()) }
}

/// Has what Windows starts as `old` out of its way, and keeps for `new` what the user turned off there.
pub fn rename_start(old: &str, new: &str) -> Result<(), String> {
    let (from, to) = (HSTRING::from(old), HSTRING::from(new));
    let mut approved = [0u8; 12];
    let read = |name: &HSTRING, into: &mut [u8; 12]| {
        let mut size = into.len() as u32;
        let place = Some(into.as_mut_ptr() as *mut c_void);
        unsafe { RegGetValueW(HKEY_CURRENT_USER, APPROVED, name, RRF_RT_REG_BINARY, None, place, Some(&mut size)) }.is_ok()
    };
    if read(&from, &mut approved) && !read(&to, &mut [0; 12]) {
        let bytes = Some(approved.as_ptr() as *const c_void);
        unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, APPROVED, &to, REG_BINARY.0, bytes, approved.len() as u32) }.ok().map_err(|error| error.to_string())?;
    }
    allow_start(old)?;
    start_with_windows(old, None)
}

fn path_of_window(window: isize) -> Option<String> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process_of(window)?).ok()?;
        let path = path_of(handle);
        let _ = CloseHandle(handle);
        path
    }
}

/// The file of the program a window belongs to, in small letters.
fn program_of(window: isize) -> Option<String> {
    Some(path_of_window(window)?.rsplit('\\').next()?.to_lowercase())
}

/// The app a window belongs to.
pub fn app_of(window: isize) -> Option<App> {
    let path = path_of_window(window)?;
    let file = path.rsplit('\\').next().unwrap_or_default();
    let stem = file.rsplit_once('.').map_or(file, |(stem, _)| stem);
    Some(App { exe: file.to_lowercase(), name: description(&path).unwrap_or_else(|| stem.into()) })
}

unsafe fn path_of(process: HANDLE) -> Option<String> {
    let (mut path, mut length) = ([0u16; 1024], 1024);
    unsafe { QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, PWSTR(path.as_mut_ptr()), &mut length) }.ok()?;
    Some(String::from_utf16_lossy(&path[..length as usize]))
}

/// What a program calls itself in the details of its file, like "Google Chrome".
pub fn description(path: &str) -> Option<String> {
    let path = HSTRING::from(path);
    let mut block = vec![0u8; unsafe { GetFileVersionInfoSizeW(&path, None) } as usize];
    if block.is_empty() {
        return None;
    }
    unsafe { GetFileVersionInfoW(&path, None, block.len() as u32, block.as_mut_ptr().cast()) }.ok()?;
    let find = |name: &str| {
        let (mut place, mut length) = (std::ptr::null_mut(), 0);
        let found = unsafe { VerQueryValueW(block.as_ptr().cast(), &HSTRING::from(name), &mut place, &mut length) };
        (found.as_bool() && !place.is_null() && length > 0).then_some((place.cast::<u16>(), length as usize))
    };
    // The length of the languages is in bytes, that of a text in letters.
    let (languages, _) = find(r"\VarFileInfo\Translation").filter(|(_, bytes)| *bytes >= 4)?;
    let (language, page) = unsafe { (*languages, *languages.add(1)) };
    let (name, length) = find(&format!(r"\StringFileInfo\{language:04x}{page:04x}\FileDescription"))?;
    let name = String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(name, length) });
    let name = name.trim_end_matches('\0').trim();
    (!name.is_empty()).then(|| name.to_string())
}

/// The title of a window; `None` for the desktop and the taskbar.
pub fn title_of(window: isize) -> Option<String> {
    let hwnd = HWND(window as *mut c_void);
    if hwnd.is_invalid() || unsafe { is_shell(hwnd) } {
        return None;
    }
    let mut title = [0u16; 256];
    let length = unsafe { GetWindowTextW(hwnd, &mut title) } as usize;
    Some(String::from_utf16_lossy(&title[..length]))
}

/// Whether what the island types reaches a window. Windows drops it, without a word, for one that runs as administrator
/// while the island does not.
pub fn can_type_into(window: isize) -> bool {
    let above = process_of(window).and_then(|process| unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process).ok()?;
        let above = is_administrator(handle);
        let _ = CloseHandle(handle);
        above
    });
    // One that does not even let itself be asked is above.
    above == Some(false) || unsafe { is_administrator(GetCurrentProcess()) } == Some(true)
}

unsafe fn is_administrator(process: HANDLE) -> Option<bool> {
    unsafe {
        let mut token = HANDLE::default();
        OpenProcessToken(process, TOKEN_QUERY, &mut token).ok()?;
        let (mut elevation, mut length) = (TOKEN_ELEVATION::default(), 0);
        let size = size_of::<TOKEN_ELEVATION>() as u32;
        let asked = GetTokenInformation(token, TokenElevation, Some((&raw mut elevation).cast()), size, &mut length);
        let _ = CloseHandle(token);
        asked.ok().map(|()| elevation.TokenIsElevated != 0)
    }
}

/// Where something is dragged from: the mouse button that is down carries it, and letting go drops it.
#[implement(IDropSource)]
struct Dragging;

impl IDropSource_Impl for Dragging_Impl {
    fn QueryContinueDrag(&self, escape: BOOL, keys: MODIFIERKEYS_FLAGS) -> HRESULT {
        if escape.as_bool() {
            DRAGDROP_S_CANCEL
        } else if keys.0 & MK_LBUTTON.0 == 0 {
            DRAGDROP_S_DROP
        } else {
            S_OK
        }
    }

    fn GiveFeedback(&self, _: DROPEFFECT) -> HRESULT {
        DRAGDROP_S_USEDEFAULTCURSORS
    }
}

/// Lets the pointer carry something into another app, until the button is let go. Only on the thread of the window the
/// button was pressed in. Whether an app took it.
pub fn drag(shapes: &[(Format, Vec<u8>)]) -> Result<bool, String> {
    let drag = || unsafe {
        // Not an error when it was done before on this thread.
        let _ = OleInitialize(None);
        let data: IDataObject = SHCreateDataObject(None, None, None)?;
        for (format, bytes) in shapes {
            let shape = shape_of(number_of(*format));
            let medium = STGMEDIUM { tymed: TYMED_HGLOBAL.0 as u32, u: STGMEDIUM_0 { hGlobal: memory_of(bytes)? }, ..Default::default() };
            data.SetData(&shape, &medium, true)?;
        }
        let source: IDropSource = Dragging.into();
        let mut done = DROPEFFECT_NONE;
        let end = DoDragDrop(&data, &source, DROPEFFECT_COPY, &mut done);
        end.ok()?;
        Ok(end == DRAGDROP_S_DROP && done != DROPEFFECT_NONE)
    };
    drag().map_err(|error: windows::core::Error| error.to_string())
}

/// Something another app drags over the catcher, in the pixels of its window.
pub enum Dragged {
    /// Whether it is something that can be taken, such as a file, a picture, a link or a text.
    Came(bool, (i32, i32)),
    Moved((i32, i32)),
    Dropped(Option<Load>, (i32, i32)),
    Left,
}

/// Tells of what is dragged over the window; the answer is whether it may be dropped there.
#[implement(IDropTarget)]
struct Catcher {
    hwnd: HWND,
    tell: Box<dyn Fn(Dragged) -> bool>,
}

impl Catcher {
    fn at(&self, at: &POINTL) -> (i32, i32) {
        let mut window = RECT::default();
        let _ = unsafe { GetWindowRect(self.hwnd, &mut window) };
        (at.x - window.left, at.y - window.top)
    }

    fn answer(&self, dragged: Dragged, effect: *mut DROPEFFECT) {
        let takes = (self.tell)(dragged);
        // SAFETY: Windows passes what the source allows here, and reads the answer from it.
        unsafe { *effect = if takes { DROPEFFECT((*effect).0 & DROPEFFECT_COPY.0) } else { DROPEFFECT_NONE } };
    }
}

/// One shape of something that is dragged, in memory.
fn shape_of(format: u32) -> FORMATETC {
    FORMATETC { cfFormat: format as u16, ptd: std::ptr::null_mut(), dwAspect: DVASPECT_CONTENT.0, lindex: -1, tymed: TYMED_HGLOBAL.0 as u32 }
}

/// The names of files that another app makes only once they are asked for.
fn descriptors() -> u32 {
    named_format(w!("FileGroupDescriptorW"))
}

/// Whether there is something in it that `read_dragged` reads. Asks only, because the button is not let go yet.
fn can_take(data: &IDataObject) -> bool {
    let shapes = [Format::Files, Format::Address, Format::Text, Format::Png, Format::Bitmap].map(number_of);
    shapes.into_iter().chain([descriptors()]).any(|format| unsafe { data.QueryGetData(&shape_of(format)) } == S_OK)
}

fn take_dragged(data: &IDataObject, format: u32) -> Option<Vec<u8>> {
    unsafe {
        let mut medium = data.GetData(&shape_of(format)).ok()?;
        let bytes = bytes_of(medium.u.hGlobal);
        ReleaseStgMedium(&mut medium);
        bytes
    }
}

unsafe fn bytes_of(memory: HGLOBAL) -> Option<Vec<u8>> {
    unsafe {
        let place = GlobalLock(memory).cast::<u8>();
        if place.is_null() {
            return None;
        }
        let bytes = std::slice::from_raw_parts(place, GlobalSize(memory)).to_vec();
        let _ = GlobalUnlock(memory);
        Some(bytes)
    }
}

/// Files made only now have to fit in memory, in bytes.
const LARGEST_MADE: usize = 100 * 1024 * 1024;

/// The contents of one of the files that `descriptors` names.
fn contents_of(data: &IDataObject, at: usize, size: u64) -> Option<Vec<u8>> {
    let wanted = FORMATETC { lindex: at as i32, tymed: (TYMED_HGLOBAL.0 | TYMED_ISTREAM.0) as u32, ..shape_of(named_format(w!("FileContents"))) };
    let mut medium = unsafe { data.GetData(&wanted) }.ok()?;
    let bytes = if medium.tymed == TYMED_ISTREAM.0 as u32 {
        // SAFETY: `tymed` says which of the fields it is.
        unsafe { medium.u.pstm.as_ref() }.and_then(|stream| {
            let _ = unsafe { stream.Seek(0, STREAM_SEEK_SET, None) };
            let (mut all, mut piece) = (Vec::new(), vec![0u8; 256 * 1024]);
            loop {
                let mut read = 0;
                unsafe { stream.Read(piece.as_mut_ptr().cast(), piece.len() as u32, Some(&mut read)) }.ok().ok()?;
                if read == 0 {
                    return Some(all);
                }
                all.extend(&piece[..read as usize]);
                if all.len() > LARGEST_MADE {
                    return None;
                }
            }
        })
    } else {
        unsafe { bytes_of(medium.u.hGlobal) }.map(|mut bytes| {
            // The memory may be larger than what is in it.
            if size > 0 {
                bytes.truncate(size as usize);
            }
            bytes
        })
    };
    unsafe { ReleaseStgMedium(&mut medium) };
    bytes.filter(|bytes| !bytes.is_empty() && bytes.len() <= LARGEST_MADE)
}

/// What was let go, in the first of these forms it has.
fn read_dragged(data: &IDataObject) -> Option<Load> {
    let files = dragged_files(data);
    if !files.is_empty() {
        return Some(Load::Files(files));
    }
    let names = take_dragged(data, descriptors()).map(|bytes| formats::read_descriptors(&bytes)).unwrap_or_default();
    // A link is also given as a file that leads to it.
    let is_link = |name: &str| name.to_ascii_lowercase().ends_with(".url");
    let made = names.iter().enumerate().filter(|(_, (name, _))| !is_link(name));
    let made: Vec<_> = made.filter_map(|(at, (name, size))| Some((name.clone(), contents_of(data, at, *size)?))).collect();
    if !made.is_empty() {
        return Some(Load::Made(made));
    }
    let take = |format| take_dragged(data, number_of(format));
    let title = take(Format::Html).and_then(|html| formats::link_title(&String::from_utf8_lossy(&html)));
    for format in [Format::Address, Format::Text] {
        let text = take(format).map(|bytes| formats::read_text(&bytes)).unwrap_or_default();
        if let Some(load) = shelf::load_of_text(text, title.clone()) {
            return Some(load);
        }
    }
    let picture = take(Format::Png).or_else(|| formats::bmp_of(&take(Format::Bitmap)?))?;
    Some(Load::Made(vec![(shelf::PICTURE.into(), png_of(&picture, None).ok()?.bytes)]))
}

fn dragged_files(data: &IDataObject) -> Vec<PathBuf> {
    let Ok(mut medium) = (unsafe { data.GetData(&shape_of(CF_HDROP.0.into())) }) else { return Vec::new() };
    let files = HDROP(unsafe { medium.u.hGlobal }.0);
    let paths = (0..unsafe { DragQueryFileW(files, u32::MAX, None) }).map(|at| {
        // With room for the zero at the end.
        let mut path = vec![0; unsafe { DragQueryFileW(files, at, None) } as usize + 1];
        let length = unsafe { DragQueryFileW(files, at, Some(&mut path)) } as usize;
        PathBuf::from(OsString::from_wide(&path[..length]))
    });
    let paths = paths.collect();
    unsafe { ReleaseStgMedium(&mut medium) };
    paths
}

impl IDropTarget_Impl for Catcher_Impl {
    fn DragEnter(&self, data: Ref<IDataObject>, _: MODIFIERKEYS_FLAGS, at: &POINTL, effect: *mut DROPEFFECT) -> windows::core::Result<()> {
        self.answer(Dragged::Came(data.as_ref().is_some_and(can_take), self.at(at)), effect);
        Ok(())
    }

    fn DragOver(&self, _: MODIFIERKEYS_FLAGS, at: &POINTL, effect: *mut DROPEFFECT) -> windows::core::Result<()> {
        self.answer(Dragged::Moved(self.at(at)), effect);
        Ok(())
    }

    fn DragLeave(&self) -> windows::core::Result<()> {
        (self.tell)(Dragged::Left);
        Ok(())
    }

    fn Drop(&self, data: Ref<IDataObject>, _: MODIFIERKEYS_FLAGS, at: &POINTL, effect: *mut DROPEFFECT) -> windows::core::Result<()> {
        self.answer(Dragged::Dropped(data.as_ref().and_then(read_dragged), self.at(at)), effect);
        Ok(())
    }
}

/// Makes the catcher, a hidden window that takes dropped files, and gives its handle to `made`. The windows of the web view
/// belong to another process, and Windows does not ask them about files dragged from the desktop.
/// Keeps the calling thread for it, until the app ends.
pub fn catch_files(tell: impl Fn(Dragged) -> bool + 'static, made: impl FnOnce(isize)) -> windows::core::Result<()> {
    let name = w!("KnollCatcher");
    let class = WNDCLASSW { lpfnWndProc: Some(on_catcher_message), lpszClassName: name, ..Default::default() };
    let style = WS_EX_LAYERED | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST;
    let hwnd = unsafe {
        OleInitialize(None)?;
        RegisterClassW(&class);
        let hwnd = CreateWindowExW(style, name, None, WS_POPUP, 0, 0, 0, 0, None, None, None, None)?;
        // Too faint to see. Wholly clear, it would not get the pointer.
        SetLayeredWindowAttributes(hwnd, COLORREF(0), 1, LWA_ALPHA)?;
        let catcher: IDropTarget = Catcher { hwnd, tell: Box::new(tell) }.into();
        RegisterDragDrop(hwnd, &catcher)?;
        hwnd
    };
    made(hwnd.0 as isize);
    let mut message = MSG::default();
    while unsafe { GetMessageW(&mut message, None, 0, 0) }.0 > 0 {
        unsafe { DispatchMessageW(&message) };
    }
    Ok(())
}

unsafe extern "system" fn on_catcher_message(hwnd: HWND, message: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    unsafe { DefWindowProcW(hwnd, message, w, l) }
}

/// Lays the catcher over this area, or takes it away. Does not wait for its thread.
pub fn lay_catcher(hwnd: isize, over: Option<Rect>) {
    let hwnd = HWND(hwnd as *mut c_void);
    match over {
        Some(area) => {
            let flags = SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_ASYNCWINDOWPOS;
            let _ = unsafe { SetWindowPos(hwnd, Some(HWND_TOPMOST), area.left, area.top, area.width(), area.height(), flags) };
        }
        None => {
            let _ = unsafe { ShowWindowAsync(hwnd, SW_HIDE) };
        }
    }
}

/// Opens the folder of a file with the file selected.
pub fn show_in_folder(path: &Path) {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let mut item = std::ptr::null_mut();
        if SHParseDisplayName(&HSTRING::from(path), None, &mut item, 0, None).is_ok() {
            let _ = SHOpenFolderAndSelectItems(item, None, 0);
            CoTaskMemFree(Some(item.cast()));
        }
    }
}

/// Makes bytes unreadable for everyone but this user of Windows.
pub fn seal(bytes: &[u8]) -> Option<Vec<u8>> {
    protected(bytes, |open, sealed| unsafe { CryptProtectData(open, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, sealed) })
}

pub fn unseal(bytes: &[u8]) -> Option<Vec<u8>> {
    protected(bytes, |sealed, open| unsafe { CryptUnprotectData(sealed, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, open) })
}

fn protected(
    bytes: &[u8],
    turn: impl FnOnce(&CRYPT_INTEGER_BLOB, &mut CRYPT_INTEGER_BLOB) -> windows::core::Result<()>,
) -> Option<Vec<u8>> {
    let given = CRYPT_INTEGER_BLOB { cbData: bytes.len().try_into().ok()?, pbData: bytes.as_ptr().cast_mut() };
    let mut made = CRYPT_INTEGER_BLOB::default();
    turn(&given, &mut made).ok()?;
    unsafe {
        let bytes = std::slice::from_raw_parts(made.pbData, made.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(made.pbData.cast())));
        Some(bytes)
    }
}

pub struct Picture {
    pub bytes: Vec<u8>,
    /// Of the picture that was given.
    pub width: u32,
    pub height: u32,
}

/// A picture as a PNG file, no wider than `widest`.
pub fn png_of(picture: &[u8], widest: Option<u32>) -> Result<Picture, String> {
    encode(picture, widest, &GUID_ContainerFormatPng, &GUID_WICPixelFormat32bppBGRA).map_err(|e| e.to_string())
}

/// A picture as a `.bmp` file, without its transparency.
pub fn bmp_of(picture: &[u8]) -> Result<Picture, String> {
    encode(picture, None, &GUID_ContainerFormatBmp, &GUID_WICPixelFormat24bppBGR).map_err(|e| e.to_string())
}

/// The bytes of the file.
unsafe fn written(factory: &IWICImagingFactory, source: &IWICBitmapSource, container: &GUID, pixels: &GUID) -> windows::core::Result<Vec<u8>> {
    let nothing = || windows::core::Error::from(E_FAIL);
    unsafe {
        let source = WICConvertBitmapSource(pixels, source)?;
        let made = SHCreateMemStream(None).ok_or_else(nothing)?;
        let encoder = factory.CreateEncoder(container, std::ptr::null())?;
        encoder.Initialize(&made, WICBitmapEncoderNoCache)?;
        let mut page = None;
        encoder.CreateNewFrame(&mut page, std::ptr::null_mut())?;
        let page = page.ok_or_else(nothing)?;
        page.Initialize(None)?;
        page.WriteSource(&source, std::ptr::null())?;
        page.Commit()?;
        encoder.Commit()?;
        let mut size = 0;
        made.Seek(0, STREAM_SEEK_END, Some(&mut size))?;
        made.Seek(0, STREAM_SEEK_SET, None)?;
        let mut bytes = vec![0; size as usize];
        let mut read = 0;
        made.Read(bytes.as_mut_ptr().cast(), size as u32, Some(&mut read)).ok()?;
        bytes.truncate(read as usize);
        Ok(bytes)
    }
}

fn encode(picture: &[u8], widest: Option<u32>, container: &GUID, pixels: &GUID) -> windows::core::Result<Picture> {
    let nothing = || windows::core::Error::from(E_FAIL);
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let factory: IWICImagingFactory = CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_ALL)?;
        let given = SHCreateMemStream(Some(picture)).ok_or_else(nothing)?;
        let frame = factory.CreateDecoderFromStream(&given, std::ptr::null(), WICDecodeMetadataCacheOnDemand)?.GetFrame(0)?;
        let (mut width, mut height) = (0, 0);
        frame.GetSize(&mut width, &mut height)?;
        let mut source: IWICBitmapSource = frame.cast()?;
        if let Some(widest) = widest.filter(|widest| *widest < width) {
            let scaler = factory.CreateBitmapScaler()?;
            scaler.Initialize(&source, widest, (height * widest / width).max(1), WICBitmapInterpolationModeFant)?;
            source = scaler.cast()?;
        }
        // A camera that was held upright stores the picture lying, with a note of how to turn it.
        let turn = frame.GetMetadataQueryReader().and_then(|notes| {
            let mut value = PROPVARIANT::default();
            notes.GetMetadataByName(w!("/app1/ifd/{ushort=274}"), &mut value)?;
            u16::try_from(&value)
        });
        let turn = match turn {
            Ok(3) => Some(WICBitmapTransformRotate180),
            Ok(6) => Some(WICBitmapTransformRotate90),
            Ok(8) => Some(WICBitmapTransformRotate270),
            _ => None,
        };
        if let Some(turn) = turn {
            let turner = factory.CreateBitmapFlipRotator()?;
            // Kept in memory: read sideways from the file, it would be decoded again and again.
            turner.Initialize(&factory.CreateBitmapFromSource(&source, WICBitmapCacheOnLoad)?, turn)?;
            source = turner.cast()?;
            if turn != WICBitmapTransformRotate180 {
                (width, height) = (height, width);
            }
        }
        Ok(Picture { bytes: written(&factory, &source, container, pixels)?, width, height })
    }
}

const READING_WAIT: Duration = Duration::from_secs(20);

/// The text in a picture, read on this computer with the languages the user has in Windows.
pub fn text_in(picture: &[u8]) -> Result<String, String> {
    let text = |e: windows::core::Error| e.to_string();
    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let stream = InMemoryRandomAccessStream::new().map_err(text)?;
    let writer = DataWriter::CreateDataWriter(&stream).map_err(text)?;
    writer.WriteBytes(picture).map_err(text)?;
    wait(READING_WAIT, |done| {
        writer.StoreAsync()?.cast::<windows_future::IAsyncOperation<u32>>()?.when(move |result| {
            let _ = done.send(result);
        })
    })?;
    stream.Seek(0).map_err(text)?;
    let decoder = wait(READING_WAIT, |done| {
        BitmapDecoder::CreateAsync(&stream)?.when(move |result| {
            let _ = done.send(result);
        })
    })?;
    let bitmap = wait(READING_WAIT, |done| {
        decoder.GetSoftwareBitmapAsync()?.when(move |result| {
            let _ = done.send(result);
        })
    })?;
    // Fails when Windows has no reader for any of the user's languages.
    let reader = OcrEngine::TryCreateFromUserProfileLanguages().map_err(text)?;
    let found = wait(READING_WAIT, |done| {
        reader.RecognizeAsync(&bitmap)?.when(move |result| {
            let _ = done.send(result);
        })
    })?;
    let lines = found.Lines().map_err(text)?.into_iter().filter_map(|line| Some(line.Text().ok()?.to_string()));
    Ok(lines.collect::<Vec<_>>().join("\n"))
}

/// How many pages a PDF file has.
pub fn pages_of(path: &Path) -> Option<u32> {
    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let document = wait(MEDIA_WAIT, |done| {
        // The file may not go to another thread, so it is opened in the answer.
        StorageFile::GetFileFromPathAsync(&HSTRING::from(path))?.when(move |file| {
            let failed = done.clone();
            let opening = file.and_then(|file| PdfDocument::LoadFromFileAsync(&file)).and_then(|opening| {
                opening.when(move |result| {
                    let _ = done.send(result);
                })
            });
            if let Err(error) = opening {
                let _ = failed.send(Err(error));
            }
        })
    });
    document.ok()?.PageCount().ok()
}

/// A request to an `https://` address.
#[derive(Clone, Copy, Default)]
pub struct Request<'a> {
    pub method: &'a str,
    pub address: &'a str,
    /// Each as "Name: value".
    pub headers: &'a [String],
    pub body: &'a [u8],
    /// A redirect is the answer, and is not followed: the headers, with a token in them, would go to the other address, too.
    pub stay: bool,
}

pub struct Answer {
    pub status: u32,
    /// How many seconds the service asks to be left alone.
    pub retry_after: Option<u64>,
    /// The address the service says to go on with.
    pub location: Option<String>,
    /// The mark of this version of the answer.
    pub etag: Option<String>,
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
    const TIMEOUT: Duration = Duration::from_secs(10);
    request_within(TIMEOUT, request)
}

/// The same for a file, which may take long on a slow connection: `time` is for each step.
pub fn request_within(time: Duration, request: Request) -> Result<Answer, String> {
    let rest = request.address.strip_prefix("https://").ok_or("not an https address")?;
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    send(&HSTRING::from(host), &HSTRING::from(format!("/{path}")), request, time.as_millis() as i32).map_err(|e| e.to_string())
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

fn send(host: &HSTRING, path: &HSTRING, asked: Request, ms: i32) -> windows::core::Result<Answer> {
    const CONNECT_MS: i32 = 10_000;
    let headers: Vec<u16> = asked.headers.join("\r\n").encode_utf16().collect();
    unsafe {
        // Without a name for the client: the services need to know nothing of it.
        let session = Http::new(WinHttpOpen(None, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, None, None, 0))?;
        WinHttpSetTimeouts(session.0, CONNECT_MS, CONNECT_MS, ms, ms)?;
        let connection = Http::new(WinHttpConnect(session.0, host, INTERNET_DEFAULT_HTTPS_PORT, 0))?;
        let method = HSTRING::from(asked.method);
        let request = Http::new(WinHttpOpenRequest(connection.0, &method, path, None, None, std::ptr::null(), WINHTTP_FLAG_SECURE))?;
        if asked.stay {
            WinHttpSetOption(Some(request.0), WINHTTP_OPTION_REDIRECT_POLICY, Some(&WINHTTP_OPTION_REDIRECT_POLICY_NEVER.to_ne_bytes()))?;
        }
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
        let text = |what: u32| {
            let mut text = [0u16; 2048];
            let mut size = size_of_val(&text) as u32;
            let found = WinHttpQueryHeaders(request.0, what, None, Some(text.as_mut_ptr().cast()), &mut size, std::ptr::null_mut());
            found.is_ok().then(|| String::from_utf16_lossy(&text[..size as usize / 2]))
        };
        let (location, etag) = (text(WINHTTP_QUERY_LOCATION), text(WINHTTP_QUERY_ETAG));
        let (mut body, mut part) = (Vec::new(), [0u8; 8192]);
        loop {
            let mut read = 0;
            WinHttpReadData(request.0, part.as_mut_ptr().cast(), part.len() as u32, &mut read)?;
            if read == 0 {
                return Ok(Answer { status, retry_after, location, etag, body });
            }
            body.extend_from_slice(&part[..read as usize]);
        }
    }
}

/// The clock on the wall here, in minutes since the start of 1970.
pub fn local_minutes() -> i64 {
    let now = unsafe { GetLocalTime() };
    let days = calendar::days_to(now.wYear.into(), now.wMonth.into(), now.wDay.into());
    days * 24 * 60 + i64::from(now.wHour) * 60 + i64::from(now.wMinute)
}

/// The time zone by the name other services know it by, such as "Europe/Istanbul".
pub fn time_zone() -> Option<String> {
    Calendar::new().ok()?.GetTimeZone().ok().map(|name| name.to_string())
}

/// Copies a file with everything Windows keeps beside it, such as the mark that it came from the internet. `told` hears how
/// many bytes are there, and stops it with `false`.
pub fn copy_file(from: &Path, to: &Path, told: &mut dyn FnMut(u64) -> bool) -> std::io::Result<()> {
    unsafe extern "system" fn on_part(
        _: i64,
        there: i64,
        _: i64,
        _: i64,
        _: u32,
        _: LPPROGRESS_ROUTINE_CALLBACK_REASON,
        _: HANDLE,
        _: HANDLE,
        told: *const c_void,
    ) -> COPYPROGRESSROUTINE_PROGRESS {
        // SAFETY: what is passed below, which outlives the call.
        let told = unsafe { &mut *told.cast_mut().cast::<&mut dyn FnMut(u64) -> bool>() };
        if told(there as u64) { PROGRESS_CONTINUE } else { PROGRESS_CANCEL }
    }
    let mut told = told;
    let data = (&raw mut told).cast_const().cast::<c_void>();
    let copied = unsafe { CopyFileExW(&HSTRING::from(from), &HSTRING::from(to), Some(on_part), Some(data), None, COPYFILE_FLAGS(0)) };
    copied.map_err(|error| std::io::Error::other(error.to_string()))
}

/// Opens a file in its own app.
pub fn open_file(path: &Path) {
    unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(path), None, None, SW_SHOWNORMAL) };
}

/// Windows counts files with this ending, such as "exe", as able to do harm.
pub fn is_dangerous(ending: &str) -> bool {
    unsafe { AssocIsDangerous(&HSTRING::from(format!(".{ending}"))) }.as_bool()
}

/// Lets the user pick files; none when they change their mind.
pub fn pick_files() -> Vec<PathBuf> {
    pick(FOS_ALLOWMULTISELECT | FOS_FILEMUSTEXIST, None)
}

/// Lets the user pick one file or one folder, beginning in `start`.
pub fn pick_one(folder: bool, start: Option<PathBuf>) -> Option<PathBuf> {
    pick(if folder { FOS_PICKFOLDERS } else { FOS_FILEMUSTEXIST }, start).pop()
}

fn pick(options: FILEOPENDIALOGOPTIONS, start: Option<PathBuf>) -> Vec<PathBuf> {
    // The dialog needs a thread of its own kind.
    let picking = thread::spawn(move || -> windows::core::Result<Vec<PathBuf>> {
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
            let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_ALL)?;
            dialog.SetOptions(dialog.GetOptions()? | FOS_FORCEFILESYSTEM | options)?;
            // Without the folder, or when it is gone, it begins where the user was last.
            if let Some(start) = start.and_then(|start| SHCreateItemFromParsingName::<_, _, IShellItem>(&HSTRING::from(&*start), None).ok()) {
                let _ = dialog.SetFolder(&start);
            }
            dialog.Show(None)?;
            let found = dialog.GetResults()?;
            let mut paths = Vec::new();
            for at in 0..found.GetCount()? {
                let name = found.GetItemAt(at)?.GetDisplayName(SIGDN_FILESYSPATH)?;
                paths.push(PathBuf::from(name.to_string().unwrap_or_default()));
                CoTaskMemFree(Some(name.0.cast()));
            }
            Ok(paths)
        }
    });
    picking.join().ok().and_then(Result::ok).unwrap_or_default()
}

/// Stops Windows where it would delete for good, as it does with what is larger than the Recycle Bin.
#[implement(IFileOperationProgressSink)]
struct OnlyRecycle;

#[rustfmt::skip]
impl IFileOperationProgressSink_Impl for OnlyRecycle_Impl {
    fn PreDeleteItem(&self, flags: u32, _: Ref<IShellItem>) -> windows::core::Result<()> {
        if flags & TSF_DELETE_RECYCLE_IF_POSSIBLE.0 as u32 == 0 { Err(E_ABORT.into()) } else { Ok(()) }
    }

    fn StartOperations(&self) -> windows::core::Result<()> { Ok(()) }
    fn FinishOperations(&self, _: HRESULT) -> windows::core::Result<()> { Ok(()) }
    fn PreRenameItem(&self, _: u32, _: Ref<IShellItem>, _: &PCWSTR) -> windows::core::Result<()> { Ok(()) }
    fn PostRenameItem(&self, _: u32, _: Ref<IShellItem>, _: &PCWSTR, _: HRESULT, _: Ref<IShellItem>) -> windows::core::Result<()> { Ok(()) }
    fn PreMoveItem(&self, _: u32, _: Ref<IShellItem>, _: Ref<IShellItem>, _: &PCWSTR) -> windows::core::Result<()> { Ok(()) }
    fn PostMoveItem(&self, _: u32, _: Ref<IShellItem>, _: Ref<IShellItem>, _: &PCWSTR, _: HRESULT, _: Ref<IShellItem>) -> windows::core::Result<()> { Ok(()) }
    fn PreCopyItem(&self, _: u32, _: Ref<IShellItem>, _: Ref<IShellItem>, _: &PCWSTR) -> windows::core::Result<()> { Ok(()) }
    fn PostCopyItem(&self, _: u32, _: Ref<IShellItem>, _: Ref<IShellItem>, _: &PCWSTR, _: HRESULT, _: Ref<IShellItem>) -> windows::core::Result<()> { Ok(()) }
    fn PostDeleteItem(&self, _: u32, _: Ref<IShellItem>, _: HRESULT, _: Ref<IShellItem>) -> windows::core::Result<()> { Ok(()) }
    fn PreNewItem(&self, _: u32, _: Ref<IShellItem>, _: &PCWSTR) -> windows::core::Result<()> { Ok(()) }
    fn PostNewItem(&self, _: u32, _: Ref<IShellItem>, _: &PCWSTR, _: &PCWSTR, _: u32, _: HRESULT, _: Ref<IShellItem>) -> windows::core::Result<()> { Ok(()) }
    fn UpdateProgress(&self, _: u32, _: u32) -> windows::core::Result<()> { Ok(()) }
    fn ResetTimer(&self) -> windows::core::Result<()> { Ok(()) }
    fn PauseTimer(&self) -> windows::core::Result<()> { Ok(()) }
    fn ResumeTimer(&self) -> windows::core::Result<()> { Ok(()) }
}

/// Brings files and folders to the Recycle Bin, and never deletes one for good. Asks nothing.
pub fn recycle(files: &[PathBuf]) -> windows::core::Result<()> {
    let files = files.to_vec();
    // It needs a thread of its own kind, as the dialogs do.
    let moving = thread::spawn(move || unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        let operation: IFileOperation = CoCreateInstance(&FileOperation, None, CLSCTX_ALL)?;
        operation.SetOperationFlags(FOF_ALLOWUNDO | FOF_NO_UI | FOFX_RECYCLEONDELETE | FOFX_EARLYFAILURE)?;
        let only: IFileOperationProgressSink = OnlyRecycle.into();
        for file in &files {
            let item: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(&**file), None)?;
            operation.DeleteItem(&item, &only)?;
        }
        operation.PerformOperations()?;
        if operation.GetAnyOperationsAborted()?.as_bool() { Err(E_ABORT.into()) } else { Ok(()) }
    });
    moving.join().unwrap_or_else(|_| Err(E_ABORT.into()))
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

/// The names of the secrets like `filter`, which ends in `*`.
pub fn secrets(filter: &str) -> Vec<String> {
    let (mut count, mut found) = (0, std::ptr::null_mut());
    unsafe {
        // Without any, Windows says that it found nothing.
        if CredEnumerateW(&HSTRING::from(filter), None, &mut count, &mut found).is_err() {
            return Vec::new();
        }
        let all = std::slice::from_raw_parts(found, count as usize);
        let names = all.iter().filter(|one| (***one).Type == CRED_TYPE_GENERIC).filter_map(|one| (**one).TargetName.to_string().ok()).collect();
        CredFree(found.cast());
        names
    }
}

fn known_folder(id: &GUID) -> Option<PathBuf> {
    unsafe {
        let path = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let text = path.to_string().ok();
        CoTaskMemFree(Some(path.0.cast()));
        text.map(PathBuf::from)
    }
}

/// Where Windows keeps the data of apps: what goes with the user to other computers, and what stays on this one.
pub fn data_folders() -> Option<[PathBuf; 2]> {
    Some([known_folder(&FOLDERID_RoamingAppData)?, known_folder(&FOLDERID_LocalAppData)?])
}

/// Where browsers put what they download; the user may have moved it.
pub fn downloads() -> Option<PathBuf> {
    known_folder(&FOLDERID_Downloads)
}

/// Takes a name that only one program of the user can have, and keeps it until this one ends. `false`: another has it.
pub fn is_first(name: &str) -> bool {
    match unsafe { CreateMutexW(None, false, &HSTRING::from(name)) } {
        Ok(_) => (unsafe { GetLastError() }) != ERROR_ALREADY_EXISTS,
        Err(_) => false,
    }
}

/// Whether a program has such a name.
pub fn is_held(name: &str) -> bool {
    match unsafe { OpenMutexW(SYNCHRONIZATION_SYNCHRONIZE, false, &HSTRING::from(name)) } {
        Ok(mutex) => {
            let _ = unsafe { CloseHandle(mutex) };
            true
        }
        // One that may not be opened is there, too.
        Err(error) => error.code() != ERROR_FILE_NOT_FOUND.to_hresult(),
    }
}

/// Before the island can ask anything itself. `false` when the user gives up.
pub fn ask_to_try_again(title: &str, text: &str) -> bool {
    let look = MB_RETRYCANCEL | MB_ICONINFORMATION | MB_SETFOREGROUND | MB_TOPMOST;
    unsafe { MessageBoxW(None, &HSTRING::from(text), &HSTRING::from(title), look) == IDRETRY }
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
            // Known once the cover is read.
            square: false,
            own: false,
            ad: false,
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

/// Changes the volume of the sounds `is` picks, as the volume mixer of Windows does. Gives the
/// new volume; `None` when none of them is there.
pub fn turn_volume(change: Volume, is: impl Fn(&Sound) -> bool) -> Option<u8> {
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
        let new = change.after((now * 100.0).round() as i32);
        if change != Volume::By(0) {
            for volume in &of_player {
                let _ = volume.SetMasterVolume(new as f32 / 100.0, std::ptr::null());
            }
        }
        Some(new as u8)
    }
}

fn sound_of(process: u32) -> Option<Sound> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process).ok()?;
        let path = path_of(handle);
        let (mut app, mut app_length) = ([0u16; 256], 256);
        let packaged = GetApplicationUserModelId(handle, &mut app_length, Some(PWSTR(app.as_mut_ptr()))).is_ok();
        let _ = CloseHandle(handle);
        Some(Sound {
            program: path?.rsplit('\\').next().unwrap_or_default().to_string(),
            app: packaged.then(|| String::from_utf16_lossy(&app[..(app_length as usize).saturating_sub(1)])),
        })
    }
}

// --- The devices of sound, and what the apps play on them ----------------------------------

const DEVICE_WORDS: GUID = GUID::from_u128(0xa45c254e_df1c_4efd_8020_67d146a850e0);
/// What the device is called: "Headphones".
const SOUND_DESCRIPTION: PROPERTYKEY = PROPERTYKEY { fmtid: DEVICE_WORDS, pid: 2 };
/// What it hangs on: "BTHENUM", "USB".
const SOUND_BUS: PROPERTYKEY = PROPERTYKEY { fmtid: DEVICE_WORDS, pid: 24 };
/// What its maker calls it: "Buds".
const SOUND_MAKER: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0x026e516e_b814_414b_83cd_856d6fef4822), pid: 2 };
const SOUND_FORM: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0x1da5d803_d492_4edd_8c23_e0c0ffee7f0e), pid: 0 };
const SOUND_CONTAINER: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0x8c7ed206_3f8a_4827_b3ab_ae9e1faefc6c), pid: 2 };

const POLICY_CONFIG: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

/// Not documented by Windows, whose own settings change the default device with it. Only what is called has its real shape;
/// the others stand for their places.
#[windows::core::interface("f8679f50-850a-41cf-9c72-430f290290c8")]
unsafe trait IPolicyConfig: windows::core::IUnknown {
    fn mix_format(&self) -> HRESULT;
    fn device_format(&self) -> HRESULT;
    fn reset_device_format(&self) -> HRESULT;
    fn set_device_format(&self) -> HRESULT;
    fn processing_period(&self) -> HRESULT;
    fn set_processing_period(&self) -> HRESULT;
    fn share_mode(&self) -> HRESULT;
    fn set_share_mode(&self) -> HRESULT;
    fn property(&self) -> HRESULT;
    fn set_property(&self) -> HRESULT;
    fn set_default(&self, device: PCWSTR, role: ERole) -> HRESULT;
}

const QUIET_HOURS: GUID = GUID::from_u128(0xf53321fa_34f8_4b7f_b9a3_361877cb94cf);

/// Not documented either: the do-not-disturb of Windows 10 and 11, as its own settings turn it on. Its documented way,
/// `FocusSessionManager`, is only for apps that Microsoft has let in.
#[windows::core::interface("6bff4732-81ec-4ffb-ae67-b6c1bc29631f")]
unsafe trait IQuietHours: windows::core::IUnknown {
    fn profile(&self, name: *mut PWSTR) -> HRESULT;
    fn set_profile(&self, name: PCWSTR) -> HRESULT;
}

fn quiet_hours() -> windows::core::Result<IQuietHours> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        CoCreateInstance(&QUIET_HOURS, None, CLSCTX_ALL)
    }
}

/// Which notifications Windows lets through now, by its own name for it; `None` when this Windows does not tell.
pub fn quiet_profile() -> Option<String> {
    let mut name = PWSTR::null();
    unsafe {
        quiet_hours().ok()?.profile(&mut name).ok().ok()?;
        if name.is_null() {
            return None;
        }
        let text = name.to_string().ok();
        CoTaskMemFree(Some(name.0.cast()));
        text
    }
}

/// Whether Windows took it.
pub fn set_quiet_profile(name: &str) -> bool {
    let name = HSTRING::from(name);
    quiet_hours().is_ok_and(|quiet| unsafe { quiet.set_profile(PCWSTR(name.as_ptr())) }.is_ok())
}

/// Not documented either: the device a single app plays on. Since Windows 10 21H2.
#[windows::core::interface("ab3d4648-e242-459f-b02f-541c70306324")]
unsafe trait IAudioPolicyConfig: windows::core::IUnknown {
    // Those of every factory of the Windows Runtime.
    fn iids(&self) -> HRESULT;
    fn class_name(&self) -> HRESULT;
    fn trust(&self) -> HRESULT;
    fn other_1(&self) -> HRESULT;
    fn other_2(&self) -> HRESULT;
    fn other_3(&self) -> HRESULT;
    fn other_4(&self) -> HRESULT;
    fn other_5(&self) -> HRESULT;
    fn other_6(&self) -> HRESULT;
    fn other_7(&self) -> HRESULT;
    fn other_8(&self) -> HRESULT;
    fn other_9(&self) -> HRESULT;
    fn other_10(&self) -> HRESULT;
    fn other_11(&self) -> HRESULT;
    fn other_12(&self) -> HRESULT;
    fn other_13(&self) -> HRESULT;
    fn other_14(&self) -> HRESULT;
    fn other_15(&self) -> HRESULT;
    fn other_16(&self) -> HRESULT;
    fn other_17(&self) -> HRESULT;
    fn other_18(&self) -> HRESULT;
    fn other_19(&self) -> HRESULT;
    /// Without an id, the app follows the default device again.
    fn set_app_device(&self, process: u32, flow: EDataFlow, role: ERole, device: *mut c_void) -> HRESULT;
    fn app_device(&self, process: u32, flow: EDataFlow, role: ERole, device: *mut *mut c_void) -> HRESULT;
}

/// How an id stands in that interface.
const APP_DEVICE_START: &str = r"\\?\SWD#MMDEVAPI#";
const APP_DEVICE_OUTPUT: &str = "#{e6327cad-dcec-4949-ae8a-991e976a79d2}";

#[implement(IMMNotificationClient)]
struct DevicesChanged(Box<dyn Fn() + Send + Sync>);

#[rustfmt::skip]
impl IMMNotificationClient_Impl for DevicesChanged_Impl {
    fn OnDeviceStateChanged(&self, _: &PCWSTR, _: DEVICE_STATE) -> windows::core::Result<()> { (self.0)(); Ok(()) }
    fn OnDeviceAdded(&self, _: &PCWSTR) -> windows::core::Result<()> { (self.0)(); Ok(()) }
    fn OnDeviceRemoved(&self, _: &PCWSTR) -> windows::core::Result<()> { (self.0)(); Ok(()) }
    fn OnDefaultDeviceChanged(&self, _: EDataFlow, _: ERole, _: &PCWSTR) -> windows::core::Result<()> { (self.0)(); Ok(()) }
    fn OnPropertyValueChanged(&self, _: &PCWSTR, _: &PROPERTYKEY) -> windows::core::Result<()> { Ok(()) }
}

/// The devices of sound, as Windows knows them. Belongs to the thread that made it.
pub struct Audio {
    devices: IMMDeviceEnumerator,
    told: Option<IMMNotificationClient>,
}

impl Drop for Audio {
    fn drop(&mut self) {
        if let Some(told) = &self.told {
            let _ = unsafe { self.devices.UnregisterEndpointNotificationCallback(told) };
        }
    }
}

impl Audio {
    /// Calls `changed` on a thread of Windows's own when a device comes, goes, or becomes the default one.
    pub fn new(changed: impl Fn() + Send + Sync + 'static) -> Option<Self> {
        unsafe {
            // Not an error when it was done before on this thread.
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
            let told: IMMNotificationClient = DevicesChanged(Box::new(changed)).into();
            let told = devices
                .RegisterEndpointNotificationCallback(&told)
                .inspect_err(|error| eprintln!("Windows does not tell of the sound devices: {error}"))
                .is_ok()
                .then_some(told);
            Some(Self { devices, told })
        }
    }

    fn device(&self, id: &str) -> Option<IMMDevice> {
        unsafe { self.devices.GetDevice(&HSTRING::from(id)) }.ok()
    }

    fn all(&self, flow: EDataFlow) -> Vec<IMMDevice> {
        let Ok(list) = (unsafe { self.devices.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE) }) else { return Vec::new() };
        let count = unsafe { list.GetCount() }.unwrap_or(0);
        (0..count).filter_map(|at| unsafe { list.Item(at) }.ok()).collect()
    }

    /// Where sound goes to and comes from, and can now.
    pub fn endpoints(&self) -> Vec<Endpoint> {
        let default = [eRender, eCapture].map(|flow| unsafe { self.devices.GetDefaultAudioEndpoint(flow, eMultimedia) }.ok().and_then(|device| id_of(&device)));
        let read = |device: &IMMDevice| unsafe {
            let id = id_of(device)?;
            let words = device.OpenPropertyStore(STGM_READ).ok()?;
            let text = |key| words.GetValue(key).map(|value| value.to_string()).unwrap_or_default();
            let volume: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None).ok()?;
            let container = words.GetValue(&SOUND_CONTAINER).and_then(|value| PropVariantToGUID(&value)).unwrap_or_default();
            Some(Endpoint {
                input: device.cast::<IMMEndpoint>().ok()?.GetDataFlow().ok()? == eCapture,
                current: default.iter().flatten().any(|one| *one == id),
                id,
                description: text(&SOUND_DESCRIPTION),
                maker: text(&SOUND_MAKER),
                bus: text(&SOUND_BUS),
                form: words.GetValue(&SOUND_FORM).ok().and_then(|value| u32::try_from(&value).ok()).unwrap_or(u32::MAX),
                container: guid_bytes(&container).iter().map(|byte| format!("{byte:02x}")).collect(),
                volume: (volume.GetMasterVolumeLevelScalar().ok()? * 100.0).round() as u8,
                muted: volume.GetMute().ok()?.as_bool(),
            })
        };
        [eRender, eCapture].into_iter().flat_map(|flow| self.all(flow)).filter_map(|device| read(&device)).collect()
    }

    /// What the apps play, or with `input` what they listen to.
    pub fn sessions(&self, input: bool) -> Vec<SoundSession> {
        let mut found = Vec::new();
        self.each_session(input, |device, session| unsafe {
            let (Ok(volume), Ok(process)) = (session.cast::<ISimpleAudioVolume>(), session.GetProcessId()) else { return };
            found.push(SoundSession {
                process,
                device: device.into(),
                system: session.IsSystemSoundsSession() == S_OK,
                active: session.GetState().is_ok_and(|state| state == AudioSessionStateActive),
                volume: volume.GetMasterVolume().unwrap_or(1.0),
                muted: volume.GetMute().is_ok_and(|muted| muted.as_bool()),
            });
        });
        found
    }

    fn each_session(&self, input: bool, mut each: impl FnMut(&str, &IAudioSessionControl2)) {
        for device in self.all(if input { eCapture } else { eRender }) {
            let Some(id) = id_of(&device) else { continue };
            let list = unsafe { device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None).and_then(|manager| manager.GetSessionEnumerator()) };
            let Ok(list) = list else { continue };
            for at in 0..unsafe { list.GetCount() }.unwrap_or(0) {
                if let Ok(session) = unsafe { list.GetSession(at) }.and_then(|session| session.cast::<IAudioSessionControl2>()) {
                    each(&id, &session);
                }
            }
        }
    }

    /// Changes what these processes play, from 0 to 1, or mutes it.
    pub fn turn_sessions(&self, processes: &[u32], volume: Option<f32>, mute: Option<bool>) {
        self.each_session(false, |_, session| unsafe {
            if !session.GetProcessId().is_ok_and(|process| processes.contains(&process)) {
                return;
            }
            let Ok(sound) = session.cast::<ISimpleAudioVolume>() else { return };
            if let Some(volume) = volume {
                let _ = sound.SetMasterVolume(volume.clamp(0.0, 1.0), std::ptr::null());
            }
            if let Some(mute) = mute {
                let _ = sound.SetMute(mute, std::ptr::null());
            }
        });
    }

    /// In percent. Whether Windows did it.
    pub fn turn_device(&self, id: &str, volume: Option<u8>, mute: Option<bool>) -> bool {
        let Some(sound) = self.device(id).and_then(|device| unsafe { device.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }.ok()) else { return false };
        let turned = volume.is_none_or(|volume| unsafe { sound.SetMasterVolumeLevelScalar(f32::from(volume.min(100)) / 100.0, std::ptr::null()) }.is_ok());
        turned && mute.is_none_or(|mute| unsafe { sound.SetMute(mute, std::ptr::null()) }.is_ok())
    }

    /// From now on sound goes to this device, or comes from it.
    pub fn make_default(&self, id: &str) -> Result<(), String> {
        let id = HSTRING::from(id);
        unsafe {
            let policy: IPolicyConfig = CoCreateInstance(&POLICY_CONFIG, None, CLSCTX_ALL).map_err(|error| error.to_string())?;
            for role in [eConsole, eMultimedia, eCommunications] {
                policy.set_default(PCWSTR(id.as_ptr()), role).ok().map_err(|error| error.to_string())?;
            }
        }
        Ok(())
    }

    /// The device this process was given to play on; `None` while it follows the default one.
    pub fn device_of(&self, process: u32) -> Option<String> {
        let mut found = std::ptr::null_mut();
        let id: HSTRING = unsafe {
            app_devices().ok()?.app_device(process, eRender, eMultimedia, &mut found).ok().ok()?;
            // SAFETY: Windows gives a text of its own here, or none, which is an empty one; it is ours now.
            std::mem::transmute(found)
        };
        let id = id.to_string();
        Some(id.strip_prefix(APP_DEVICE_START)?.split('#').next()?.to_string())
    }

    pub fn give_device(&self, process: u32, device: Option<&str>) -> Result<(), String> {
        let id = HSTRING::from(device.map(|id| format!("{APP_DEVICE_START}{id}{APP_DEVICE_OUTPUT}")).unwrap_or_default());
        // SAFETY: a text is one pointer, only lent for the call.
        let lent: *mut c_void = unsafe { std::mem::transmute_copy(&id) };
        let policy = app_devices().map_err(|error| error.to_string())?;
        for role in [eConsole, eMultimedia] {
            unsafe { policy.set_app_device(process, eRender, role, lent) }.ok().map_err(|error| error.to_string())?;
        }
        Ok(())
    }

    /// Listens to a microphone to tell how loud it is.
    pub fn listen(&self, id: &str) -> Result<Listening, Unheard> {
        let device = self.device(id).ok_or(Unheard::Failed)?;
        let start = || unsafe {
            let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
            let format = client.GetMixFormat()?;
            // Half a second of room, in steps of 100 ns.
            let ready = client.Initialize(AUDCLNT_SHAREMODE_SHARED, 0, 5_000_000, 0, format, None);
            CoTaskMemFree(Some(format.cast()));
            ready?;
            let sound: IAudioCaptureClient = client.GetService()?;
            let meter: IAudioMeterInformation = device.Activate(CLSCTX_ALL, None)?;
            client.Start()?;
            Ok(Listening { client, sound, meter })
        };
        start().map_err(|error: windows::core::Error| if error.code() == E_ACCESSDENIED { Unheard::Forbidden } else { Unheard::Failed })
    }
}

fn app_devices() -> windows::core::Result<IAudioPolicyConfig> {
    unsafe { RoGetActivationFactory(&HSTRING::from("Windows.Media.Internal.AudioPolicyConfig")) }
}

fn id_of(device: &IMMDevice) -> Option<String> {
    unsafe {
        let id = device.GetId().ok()?;
        let text = id.to_string().ok();
        CoTaskMemFree(Some(id.0.cast()));
        text
    }
}

/// As they lie in the memory, which is how `bluetooth_entry` writes a container.
fn guid_bytes(id: &GUID) -> [u8; 16] {
    let mut bytes = [0; 16];
    bytes[..4].copy_from_slice(&id.data1.to_le_bytes());
    bytes[4..6].copy_from_slice(&id.data2.to_le_bytes());
    bytes[6..8].copy_from_slice(&id.data3.to_le_bytes());
    bytes[8..].copy_from_slice(&id.data4);
    bytes
}

/// A microphone that is listened to until this is dropped. What it hears is thrown away.
pub struct Listening {
    client: IAudioClient,
    sound: IAudioCaptureClient,
    meter: IAudioMeterInformation,
}

impl Listening {
    /// The loudest since the last time, from 0 to 1; `None` once the microphone is gone.
    pub fn level(&self) -> Option<f32> {
        unsafe {
            while self.sound.GetNextPacketSize().ok()? > 0 {
                let (mut data, mut frames, mut flags) = (std::ptr::null_mut(), 0, 0);
                self.sound.GetBuffer(&mut data, &mut frames, &mut flags, None, None).ok()?;
                self.sound.ReleaseBuffer(frames).ok()?;
            }
            self.meter.GetPeakValue().ok()
        }
    }
}

impl Drop for Listening {
    fn drop(&mut self) {
        let _ = unsafe { self.client.Stop() };
    }
}

/// The file of the program a process runs.
pub fn program_file(process: u32) -> Option<String> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process).ok()?;
        let path = path_of(handle);
        let _ = CloseHandle(handle);
        path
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
    let name = w!("KnollDisplay");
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

// --- The load, and what runs ---------------------------------------------------------------

/// Numbers Windows counts by itself, such as how busy the processor is, all read at the same moment.
pub struct Counters {
    query: PDH_HQUERY,
    /// `None` for one this computer does not have, such as those of a graphics card.
    counters: Vec<Option<PDH_HCOUNTER>>,
}

// SAFETY: a query is not bound to a thread, and only one thread at a time can use it.
unsafe impl Send for Counters {}

/// A number, not cut off at 100: a processor can go faster than it is said to.
const PLAIN_NUMBER: PDH_FMT = PDH_FMT(PDH_FMT_DOUBLE.0 | 0x8000);

impl Counters {
    /// By their English names. Most of them compare two moments, so they answer only after the second `collect`.
    pub fn open(paths: &[&str]) -> Option<Self> {
        let mut query = PDH_HQUERY::default();
        if unsafe { PdhOpenQueryW(None, 0, &mut query) } != 0 {
            return None;
        }
        let add = |path: &&str| {
            let mut counter = PDH_HCOUNTER::default();
            (unsafe { PdhAddEnglishCounterW(query, &HSTRING::from(*path), 0, &mut counter) } == 0).then_some(counter)
        };
        Some(Self { query, counters: paths.iter().map(add).collect() })
    }

    pub fn collect(&self) {
        unsafe { PdhCollectQueryData(self.query) };
    }

    pub fn value(&self, at: usize) -> Option<f64> {
        let mut value = PDH_FMT_COUNTERVALUE::default();
        let read = unsafe { PdhGetFormattedCounterValue(self.counters[at]?, PLAIN_NUMBER, None, &mut value) };
        // SAFETY: it was asked for as this kind of number.
        if read != 0 || value.CStatus > 1 {
            return None;
        }
        Some(unsafe { value.Anonymous.doubleValue })
    }

    /// Every number behind a path with a `*`, with its name.
    pub fn values(&self, at: usize) -> Vec<(String, f64)> {
        let Some(counter) = self.counters[at] else { return Vec::new() };
        let (mut size, mut count) = (0, 0);
        if unsafe { PdhGetFormattedCounterArrayW(counter, PLAIN_NUMBER, &mut size, &mut count, None) } != PDH_MORE_DATA {
            return Vec::new();
        }
        // The names lie behind the numbers in the same memory.
        let mut items = vec![PDH_FMT_COUNTERVALUE_ITEM_W::default(); (size as usize).div_ceil(size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>())];
        if unsafe { PdhGetFormattedCounterArrayW(counter, PLAIN_NUMBER, &mut size, &mut count, Some(items.as_mut_ptr())) } != 0 {
            return Vec::new();
        }
        let good = items[..count as usize].iter().filter(|item| item.FmtValue.CStatus <= 1);
        // SAFETY: Windows filled in this many, each with a name in `items`, as this kind of number.
        good.filter_map(|item| unsafe { Some((item.szName.to_string().ok()?, item.FmtValue.Anonymous.doubleValue)) }).collect()
    }
}

impl Drop for Counters {
    fn drop(&mut self) {
        unsafe { PdhCloseQuery(self.query) };
    }
}

/// The memory in use, and all of it, in bytes.
pub fn memory() -> Option<(u64, u64)> {
    let mut status = MEMORYSTATUSEX { dwLength: size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    unsafe { GlobalMemoryStatusEx(&mut status) }.ok()?;
    Some((status.ullTotalPhys - status.ullAvailPhys, status.ullTotalPhys))
}

/// The free room of a drive such as "C:", and all of it, in bytes.
pub fn room_on(drive: &str) -> Option<(u64, u64)> {
    let (mut total, mut free) = (0, 0);
    unsafe { GetDiskFreeSpaceExW(&HSTRING::from(format!("{drive}\\")), None, Some(&mut total), Some(&mut free)) }.ok()?;
    Some((free, total))
}

/// What the Recycle Bin of a drive holds, in bytes.
pub fn bin_size(drive: &str) -> Option<u64> {
    let mut info = SHQUERYRBINFO { cbSize: size_of::<SHQUERYRBINFO>() as u32, ..Default::default() };
    unsafe { SHQueryRecycleBinW(&HSTRING::from(format!("{drive}\\")), &mut info) }.ok()?;
    u64::try_from(info.i64Size).ok()
}

/// Empties the Recycle Bin of a drive for good. Asks nothing.
pub fn empty_bin(drive: &str) -> windows::core::Result<()> {
    let drive = HSTRING::from(format!("{drive}\\"));
    // It needs a thread of its own kind, as `recycle` does.
    let emptying = thread::spawn(move || unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        SHEmptyRecycleBinW(None, &drive, SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND)
    });
    emptying.join().unwrap_or_else(|_| Err(E_ABORT.into()))
}

/// Shows the Recycle Bin in the File Explorer.
pub fn open_bin() {
    open_address("shell:RecycleBinFolder");
}

/// A graphics card.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Card {
    /// What the counters call it: the high and the low half of its number.
    pub id: (u32, u32),
    /// Its own memory, and what it may take of the computer's, in bytes.
    pub own: u64,
    pub shared: u64,
}

pub fn cards() -> Vec<Card> {
    let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory1>() }) else { return Vec::new() };
    let all = (0..).map_while(|at| unsafe { factory.EnumAdapters1(at) }.ok()).filter_map(|card| unsafe { card.GetDesc1() }.ok());
    let real = all.filter(|card| card.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 == 0);
    real.map(|card| Card {
        id: (card.AdapterLuid.HighPart as u32, card.AdapterLuid.LowPart),
        own: card.DedicatedVideoMemory as u64,
        shared: card.SharedSystemMemory as u64,
    })
    .collect()
}

/// A process that runs. Times are in Windows' own count, in steps of 100 ns.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Process {
    pub id: u32,
    pub parent: u32,
    /// Of its file, such as "node.exe".
    pub name: String,
    pub started: u64,
    /// How long the processors have worked for it.
    pub worked: u64,
    /// The memory only it uses, as the Task Manager counts it, in bytes.
    pub memory: u64,
    /// So many bytes were read and written by it.
    pub moved: u64,
}

/// How Windows lays out a process in the list of all of them; what the island does not need has no name here.
#[repr(C)]
struct ProcessEntry {
    next: u32,
    _threads: u32,
    memory: i64,
    _faults: [u32; 2],
    _cycles: u64,
    started: i64,
    user: i64,
    kernel: i64,
    name: UNICODE_STRING,
    _priority: i32,
    id: usize,
    parent: usize,
    _handles: [u32; 2],
    _key: usize,
    _virtual: [usize; 2],
    _page_faults: u32,
    _sizes: [usize; 9],
    _operations: [i64; 3],
    read: i64,
    written: i64,
    _other: i64,
}

/// `None` for a text that is not there.
unsafe fn counted(text: &UNICODE_STRING) -> Option<String> {
    let length = usize::from(text.Length) / 2;
    // SAFETY: the caller has it from Windows, and what it points to is still there.
    (!text.Buffer.is_null() && length > 0).then(|| String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(text.Buffer.0, length) }))
}

/// All processes, of every user, without opening one.
pub fn processes() -> Vec<Process> {
    let mut size = 1 << 20;
    // As `u64`, so that the entries lie where they may.
    let list = loop {
        let mut list = vec![0u64; size / 8];
        let mut needed = 0;
        let read = unsafe { NtQuerySystemInformation(SystemProcessInformation, list.as_mut_ptr().cast(), size as u32, &mut needed) };
        if read == STATUS_INFO_LENGTH_MISMATCH && size < 1 << 28 {
            size = size.max(needed as usize) * 2;
        } else if read.is_err() {
            return Vec::new();
        } else {
            break list;
        }
    };
    let mut found = Vec::new();
    let mut at = 0;
    loop {
        // SAFETY: Windows filled the list, and each entry says where the next one is.
        let entry = unsafe { &*list.as_ptr().byte_add(at).cast::<ProcessEntry>() };
        // 0 is what the processors do when there is nothing to do.
        if entry.id != 0 {
            found.push(Process {
                id: entry.id as u32,
                parent: entry.parent as u32,
                name: unsafe { counted(&entry.name) }.unwrap_or_default(),
                started: entry.started as u64,
                worked: (entry.user + entry.kernel) as u64,
                memory: entry.memory as u64,
                moved: (entry.read + entry.written) as u64,
            });
        }
        if entry.next == 0 {
            return found;
        }
        at += entry.next as usize;
    }
}

/// The files of these processes, those of other users too.
pub fn program_paths(ids: &[u32]) -> Vec<Option<String>> {
    /// `SystemProcessIdInformation`
    const PATH_BY_ID: SYSTEM_INFORMATION_CLASS = SYSTEM_INFORMATION_CLASS(88);
    #[repr(C)]
    struct Asked {
        id: usize,
        path: UNICODE_STRING,
    }
    // Windows gives "\Device\HarddiskVolume3\..." for "C:\...".
    let mut devices = Vec::new();
    for letter in 'A'..='Z' {
        let mut name = [0u16; 256];
        if !ids.is_empty() && unsafe { QueryDosDeviceW(&HSTRING::from(format!("{letter}:")), Some(&mut name)) } != 0 {
            let end = name.iter().position(|unit| *unit == 0).unwrap_or(name.len());
            devices.push((format!("{}\\", String::from_utf16_lossy(&name[..end])), letter));
        }
    }
    let path_of = |id: &u32| {
        let mut path = [0u16; 2048];
        let text = UNICODE_STRING { Length: 0, MaximumLength: size_of_val(&path) as u16, Buffer: PWSTR(path.as_mut_ptr()) };
        let mut asked = Asked { id: *id as usize, path: text };
        let size = size_of::<Asked>() as u32;
        unsafe { NtQuerySystemInformation(PATH_BY_ID, (&raw mut asked).cast(), size, std::ptr::null_mut()) }.ok().ok()?;
        let path = unsafe { counted(&asked.path) }?;
        devices.iter().find_map(|(device, letter)| Some(format!("{letter}:\\{}", path.strip_prefix(device.as_str())?)))
    };
    ids.iter().map(path_of).collect()
}

/// What a process was started with.
pub fn command_line(process: u32) -> Option<String> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process).ok()?;
        // The longest there is, with the text's own head. As `u64`, so that the head lies where it may.
        let mut line = vec![0u64; (size_of::<UNICODE_STRING>() + 0x10000) / 8];
        let read = NtQueryInformationProcess(handle, ProcessCommandLineInformation, line.as_mut_ptr().cast(), (line.len() * 8) as u32, &mut 0);
        let _ = CloseHandle(handle);
        read.ok().ok()?;
        counted(&*line.as_ptr().cast::<UNICODE_STRING>())
    }
}

/// Whether the island may end a process: not one of Windows, of another user or of an administrator.
pub fn can_end(process: u32) -> bool {
    let Ok(handle) = (unsafe { OpenProcess(PROCESS_TERMINATE, false, process) }) else { return false };
    let _ = unsafe { CloseHandle(handle) };
    true
}

/// Ends a process at once, if it is still the one that started then: Windows uses their numbers again.
pub fn end_process(process: u32, started_at: u64) -> bool {
    unsafe {
        // Holding on to it keeps its number from being given away meanwhile.
        let Ok(handle) = OpenProcess(PROCESS_TERMINATE, false, process) else { return false };
        let done = started(process) == Some(started_at) && TerminateProcess(handle, 1).is_ok();
        let _ = CloseHandle(handle);
        done
    }
}

/// A window of an app, as in the taskbar.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AppWindow {
    pub id: isize,
    pub process: u32,
    /// It has not taken anything for five seconds.
    pub hung: bool,
}

/// The windows of all apps, the minimised ones too.
pub fn app_windows() -> Vec<AppWindow> {
    unsafe extern "system" fn take(hwnd: HWND, all: LPARAM) -> BOOL {
        // SAFETY: `app_windows` passes this pointer and outlives the enumeration.
        let all = unsafe { &mut *(all.0 as *mut Vec<AppWindow>) };
        if let Some(process) = unsafe { owner_of(hwnd) } {
            all.push(AppWindow { id: hwnd.0 as isize, process, hung: unsafe { IsHungAppWindow(hwnd) }.as_bool() });
        }
        BOOL(1)
    }
    let mut all = Vec::new();
    let _ = unsafe { EnumWindows(Some(take), LPARAM(&raw mut all as isize)) };
    all
}

/// The process behind a window the taskbar would show; `None` for the others.
unsafe fn owner_of(hwnd: HWND) -> Option<u32> {
    unsafe {
        let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        let has_owner = GetWindow(hwnd, GW_OWNER).is_ok_and(|owner| !owner.is_invalid());
        let is_tool = ex & (WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0) != 0;
        if !IsWindowVisible(hwnd).as_bool() || has_owner || is_tool || cloaked(hwnd) || is_shell(hwnd) {
            return None;
        }
        let process = process_of(hwnd.0 as isize)?;
        let mut class = [0u16; 64];
        let length = GetClassNameW(hwnd, &mut class) as usize;
        match String::from_utf16_lossy(&class[..length]).as_str() {
            // What Windows shows in the place of a window that hangs; that one is here too.
            "Ghost" => return None,
            "ApplicationFrameWindow" => {}
            _ => return Some(process),
        }
        // Windows frames the windows of Store apps itself; the app is inside.
        let mut inside = (process, None);
        let _ = EnumChildWindows(Some(hwnd), Some(look_inside), LPARAM(&raw mut inside as isize));
        inside.1
    }
}

unsafe extern "system" fn look_inside(hwnd: HWND, search: LPARAM) -> BOOL {
    // SAFETY: `owner_of` passes this pointer and outlives the enumeration.
    let (frame, found) = unsafe { &mut *(search.0 as *mut (u32, Option<u32>)) };
    *found = process_of(hwnd.0 as isize).filter(|process| process != frame);
    BOOL(i32::from(found.is_none()))
}

/// Asks a window to close, as its own button does. The app may ask the user something first.
pub fn close_window(window: isize) {
    let _ = unsafe { PostMessageW(Some(HWND(window as *mut c_void)), WM_CLOSE, WPARAM(0), LPARAM(0)) };
}

/// The processes that wait for others at a port, with it.
pub fn listeners() -> Vec<(u32, u16)> {
    fn table<Row: Copy>(family: u32) -> Vec<Row> {
        let mut size = 0;
        unsafe { GetExtendedTcpTable(None, &mut size, false, family, TCP_TABLE_OWNER_PID_LISTENER, 0) };
        // More may have come meanwhile. As `u32`, so that the rows lie where they may.
        let mut table = vec![0u32; size as usize / 4 + 1024];
        size = table.len() as u32 * 4;
        if unsafe { GetExtendedTcpTable(Some(table.as_mut_ptr().cast()), &mut size, false, family, TCP_TABLE_OWNER_PID_LISTENER, 0) } != 0 {
            return Vec::new();
        }
        // SAFETY: Windows wrote so many rows behind their number, and they consist of numbers of 4 bytes and of single ones.
        unsafe { std::slice::from_raw_parts(table.as_ptr().add(1).cast::<Row>(), table[0] as usize) }.to_vec()
    }
    let port = |number: u32| u16::from_be(number as u16);
    let old = table::<MIB_TCPROW_OWNER_PID>(AF_INET.0.into()).into_iter().map(|row| (row.dwOwningPid, port(row.dwLocalPort)));
    let new = table::<MIB_TCP6ROW_OWNER_PID>(AF_INET6.0.into()).into_iter().map(|row| (row.dwOwningPid, port(row.dwLocalPort)));
    let mut all = old.chain(new).collect::<Vec<_>>();
    all.sort_unstable();
    all.dedup();
    all
}

// --- For the Search tab: the disks, the apps of the Start menu, and the computer itself -----

/// The disks in the computer, such as "C:\"; not those that come and go.
pub fn disks() -> Vec<PathBuf> {
    const FIXED: u32 = 3;
    let there = unsafe { GetLogicalDrives() };
    let drives = ('A'..='Z').enumerate().filter(|(at, _)| there >> at & 1 != 0).map(|(_, letter)| format!("{letter}:\\"));
    drives.filter(|drive| unsafe { GetDriveTypeW(&HSTRING::from(drive)) } == FIXED).map(PathBuf::from).collect()
}

/// The user's own folder, such as "C:\Users\deniz".
pub fn home_folder() -> Option<PathBuf> {
    known_folder(&FOLDERID_Profile)
}

/// This thread gives way to everything else, at the processor and at the disk.
pub fn give_way() {
    let _ = unsafe { SetThreadPriority(GetCurrentThread(), THREAD_MODE_BACKGROUND_BEGIN) };
}

/// Gives `changed` the folders in which something came, went or got another name, anywhere under `folder`; `None` when there
/// was too much to tell. Returns only if Windows does not tell of them, or no longer.
pub fn follow_names(folder: &Path, changed: impl Fn(Option<Vec<PathBuf>>)) {
    // Windows keeps a list as large for what comes meanwhile. As `u32`, so that the entries lie where they may.
    let mut list = vec![0u32; 64 * 1024];
    let size = size_of_val(list.as_slice()) as u32;
    unsafe {
        let share = FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE;
        let Ok(handle) = CreateFileW(&HSTRING::from(folder), FILE_LIST_DIRECTORY.0, share, None, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, None) else {
            return;
        };
        let what = FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_DIR_NAME;
        let mut length = 0;
        while ReadDirectoryChangesW(handle, list.as_mut_ptr().cast(), size, true, what, Some(&mut length), None, None).is_ok() {
            if length == 0 {
                changed(None);
                continue;
            }
            let mut folders = Vec::new();
            let mut at = 0;
            loop {
                // Where the next one is, what happened, and how many bytes the name has; the name follows.
                let entry = &list[at / 4..];
                let name = std::slice::from_raw_parts(entry.as_ptr().add(3).cast::<u16>(), entry[2] as usize / 2);
                let mut path = folder.join(String::from_utf16_lossy(name));
                path.pop();
                if folders.last() != Some(&path) {
                    folders.push(path);
                }
                if entry[0] == 0 {
                    break;
                }
                at += entry[0] as usize;
            }
            changed(Some(folders));
        }
        let _ = CloseHandle(handle);
    }
}

/// An app of the Start menu.
#[derive(Clone, Debug, PartialEq)]
pub struct StartApp {
    /// Its identity for Windows, which also opens it.
    pub id: String,
    pub name: String,
    /// What the entry leads to; none for an app of the Store.
    pub target: Option<PathBuf>,
    pub arguments: String,
}

/// A folder of Windows with every app of the Start menu in it.
const APPS: &str = "shell:AppsFolder";

unsafe fn taken_text(text: PWSTR) -> Option<String> {
    let read = unsafe { text.to_string() }.ok();
    unsafe { CoTaskMemFree(Some(text.0.cast())) };
    read
}

/// The apps in the Start menu, with what else stands there, such as pages of help.
pub fn start_apps() -> windows::core::Result<Vec<StartApp>> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let folder: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(APPS), None)?;
        let all: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems)?;
        let mut apps = Vec::new();
        loop {
            let mut item = [None];
            let mut count = 0;
            if all.Next(&mut item, Some(&mut count)).is_err() || count == 0 {
                return Ok(apps);
            }
            let Some(item) = item[0].take().and_then(|item| item.cast::<IShellItem2>().ok()) else { continue };
            let word = |key| item.GetString(key).ok().and_then(|text| taken_text(text)).filter(|text| !text.is_empty());
            let name = |kind| item.GetDisplayName(kind).ok().and_then(|text| taken_text(text));
            if let (Some(id), Some(name)) = (name(SIGDN_PARENTRELATIVEPARSING), name(SIGDN_NORMALDISPLAY)) {
                let target = word(&PKEY_Link_TargetParsingPath).map(PathBuf::from);
                apps.push(StartApp { id, name, target, arguments: word(&PKEY_Link_Arguments).unwrap_or_default() });
            }
        }
    }
}

/// The icon of an app of the Start menu as a PNG file, `size` pixels wide.
pub fn icon_of_app(id: &str, size: i32) -> windows::core::Result<Vec<u8>> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let item: IShellItemImageFactory = SHCreateItemFromParsingName(&HSTRING::from(format!("{APPS}\\{id}")), None)?;
        let icon = item.GetImage(SIZE { cx: size, cy: size }, SIIGBF_ICONONLY)?;
        let factory: IWICImagingFactory = CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_ALL)?;
        let source = factory.CreateBitmapFromHBITMAP(icon, HPALETTE::default(), WICBitmapUsePremultipliedAlpha);
        let _ = DeleteObject(icon.into());
        written(&factory, &source?.cast()?, &GUID_ContainerFormatPng, &GUID_WICPixelFormat32bppBGRA)
    }
}

/// Opens an app of the Start menu by its identity.
pub fn open_app(id: &str) -> bool {
    let app = HSTRING::from(format!("{APPS}\\{id}"));
    // As with the others that open something: above 32 when it went well.
    unsafe { ShellExecuteW(None, w!("open"), &app, None, None, SW_SHOWNORMAL) }.0 as isize > 32
}

/// Windows asks the user first, in its own window.
pub fn open_as_administrator(program: &Path, arguments: &str) {
    unsafe { ShellExecuteW(None, w!("runas"), &HSTRING::from(program), &HSTRING::from(arguments), None, SW_SHOWNORMAL) };
}

/// The identity of the app a window belongs to, if it has one, and the path of its program.
pub fn program_of_window(window: isize) -> (Option<String>, Option<String>) {
    let app = process_of(window).and_then(sound_of).and_then(|program| program.app);
    (app, path_of_window(window))
}

/// The window that typing goes to, as an event is compared with it.
pub fn front() -> Front {
    let window = focused_window();
    let (app, path) = program_of_window(window);
    let program = path.as_deref().and_then(|path| path.rsplit('\\').next()).unwrap_or_default();
    Front { window, app, program: program.into(), title: title_of(window).unwrap_or_default() }
}

/// What Windows remembers as opened last, the latest first, with when in milliseconds since the Unix epoch. `keep` says which
/// of them count.
pub fn recent_files(most: usize, keep: impl Fn(&Path) -> bool) -> Vec<(PathBuf, u64)> {
    let Some(files) = known_folder(&FOLDERID_Recent).and_then(|folder| std::fs::read_dir(folder).ok()) else { return Vec::new() };
    let mut links = files
        .flatten()
        .filter(|file| file.path().extension().is_some_and(|ending| ending.eq_ignore_ascii_case("lnk")))
        .filter_map(|file| {
            let at = file.metadata().ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?;
            Some((at.as_millis() as u64, file.path()))
        })
        .collect::<Vec<_>>();
    links.sort_unstable_by(|a, b| b.cmp(a));
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let targets = links.into_iter().filter_map(|(at, link)| {
            let item: IShellItem2 = SHCreateItemFromParsingName(&HSTRING::from(&*link), None).ok()?;
            let target = PathBuf::from(taken_text(item.GetString(&PKEY_Link_TargetParsingPath).ok()?)?);
            keep(&target).then_some((target, at))
        });
        targets.take(most).collect()
    }
}

/// What Windows calls a folder, such as "Belgeler" for "Documents".
pub fn shown_name(folder: &Path) -> Option<String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let item: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(folder), None).ok()?;
        taken_text(item.GetDisplayName(SIGDN_NORMALDISPLAY).ok()?)
    }
}

/// The folders Windows makes for each user, under the names it shows.
pub fn own_folders() -> Vec<(String, PathBuf)> {
    let ids = [FOLDERID_Desktop, FOLDERID_Documents, FOLDERID_Downloads, FOLDERID_Pictures, FOLDERID_Music, FOLDERID_Videos];
    ids.iter().filter_map(known_folder).filter_map(|folder| Some((shown_name(&folder)?, folder))).collect()
}

/// Speaks with the computer's own screen; `None` when it has none, as most desktops.
fn own_screen(code: u32, given: Option<DISPLAY_BRIGHTNESS>) -> Option<DISPLAY_BRIGHTNESS> {
    const READ_WRITE: u32 = 0xC000_0000;
    let mut answer = DISPLAY_BRIGHTNESS::default();
    let size = size_of::<DISPLAY_BRIGHTNESS>() as u32;
    unsafe {
        let share = FILE_SHARE_READ | FILE_SHARE_WRITE;
        let screen = CreateFileW(w!(r"\\.\LCD"), READ_WRITE, share, None, OPEN_EXISTING, FILE_FLAGS_AND_ATTRIBUTES(0), None).ok()?;
        let input = given.as_ref().map(|given| std::ptr::from_ref(given).cast());
        let output = given.is_none().then_some((&raw mut answer).cast());
        let (input_size, output_size) = if given.is_some() { (size, 0) } else { (0, size) };
        let mut length = 0;
        let done = DeviceIoControl(screen, code, input, input_size, output, output_size, Some(&mut length), None);
        let _ = CloseHandle(screen);
        done.ok()?;
    }
    Some(given.unwrap_or(answer))
}

/// How bright the computer's own screen is, in percent; `None` when it cannot be turned.
pub fn brightness() -> Option<u8> {
    let now = own_screen(IOCTL_VIDEO_QUERY_DISPLAY_BRIGHTNESS, None)?;
    Some(if u32::from(now.ucDisplayPolicy) == DISPLAYPOLICY_DC { now.ucDCBrightness } else { now.ucACBrightness })
}

pub fn turn_brightness(percent: u8) -> bool {
    let percent = percent.min(100);
    // For the battery and the charger, as the slider of Windows does.
    let policy = (DISPLAYPOLICY_AC | DISPLAYPOLICY_DC) as u8;
    let wanted = DISPLAY_BRIGHTNESS { ucDisplayPolicy: policy, ucACBrightness: percent, ucDCBrightness: percent };
    own_screen(IOCTL_VIDEO_SET_DISPLAY_BRIGHTNESS, Some(wanted)).is_some()
}

pub fn lock() -> bool {
    unsafe { LockWorkStation() }.is_ok()
}

/// Windows lets only programs that ask for it end the session or sleep.
fn allow_power() -> windows::core::Result<()> {
    unsafe {
        let mut token = HANDLE::default();
        OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut token)?;
        let mut allowed = TOKEN_PRIVILEGES { PrivilegeCount: 1, Privileges: [LUID_AND_ATTRIBUTES::default()] };
        allowed.Privileges[0].Attributes = SE_PRIVILEGE_ENABLED;
        let done = LookupPrivilegeValueW(None, SE_SHUTDOWN_NAME, &mut allowed.Privileges[0].Luid)
            .and_then(|()| AdjustTokenPrivileges(token, false, Some(&allowed), 0, None, None))
            // It succeeds even when it allowed nothing.
            .and_then(|()| windows::core::Error::from_thread().code().ok());
        let _ = CloseHandle(token);
        done
    }
}

pub fn sleep() -> bool {
    allow_power().is_ok() && unsafe { SetSuspendState(false, false, false) }
}

/// As the Start menu does it: the apps are asked first, and one with something unsaved holds it up.
pub fn shut_down(restart: bool) -> bool {
    let how = if restart { EWX_REBOOT } else { EWX_SHUTDOWN | EWX_HYBRID_SHUTDOWN };
    allow_power().is_ok() && unsafe { ExitWindowsEx(how, SHTDN_REASON_MAJOR_OTHER | SHTDN_REASON_FLAG_PLANNED) }.is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "leaves two things in the real Recycle Bin"]
    fn the_recycle_bin_takes_a_file_and_a_folder() {
        let folder = std::env::temp_dir().join(format!("knoll-{}-recycle", std::process::id()));
        std::fs::create_dir_all(folder.join("island-test/inside")).unwrap();
        std::fs::write(folder.join("island-test.jsonl"), "one").unwrap();
        let files = [folder.join("island-test.jsonl"), folder.join("island-test")];
        recycle(&files).unwrap();
        assert!(files.iter().all(|file| !file.exists()));
        assert!(recycle(&files).is_err());
        std::fs::remove_dir(&folder).unwrap();
    }

    #[test]
    #[ignore = "reads the real Start menu and the files opened last"]
    fn the_start_menu_and_the_recent_files() {
        let started = std::time::Instant::now();
        let apps = start_apps().unwrap();
        println!("{} apps in {:?}", apps.len(), started.elapsed());
        for app in &apps {
            println!("{app:?}");
        }
        let started = std::time::Instant::now();
        let icon = icon_of_app(&apps[0].id, 96).unwrap();
        println!("{} bytes in {:?}", icon.len(), started.elapsed());
        assert!(icon.starts_with(b"\x89PNG"));
        println!("{:?}", recent_files(5, |path| path.exists()));
    }

    /// Only what changes nothing: the brightness becomes what it is, and nothing is locked, put to sleep or shut down.
    #[test]
    #[ignore = "speaks with the real screen"]
    fn the_brightness_and_the_right_to_shut_down() {
        let now = brightness();
        println!("{now:?} {:?}", disks());
        assert!(now.is_none_or(|now| turn_brightness(now) && brightness() == Some(now)));
        assert_eq!(allow_power(), Ok(()));
    }

    #[test]
    fn changes_under_a_folder_are_told() {
        let folder = std::env::temp_dir().join(format!("knoll-{}-names", std::process::id()));
        std::fs::create_dir_all(folder.join("in")).unwrap();
        let (tell, told) = mpsc::channel();
        let followed = folder.clone();
        thread::spawn(move || follow_names(&followed, |folders| drop(tell.send(folders))));
        // Until it listens, nothing is told.
        let heard = (0..100).find_map(|at| {
            std::fs::write(folder.join(format!("in\\{at}.txt")), "").unwrap();
            told.recv_timeout(Duration::from_millis(50)).ok()
        });
        assert_eq!(heard, Some(Some(vec![folder.join("in")])));
        std::fs::remove_dir_all(&folder).unwrap();
    }

    /// Something that plays silence until this is dropped.
    struct Player(std::process::Child, std::path::PathBuf);

    impl Drop for Player {
        fn drop(&mut self) {
            let _ = self.0.kill();
            let _ = self.0.wait();
            let _ = std::fs::remove_file(&self.1);
        }
    }

    impl Player {
        fn start(name: &str) -> Self {
            const RATE: u32 = 8000;
            let data = vec![128u8; RATE as usize];
            let mut wave = Vec::new();
            wave.extend(b"RIFF");
            wave.extend((36 + data.len() as u32).to_le_bytes());
            wave.extend(b"WAVEfmt ");
            for number in [16, 1 | 1 << 16, RATE, RATE, 1 | 8 << 16] {
                wave.extend(u32::to_le_bytes(number));
            }
            wave.extend(b"data");
            wave.extend((data.len() as u32).to_le_bytes());
            wave.extend(data);
            let file = std::env::temp_dir().join(format!("knoll-{}-{name}.wav", std::process::id()));
            std::fs::write(&file, wave).unwrap();
            let play = format!("$player = New-Object Media.SoundPlayer '{}'; while ($true) {{ $player.PlaySync() }}", file.display());
            Self(std::process::Command::new("powershell").args(["-NoProfile", "-Command", &play]).spawn().unwrap(), file)
        }
    }

    #[test]
    #[ignore = "plays silence on the real devices and listens to the real microphone"]
    fn the_sound_of_an_app_and_the_devices() {
        let pause = || std::thread::sleep(std::time::Duration::from_millis(300));
        let audio = Audio::new(|| {}).unwrap();
        let ends = audio.endpoints();
        println!("{ends:#?}");
        let player = Player::start("silence");
        let process = player.0.id();
        let session = || audio.sessions(false).into_iter().find(|session| session.process == process);
        let before = (0..40).find_map(|_| { pause(); session() }).expect("the player has no session");

        // The app, which gets back what it had.
        audio.turn_sessions(&[process], Some(0.3), Some(true));
        let turned = session().unwrap();
        audio.turn_sessions(&[process], Some(before.volume), Some(before.muted));
        assert!((turned.volume - 0.3).abs() < 0.01 && turned.muted, "{turned:?}");
        assert_eq!(session(), Some(before.clone()));

        // Its device: another one, if there is one, then again the default one.
        let had = audio.device_of(process);
        if let Some(other) = ends.iter().find(|end| !end.input && end.id != before.device) {
            let given = audio.give_device(process, Some(&other.id));
            let kept = audio.device_of(process);
            // This player looks for its device only when it starts; Windows keeps the choice for the program.
            let again = Player::start("again");
            let moved = (0..40).any(|_| {
                pause();
                audio.sessions(false).into_iter().any(|session| session.process == again.0.id() && session.device == other.id && session.active)
            });
            let back = audio.give_device(process, had.as_deref());
            assert_eq!((given, back), (Ok(()), Ok(())));
            assert_eq!(kept.as_ref(), Some(&other.id));
            assert!(moved);
        }
        assert_eq!(audio.device_of(process), had);

        // The devices get what they have already. For calls Windows can have another default one, which must stay.
        for (flow, input) in [(eRender, false), (eCapture, true)] {
            let Some(current) = ends.iter().find(|end| end.input == input && end.current) else { continue };
            assert!(audio.turn_device(&current.id, Some(current.volume), Some(current.muted)));
            let for_calls = unsafe { audio.devices.GetDefaultAudioEndpoint(flow, eCommunications) }.ok().and_then(|device| id_of(&device));
            if for_calls.as_ref() == Some(&current.id) {
                assert_eq!(audio.make_default(&current.id), Ok(()));
            }
        }
        assert_eq!(audio.endpoints(), ends);

        // The microphone, muted for a moment if nobody uses it.
        let Some(microphone) = ends.iter().find(|end| end.input && end.current) else { return };
        if !audio.sessions(true).iter().any(|session| session.active) {
            let muted = audio.turn_device(&microphone.id, None, Some(true));
            let after = audio.endpoints();
            audio.turn_device(&microphone.id, None, Some(microphone.muted));
            assert!(muted && after.iter().any(|end| end.id == microphone.id && end.muted));
            assert_eq!(audio.endpoints(), ends);
        }
        match audio.listen(&microphone.id) {
            Ok(listening) => {
                let levels = (0..12).map(|_| { pause(); listening.level() }).collect::<Vec<_>>();
                println!("{levels:?}");
                assert!(levels.iter().all(|level| level.is_some_and(|level| (0.0..=1.0).contains(&level))));
            }
            Err(why) => println!("the microphone is not heard: {why:?}"),
        }
    }
}
