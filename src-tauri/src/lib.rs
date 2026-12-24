//! Dinamic Island: a bar at the top of the screen that opens under the pointer.
//!
//! This side owns the window: where it sits, when it hides, and whether clicks
//! reach it or the app below. The web side (`src/`) draws the island, decides
//! when it opens, and reports the areas it takes with `set_regions`.

mod batteries;
mod calendar;
mod files;
mod geometry;
mod google;
mod keyboard;
mod lyrics;
mod music;
mod on_top;
mod settings;
mod shortcuts;
mod sign_in;
mod signals;
mod spotify;
mod texts;
mod timers;
mod trace;
mod visibility;
mod weather;
mod web;
mod win32;
mod window;

use std::path::Path;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Sender};
use std::thread;

use serde::Serialize;
use tauri::ipc::Response;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent, Wry};

use batteries::Batteries;
use geometry::{Part, Region};
use keyboard::Ask;
use music::{Music, Song};
use settings::Settings;
use signals::News;
use spotify::Spotify;
use timers::{Action, Keeper, Timers};
use visibility::Presence;
use weather::Weather;
use window::Wake;

/// Sent to the web side as `island://status` whenever it changes; the same as in
/// src/island/useStatus.ts.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
struct Status {
    presence: Presence,
    /// The part the pointer is on.
    pointer: Option<Part>,
    /// Typing goes to the island.
    keyboard: bool,
}

struct Island {
    /// The drawn parts that take the pointer.
    regions: Mutex<Vec<Region>>,
    /// The web side has drawn the island once; the window stays hidden until then.
    drawn: AtomicBool,
    status: Mutex<Status>,
    settings: Mutex<Settings>,
    /// Wakes the window loop; an ask for the keyboard is taken up at once.
    wake: Sender<Wake>,
    /// Wakes the signals thread.
    news: Sender<News>,
    /// A window of another app has changed since the window loop last looked at them.
    windows_changed: AtomicBool,
}

/// The areas the web side draws now, for telling when the pointer is on one. The first ones also tell
/// that the island is drawn, so the window can show.
#[tauri::command]
fn set_regions(regions: Vec<Region>, island: State<Island>) {
    trace::mark("regions", "");
    *island.regions.lock().unwrap() = regions;
    if !island.drawn.swap(true, Ordering::Relaxed) {
        // At once instead of at the next pointer check. Fails only once the window loop has ended.
        let _ = island.wake.send(Wake::Tick);
    }
}

/// For the web side's start: events sent before it listened are lost.
#[tauri::command]
fn status(island: State<Island>) -> Status {
    *island.status.lock().unwrap()
}

fn ask_keyboard(app: &AppHandle, ask: Ask) {
    // Fails only once the window loop has ended, and then nobody is left to ask.
    let _ = app.state::<Island>().wake.send(Wake::Ask(ask));
}

/// For text fields, and for giving the keyboard back to the window that had it.
#[tauri::command]
fn take_keyboard(take: bool, app: AppHandle) {
    trace::mark("take-keyboard", if take { "take" } else { "release" });
    ask_keyboard(&app, if take { Ask::Take } else { Ask::Release });
}

#[tauri::command]
fn settings(island: State<Island>) -> Settings {
    island.settings.lock().unwrap().clone()
}

/// The display language of Windows, like "tr-TR", for a `language` setting of "system".
#[tauri::command]
fn windows_language() -> Option<String> {
    win32::display_language()
}

/// Whether the web side should send its timing marks; see `trace.rs`.
#[tauri::command]
fn trace_on() -> bool {
    trace::on()
}

/// A timing mark from the web side, made at `at` milliseconds since the Unix epoch.
/// The time it arrived goes with it, to show how long the way took.
#[tauri::command]
fn trace(at: f64, name: String, detail: String) {
    let arrived = trace::now_us();
    trace::mark_at((at * 1000.0) as u64, "web", &name, &format!("{detail}\tarrived={arrived}"));
}

/// The web side has begun to listen and wants to hear what is wrong already.
#[tauri::command]
fn announce(island: State<Island>, keeper: State<Keeper>, weather: State<weather::Keeper>, calendar: State<calendar::Keeper>) {
    calendar.announce();
    keeper.wake(timers::Wake::Announce);
    weather.wake(weather::Wake::Announce);
    // Fails only once the signals thread has ended, and then there is nothing to tell.
    let _ = island.news.send(News::Announce);
}

#[tauri::command]
fn batteries(keeper: State<batteries::Keeper>) -> Batteries {
    keeper.batteries()
}

/// Off the main thread: it asks Windows about every Bluetooth device.
#[tauri::command(async)]
fn act_on_batteries(action: batteries::Action, app: AppHandle) {
    app.state::<batteries::Keeper>().act(&app, action);
}

#[tauri::command]
fn calendar(keeper: State<calendar::Keeper>) -> calendar::Shown {
    keeper.shown()
}

/// Off the main thread: it writes a file and may wait for the internet.
#[tauri::command(async)]
fn act_on_calendar(action: calendar::Action, app: AppHandle) {
    app.state::<calendar::Keeper>().act(&app, action);
}

/// Adds or changes an event, and tells whether it was done. Off the main thread: it may wait for the internet.
#[tauri::command(async)]
fn save_event(draft: calendar::Draft, app: AppHandle) -> bool {
    app.state::<calendar::Keeper>().save(&app, draft)
}

#[tauri::command]
fn google(keeper: State<google::Keeper>) -> google::Google {
    keeper.google()
}

/// Off the main thread: it writes a file and may wait for the internet.
#[tauri::command(async)]
fn act_on_google(action: google::Action, app: AppHandle) {
    let done = texts::text(language(&app.state::<Island>().settings.lock().unwrap()), "google.done");
    app.state::<google::Keeper>().act(&app, action, done);
}

#[tauri::command]
fn timers(keeper: State<Keeper>) -> Timers {
    keeper.timers()
}

/// Off the main thread: it writes a file.
#[tauri::command(async)]
fn act_on_timers(action: Action, app: AppHandle) {
    app.state::<Keeper>().act(&app, action);
}

#[tauri::command]
fn weather(keeper: State<weather::Keeper>) -> Weather {
    keeper.weather()
}

/// Off the main thread: it writes a file.
#[tauri::command(async)]
fn act_on_weather(action: weather::Action, app: AppHandle) {
    app.state::<weather::Keeper>().act(&app, action);
}

/// Off the main thread: it waits for the internet.
#[tauri::command(async)]
fn search_places(text: String, island: State<Island>) -> Option<Vec<weather::Found>> {
    let language = language(&island.settings.lock().unwrap());
    weather::search(&text, language)
}

#[tauri::command]
fn open_location_settings() {
    win32::open_location_settings();
}

#[tauri::command]
fn music(keeper: State<music::Keeper>) -> Music {
    keeper.music()
}

/// Off the main thread: it writes a file.
#[tauri::command(async)]
fn act_on_music(action: music::Action, app: AppHandle) {
    app.state::<music::Keeper>().act(&app, action);
}

/// The picture of the song on show; empty without one.
#[tauri::command(async)]
fn music_cover(app: AppHandle) -> Response {
    Response::new(app.state::<music::Keeper>().cover().unwrap_or_default())
}

/// Off the main thread: it waits for the music's thread.
#[tauri::command(async)]
fn turn_volume(by: i32, app: AppHandle) -> Option<u8> {
    app.state::<music::Keeper>().turn(by)
}

/// Off the main thread: it waits for the internet.
#[tauri::command(async)]
fn lyrics(song: Song, app: AppHandle) -> Result<Option<Vec<lyrics::Line>>, String> {
    let folder = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    lyrics::find(&folder, &song)
}

#[tauri::command]
fn spotify(keeper: State<spotify::Keeper>) -> Spotify {
    keeper.spotify()
}

/// Off the main thread: it waits for the internet.
#[tauri::command(async)]
fn act_on_spotify(action: spotify::Action, app: AppHandle) {
    let done = texts::text(language(&app.state::<Island>().settings.lock().unwrap()), "music.connect.done");
    app.state::<spotify::Keeper>().act(&app, action, done);
}

/// A cover of Spotify; empty when it did not come. Off the main thread: it waits for the internet.
#[tauri::command(async)]
fn spotify_picture(address: String) -> Response {
    Response::new(spotify::picture(&address).unwrap_or_default())
}

fn language(settings: &Settings) -> &'static str {
    texts::choose(&settings.language, win32::display_language().as_deref())
}

/// Something changed in the settings' folder. The window loop reads the settings at every turn by itself;
/// the shortcut stays as it was until the app starts again.
fn settings_changed(app: &AppHandle, folder: &Path, quit: &MenuItem<Wry>) {
    let Some(new) = settings::reload(folder) else { return };
    let island = app.state::<Island>();
    let old = std::mem::replace(&mut *island.settings.lock().unwrap(), new.clone());
    if old == new {
        return;
    }
    let _ = quit.set_text(texts::text(language(&new), "tray.quit"));
    let _ = app.emit("island://settings", new);
}

pub fn run() {
    trace::mark("start", "");
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| ask_keyboard(app, Ask::Take)))
        .invoke_handler(tauri::generate_handler![
            act_on_batteries,
            act_on_calendar,
            act_on_google,
            act_on_music,
            act_on_spotify,
            act_on_timers,
            act_on_weather,
            announce,
            batteries,
            calendar,
            google,
            lyrics,
            music,
            music_cover,
            open_location_settings,
            save_event,
            search_places,
            set_regions,
            settings,
            spotify,
            spotify_picture,
            status,
            take_keyboard,
            timers,
            trace,
            trace_on,
            turn_volume,
            weather,
            windows_language
        ])
        .on_window_event(|window, event| {
            // Alt+F4 while typing in the island closes only the island.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                ask_keyboard(window.app_handle(), Ask::Release);
            }
        })
        .setup(|app| {
            let folder = app.path().app_config_dir()?;
            let settings = settings::load(&folder);
            let open = shortcuts::parse(&settings.shortcuts.open);
            let first_language = language(&settings);
            let (wake, wakes) = mpsc::channel();
            let (news, arriving) = mpsc::channel();
            let (timer_wake, timer_wakes) = mpsc::channel();
            app.manage(Keeper::new(app.path().app_local_data_dir()?, timer_wake, || {
                (texts::text(first_language, "timer.tea"), texts::text(first_language, "timer.pasta"))
            }));
            let (weather_wake, weather_wakes) = mpsc::channel();
            app.manage(weather::Keeper::new(app.path().app_local_data_dir()?, weather_wake));
            let (music_wake, music_wakes) = mpsc::channel();
            app.manage(music::Keeper::new(app.path().app_local_data_dir()?, music_wake));
            app.manage(spotify::Keeper::new(app.path().app_local_data_dir()?));
            app.manage(batteries::Keeper::new());
            let (calendar_wake, calendar_wakes) = mpsc::channel();
            app.manage(calendar::Keeper::new(app.path().app_local_data_dir()?, calendar_wake));
            app.manage(google::Keeper::new(app.path().app_local_data_dir()?, |app| app.state::<calendar::Keeper>().accounts_changed(app)));
            app.manage(Island {
                regions: Mutex::new(Vec::new()),
                drawn: AtomicBool::new(false),
                status: Mutex::new(Status { presence: Presence::Normal, pointer: None, keyboard: false }),
                settings: Mutex::new(settings),
                wake,
                news: news.clone(),
                windows_changed: AtomicBool::new(true),
            });

            let quit = MenuItem::with_id(app, "quit", texts::text(first_language, "tray.quit"), true, None::<&str>)?;
            let mut tray =
                TrayIconBuilder::new().tooltip("Dinamic Island").menu(&Menu::with_items(app, &[&quit])?).on_menu_event(|app, event| {
                    if event.id() == "quit" {
                        app.exit(0);
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            let changes = app.handle().clone();
            thread::spawn(move || win32::follow_folder(&folder, || settings_changed(&changes, &folder, &quit)));

            let window = app.get_webview_window("island").ok_or("the island window is missing from tauri.conf.json")?;
            let hwnd = window.hwnd()?.0 as isize;
            let app = app.handle().clone();
            let watched = app.clone();
            thread::spawn(move || window::follow(watched, window, hwnd, wakes));
            if let Some(shortcut) = open {
                let app = app.clone();
                thread::spawn(move || {
                    win32::follow_shortcut(shortcut, || {
                        trace::mark("shortcut", "");
                        ask_keyboard(&app, Ask::Toggle);
                    });
                    eprintln!("another app already has the shortcut that opens the island");
                });
            }
            let changes = app.clone();
            thread::spawn(move || {
                win32::follow_windows(move || changes.state::<Island>().windows_changed.store(true, Ordering::Relaxed));
            });
            let ticking = app.clone();
            thread::spawn(move || timers::follow(ticking, timer_wakes));
            let reading = app.clone();
            thread::spawn(move || {
                let settings = reading.clone();
                weather::follow(reading, weather_wakes, || language(&settings.state::<Island>().settings.lock().unwrap()));
            });
            let syncing = app.clone();
            thread::spawn(move || calendar::follow(syncing, calendar_wakes));
            let reminding = app.clone();
            thread::spawn(move || calendar::remind(reminding));
            let playing = app.clone();
            thread::spawn(move || music::follow(playing, music_wakes));
            thread::spawn(move || signals::follow(app, news, arriving));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Dinamic Island could not start");
}
