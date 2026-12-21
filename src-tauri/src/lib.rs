//! Dinamic Island: a bar at the top of the screen that opens under the pointer.
//!
//! This side owns the window: where it sits, when it hides, and whether clicks
//! reach it or the app below. The web side (`src/`) draws the island, decides
//! when it opens, and reports the size it takes with `set_shape`.

mod geometry;
mod visibility;
mod win32;

use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewWindow};

use geometry::{FRAME_CSS, Rect, top_centre};
use visibility::{Presence, presence_on};

const POINTER_EVERY: Duration = Duration::from_millis(40);
/// The windows are looked at every this many pointer checks (about 0.3 s).
const WINDOWS_EVERY: u32 = 8;

/// Sent to the web side as `island://status` whenever it changes.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
struct Status {
    presence: Presence,
    /// The pointer is on the island.
    pointer: bool,
}

struct Island {
    /// The drawn island's size in CSS pixels.
    shape: Mutex<(f64, f64)>,
    status: Mutex<Status>,
}

/// The web side's current size, for telling when the pointer is on the island.
#[tauri::command]
fn set_shape(width: f64, height: f64, island: State<Island>) {
    let limit = |v: f64, max: f64| if v.is_finite() { v.clamp(0.0, max) } else { 0.0 };
    *island.shape.lock().unwrap() = (limit(width, FRAME_CSS.0), limit(height, FRAME_CSS.1));
}

/// For the web side's start: events sent before it listened are lost.
#[tauri::command]
fn status(island: State<Island>) -> Status {
    *island.status.lock().unwrap()
}

/// The main monitor and its scale.
fn screen(window: &WebviewWindow) -> Option<(Rect, f64)> {
    let m = window.primary_monitor().ok()??;
    let (p, s) = (m.position(), m.size());
    Some((Rect { left: p.x, top: p.y, right: p.x + s.width as i32, bottom: p.y + s.height as i32 }, m.scale_factor()))
}

fn place(window: &WebviewWindow, monitor: Rect, scale: f64) -> tauri::Result<()> {
    let r = top_centre(monitor, scale, FRAME_CSS);
    window.set_position(PhysicalPosition::new(r.left, r.top))?;
    window.set_size(PhysicalSize::new(r.width() as u32, r.height() as u32))
}

/// Follows the screen, the open windows and the pointer until the app ends.
fn watch(app: AppHandle, window: WebviewWindow, hwnd: isize) {
    let island = app.state::<Island>();
    let mut placed: Option<(Rect, f64)> = None;
    let mut shown = false;
    let mut now = *island.status.lock().unwrap();
    for tick in 0u32.. {
        if tick % WINDOWS_EVERY == 0 {
            if let Some(at) = screen(&window).filter(|at| placed != Some(*at)) {
                // Tried again next time if Windows is still changing the display.
                placed = place(&window, at.0, at.1).is_ok().then_some(at);
            }
            if let Some((monitor, _)) = placed {
                now.presence = presence_on(monitor, &win32::visible_windows(hwnd));
            }
            let show = placed.is_some() && now.presence != Presence::Hidden;
            if show != shown {
                // Always through Tauri: it keeps its own record of whether the window
                // shows, and applies that again whenever anything else changes.
                let done = if show { window.show() } else { window.hide() };
                if done.is_ok() {
                    shown = show;
                }
                if shown {
                    win32::keep_on_top(hwnd);
                }
            }
        }
        let shape = *island.shape.lock().unwrap();
        now.pointer = shown
            && placed.zip(win32::pointer()).is_some_and(|((monitor, scale), (x, y))| top_centre(monitor, scale, shape).contains(x, y));
        let before = std::mem::replace(&mut *island.status.lock().unwrap(), now);
        if tick == 0 || before.pointer != now.pointer {
            // Beside the island, clicks belong to the app below.
            let _ = window.set_ignore_cursor_events(!now.pointer);
        }
        if before != now {
            let _ = app.emit("island://status", now);
        }
        thread::sleep(POINTER_EVERY);
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|_, _, _| {}))
        .manage(Island {
            shape: Mutex::new((0.0, 0.0)),
            status: Mutex::new(Status { presence: Presence::Normal, pointer: false }),
        })
        .invoke_handler(tauri::generate_handler![set_shape, status])
        .setup(|app| {
            let quit = MenuItem::with_id(app, "quit", "Çıkış", true, None::<&str>)?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("Dinamic Island")
                .menu(&Menu::with_items(app, &[&quit])?)
                .on_menu_event(|app, event| {
                    if event.id() == "quit" {
                        app.exit(0);
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            let window = app.get_webview_window("island").ok_or("the island window is missing from tauri.conf.json")?;
            let hwnd = window.hwnd()?.0 as isize;
            let app = app.handle().clone();
            thread::spawn(move || watch(app, window, hwnd));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Dinamic Island could not start");
}
