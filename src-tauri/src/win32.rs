//! The few things the island asks Windows: where the pointer is, which windows
//! someone can see, and keeping the island above them.

use std::ffi::c_void;

use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GWL_EXSTYLE, GetClassNameW, GetCursorPos, GetWindowLongW, GetWindowRect, HWND_TOPMOST, IsIconic, IsWindowVisible,
    IsZoomed, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetWindowPos, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
};
use windows::core::BOOL;

use crate::geometry::Rect;
use crate::visibility::Seen;

/// Windows that are part of the desktop and the taskbar, not apps.
const SHELL_CLASSES: [&str; 4] = ["Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"];

/// The pointer in physical screen pixels.
pub fn pointer() -> Option<(i32, i32)> {
    let mut at = POINT::default();
    unsafe { GetCursorPos(&mut at) }.ok()?;
    Some((at.x, at.y))
}

/// Puts the island above other always-on-top windows again, without taking focus.
pub fn keep_on_top(hwnd: isize) {
    let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE;
    let _ = unsafe { SetWindowPos(HWND(hwnd as *mut c_void), Some(HWND_TOPMOST), 0, 0, 0, 0, flags) };
}

/// Every app window someone can see, except the island itself.
pub fn visible_windows(island: isize) -> Vec<Seen> {
    let mut found: Vec<Seen> = Vec::new();
    let mut search = (island, &mut found);
    let _ = unsafe { EnumWindows(Some(collect), LPARAM(&mut search as *mut (isize, &mut Vec<Seen>) as isize)) };
    found
}

unsafe extern "system" fn collect(hwnd: HWND, search: LPARAM) -> BOOL {
    // SAFETY: `visible_windows` passes this pointer and outlives the enumeration.
    let (island, found) = unsafe { &mut *(search.0 as *mut (isize, &mut Vec<Seen>)) };
    if hwnd.0 as isize != *island
        && let Some(seen) = unsafe { look_at(hwnd) }
    {
        found.push(seen);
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
        let mut r = RECT::default();
        GetWindowRect(hwnd, &mut r).ok()?;
        let area = Rect { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        (area.width() > 0 && area.height() > 0).then_some(Seen { area, maximised: IsZoomed(hwnd).as_bool() })
    }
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
