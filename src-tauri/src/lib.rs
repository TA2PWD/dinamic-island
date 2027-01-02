//! Knoll: a bar at the top of the screen that opens under the pointer.
//!
//! This side owns the window: where it sits, when it hides, and whether clicks
//! reach it or the app below. The web side (`src/`) draws the island, decides
//! when it opens, and reports the areas it takes with `set_regions`.

mod apps;
mod batteries;
mod calendar;
mod claude;
mod claude_history;
mod claude_sessions;
mod claude_setup;
mod claude_start;
mod clipboard;
mod files;
mod formats;
mod geometry;
mod git;
mod github;
mod github_api;
mod google;
mod hook;
mod hush;
mod in_front;
mod index;
mod keyboard;
mod losses;
mod lyrics;
mod menu;
mod music;
mod notes;
mod notes_sync;
mod old_name;
mod on_top;
mod paste;
mod playlists;
mod repos;
mod scripts;
mod search;
mod settings;
mod shelf;
mod shortcuts;
mod sign_in;
mod signals;
mod space;
mod spotify;
mod sound;
mod system;
mod tailscale;
mod tailscale_cli;
mod texts;
mod timers;
mod tools;
mod trace;
mod tray;
mod visibility;
mod weather;
mod web;
mod win32;
mod window;
mod youtube;

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering};
use std::sync::mpsc::{self, Sender};
use std::thread;

use serde::Serialize;
use tauri::ipc::Response;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

use batteries::Batteries;
use geometry::{Part, Region};
use keyboard::Ask;
use music::{Music, Song};
use paste::Outcome;
use settings::{SHORTCUTS, Settings};
use shelf::{Load, Refused as NotShelved};
use signals::News;
use spotify::Spotify;
use timers::{Action, Keeper, Timers};
use visibility::Presence;
use weather::Weather;
use win32::Dragged;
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
    /// Muted from the tray: only important events show.
    muted: bool,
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
    /// The window that typing goes to, or went to before the island took the keyboard.
    typing: AtomicIsize,
    /// The thread that follows the shortcuts.
    shortcuts: AtomicU32,
    /// They are not followed now; see `rest_shortcuts`.
    shortcuts_rest: AtomicBool,
    /// Something of the island is being dragged out: it is not for the shelf.
    dragging: AtomicBool,
    /// Something from elsewhere is dragged over the island, and can be taken.
    files_over: AtomicBool,
    /// It was let go, until the web side says where it goes.
    dropped: Mutex<Option<Load>>,
    /// The window that takes them; 0 until it is made.
    catcher: AtomicIsize,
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
fn announce(
    island: State<Island>,
    keeper: State<Keeper>,
    weather: State<weather::Keeper>,
    calendar: State<calendar::Keeper>,
    notes: State<notes::Keeper>,
    github: State<github::Keeper>,
    app: AppHandle,
) {
    calendar.announce();
    github.wake(github::Wake::Announce);
    notes.announce();
    app.state::<system::Keeper>().wake(system::Wake::Announce);
    app.state::<sound::Keeper>().wake(sound::Wake::Announce);
    app.state::<tailscale::Keeper>().wake(tailscale::Wake::Announce);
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
fn claude(keeper: State<claude::Keeper>) -> claude::Shown {
    keeper.shown()
}

/// Off the main thread: it reads files.
#[tauri::command(async)]
fn claude_history(keeper: State<claude::Keeper>) -> claude_history::History {
    keeper.read_history()
}

/// Off the main thread: it reads a file.
#[tauri::command(async)]
fn claude_output(item: String, keeper: State<claude::Keeper>) -> Option<String> {
    keeper.read_output(&item)
}

/// Off the main thread: it reads and writes files, and may wait for a program.
#[tauri::command(async)]
fn act_on_claude(action: claude::Action, app: AppHandle) {
    app.state::<claude::Keeper>().act(&app, action);
}

#[tauri::command]
fn clipboard(keeper: State<clipboard::Keeper>) -> clipboard::Shown {
    keeper.shown()
}

/// Off the main thread: it writes a file.
#[tauri::command(async)]
fn act_on_clipboard(action: clipboard::Action, app: AppHandle) {
    app.state::<clipboard::Keeper>().act(&app, &action);
}

/// The small picture of a copy; empty without one.
#[tauri::command(async)]
fn clipboard_picture(id: u32, app: AppHandle) -> Response {
    Response::new(app.state::<clipboard::Keeper>().picture(id, false).unwrap_or_default())
}

/// The copies whose files are gone. Off the main thread: a file may be on another computer.
#[tauri::command(async)]
fn missing_copies(app: AppHandle) -> Vec<u32> {
    app.state::<clipboard::Keeper>().missing()
}

/// The pages of a copied PDF file.
#[tauri::command(async)]
fn copy_pages(id: u32, app: AppHandle) -> Option<u32> {
    app.state::<clipboard::Keeper>().pages(id)
}

/// The text in a copied picture. Off the main thread: reading takes a moment.
#[tauri::command(async)]
fn copy_text(id: u32, app: AppHandle) -> Result<String, String> {
    let picture = app.state::<clipboard::Keeper>().picture(id, true).ok_or("the picture is gone")?;
    win32::text_in(&picture)
}

/// Pastes a copy where the user was typing. Off the main thread: it waits for the keyboard to go back.
#[tauri::command(async)]
fn paste_copy(id: u32, plain: bool, app: AppHandle) -> Result<Outcome, String> {
    paste::paste(&app, app.state::<clipboard::Keeper>().shapes(id, plain).as_deref())
}

#[tauri::command(async)]
fn paste_text(text: String, app: AppHandle) -> Result<Outcome, String> {
    paste::paste(&app, Some(&[(formats::Format::Text, formats::write_text(&text))]))
}

/// Where a paste would go.
#[tauri::command(async)]
fn paste_target(app: AppHandle) -> Option<String> {
    paste::target(&app)
}

/// The pointer carries a copy out of the island, until its button is let go.
#[tauri::command(async)]
fn drag_copy(id: u32, app: AppHandle) -> Result<(), String> {
    let Some(shapes) = app.state::<clipboard::Keeper>().dragged(id) else { return Ok(()) };
    carry(&app, shapes).map(|_| ())
}

/// The same for things on the shelf. `false` when one of them is gone.
#[tauri::command(async)]
fn drag_shelved(ids: Vec<u32>, app: AppHandle) -> Result<bool, String> {
    let shelf = app.state::<shelf::Keeper>();
    let Some(shapes) = shelf.dragged(&ids) else { return Ok(false) };
    if carry(&app, shapes)? {
        shelf.carried_out(&app, &ids);
    }
    Ok(true)
}

/// Whether another app took it.
fn carry(app: &AppHandle, shapes: formats::Shapes) -> Result<bool, String> {
    // The thread of the window the button was pressed in.
    let (done, ended) = mpsc::channel();
    let carry = move || {
        let _ = done.send(win32::drag(&shapes));
    };
    let island = app.state::<Island>();
    island.dragging.store(true, Ordering::Relaxed);
    let result = app.run_on_main_thread(carry).map_err(|error| error.to_string()).and_then(|()| ended.recv().map_err(|error| error.to_string())?);
    island.dragging.store(false, Ordering::Relaxed);
    result
}

/// While a new shortcut is being pressed, the old ones reach the island like any other keys.
#[tauri::command]
fn rest_shortcuts(rest: bool, island: State<Island>) {
    island.shortcuts_rest.store(rest, Ordering::Relaxed);
    win32::shortcuts_changed(island.shortcuts.load(Ordering::Relaxed));
}

/// Why a shortcut was not changed.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Refused {
    /// It has no key, or would be lost for typing.
    Unreadable,
    /// Another shortcut of the island is the same.
    Own,
    /// Another app has it.
    Other,
    Unwritten,
}

/// Changes a shortcut in the settings' file; `settings_changed` takes it up. With `take`, the other one that has the same
/// keys is left without.
#[tauri::command(async)]
fn change_shortcut(name: String, keys: String, take: bool, app: AppHandle) -> Result<(), Refused> {
    let mut new = app.state::<Island>().settings.lock().unwrap().clone();
    let wanted = shortcuts::parse(&keys);
    let was = new.shortcuts.get(&name).and_then(shortcuts::parse);
    if wanted.is_none() && !keys.is_empty() {
        return Err(Refused::Unreadable);
    }
    if let Some(shortcut) = wanted.filter(|shortcut| was != Some(*shortcut)) {
        let others = SHORTCUTS.into_iter().filter(|other| *other != name);
        let same = others.filter(|other| new.shortcuts.get(other).and_then(shortcuts::parse) == wanted).collect::<Vec<_>>();
        if same.is_empty() && !win32::is_free(shortcut) {
            return Err(Refused::Other);
        }
        if !same.is_empty() && !take {
            return Err(Refused::Own);
        }
        for other in same {
            new.shortcuts.set(other, String::new());
        }
    }
    new.shortcuts.set(&name, keys);
    let folder = app.path().app_config_dir().map_err(|_| Refused::Unwritten)?;
    settings::save(&folder, &new).map_err(|_| Refused::Unwritten)
}

/// Whether the island keeps quiet during a focus round, in the settings' file; `settings_changed` takes it up.
#[tauri::command(async)]
fn quiet_while_focusing(on: bool, app: AppHandle) -> Result<(), String> {
    let mut new = app.state::<Island>().settings.lock().unwrap().clone();
    new.quiet.while_focusing = on;
    let folder = app.path().app_config_dir().map_err(|error| error.to_string())?;
    settings::save(&folder, &new).map_err(|error| error.to_string())
}

/// Whether a kind of event shows, in the settings' file; `settings_changed` takes it up.
#[tauri::command(async)]
fn turn_event(kind: &str, way: settings::Way, app: AppHandle) -> Result<(), String> {
    let mut new = app.state::<Island>().settings.lock().unwrap().clone();
    new.turn_event(kind, way);
    let folder = app.path().app_config_dir().map_err(|error| error.to_string())?;
    settings::save(&folder, &new).map_err(|error| error.to_string())
}

#[tauri::command]
fn github(keeper: State<github::Keeper>) -> github::Shown {
    keeper.shown()
}

/// Off the main thread: it writes a file, and may wait for the internet or for `gh`.
#[tauri::command(async)]
fn act_on_github(action: github::Action, app: AppHandle) {
    app.state::<github::Keeper>().act(&app, action);
}

/// Signs in with a token the user pasted, and tells why it does not work.
#[tauri::command(async)]
fn use_github_token(token: String, app: AppHandle) -> Result<(), github::Problem> {
    app.state::<github::Keeper>().use_token(&app, &token)
}

/// Sends a comment, an issue, a merge or a rerun, and tells why it was not done. Off the main thread: it waits for the internet.
#[tauri::command(async)]
fn send_to_github(ask: github::Ask, app: AppHandle) -> Result<(), github_api::Fail> {
    app.state::<github::Keeper>().send(&app, ask)
}

/// The steps of a broken run and the end of its log.
#[tauri::command(async)]
fn github_log(repo: String, run: u64, app: AppHandle) -> Result<github_api::Broken, github_api::Fail> {
    app.state::<github::Keeper>().broken(&repo, run)
}

/// The labels of a repo, for a new issue.
#[tauri::command(async)]
fn github_labels(repo: String, app: AppHandle) -> Vec<String> {
    app.state::<github::Keeper>().labels(&repo)
}

#[tauri::command]
fn sound(keeper: State<sound::Keeper>) -> sound::Shown {
    keeper.shown()
}

#[tauri::command]
fn act_on_sound(action: sound::Action, keeper: State<sound::Keeper>) {
    keeper.act(action);
}

#[tauri::command]
fn tools(keeper: State<tools::Keeper>) -> tools::Choices {
    keeper.choices()
}

/// Off the main thread: opening a folder takes a moment.
#[tauri::command(async)]
fn act_on_tools(action: tools::Action, app: AppHandle) {
    app.state::<tools::Keeper>().act(&app, action);
}

/// Copies what a tool made. Off the main thread, as the rest here: another app may have the clipboard.
#[tauri::command(async)]
fn copy_made(text: String, secret: bool, app: AppHandle) -> Result<(), String> {
    app.state::<tools::Keeper>().copy(&text, secret)
}

/// The text on the clipboard, when the user asks for it or, `unasked`, when the tab opens.
#[tauri::command(async)]
fn copied_text(unasked: bool) -> Option<String> {
    win32::clipboard_text(unasked)
}

#[tauri::command(async)]
fn code(text: String) -> Option<tools::Code> {
    tools::code(&text)
}

#[tauri::command(async)]
fn copy_code(text: String) -> Result<(), String> {
    tools::copy_code(&text)
}

#[tauri::command(async)]
fn save_code(text: String, app: AppHandle) -> Result<(), String> {
    app.state::<tools::Keeper>().save_code(&text)
}

#[tauri::command(async)]
fn local_address() -> Option<std::net::Ipv4Addr> {
    tools::local_address()
}

#[tauri::command]
fn system(keeper: State<system::Keeper>) -> system::Shown {
    keeper.shown()
}

/// Off the main thread: it waits for the thread that reads the computer.
#[tauri::command(async)]
fn act_on_system(action: system::Action, app: AppHandle) {
    app.state::<system::Keeper>().act(&app, action);
}

#[tauri::command]
fn repos(keeper: State<repos::Keeper>) -> repos::Shown {
    keeper.shown()
}

/// Off the main thread: it asks every repo on the computer.
#[tauri::command(async)]
fn act_on_repos(action: repos::Action, app: AppHandle) {
    app.state::<repos::Keeper>().act(&app, action);
}

/// Does something in a repo on the computer, and tells why it was not done. Off the main thread: `git` may wait for the internet.
#[tauri::command(async)]
fn ask_repo(path: PathBuf, ask: repos::Ask, app: AppHandle) -> git::Got<()> {
    app.state::<repos::Keeper>().ask(&app, &path, ask)
}

/// The changed files, the branches and the commands of a repo.
#[tauri::command(async)]
fn repo_detail(path: PathBuf, app: AppHandle) -> git::Got<repos::Detail> {
    app.state::<repos::Keeper>().detail(&app, &path)
}

/// The last lines a command has written.
#[tauri::command]
fn command_output(id: u32, keeper: State<repos::Keeper>) -> Option<Vec<String>> {
    keeper.output(id)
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
fn notes(keeper: State<notes::Keeper>) -> serde_json::Value {
    keeper.shown()
}

/// Off the main thread: it writes a file, and may open one.
#[tauri::command(async)]
fn act_on_notes(action: notes::Action, app: AppHandle) {
    let done = texts::text(language(&app.state::<Island>().settings.lock().unwrap()), "google.done");
    app.state::<notes::Keeper>().act(&app, action, done);
}

/// Adds or changes a note, and gives its id. Off the main thread: it writes a file.
#[tauri::command(async)]
fn save_note(draft: notes::Draft, app: AppHandle) -> Option<u32> {
    app.state::<notes::Keeper>().save(&app, draft)
}

/// Adds or changes a tag, and gives its id; nothing when another one has the name.
#[tauri::command(async)]
fn save_tag(draft: notes::TagDraft, app: AppHandle) -> Option<u32> {
    app.state::<notes::Keeper>().save_tag(&app, &draft)
}

/// Lets the user pick files for a note, and copies them. The keyboard comes back to the island after it.
#[tauri::command(async)]
fn pick_files(app: AppHandle) -> notes::Staged {
    let paths = win32::pick_files();
    ask_keyboard(&app, Ask::Take);
    app.state::<notes::Keeper>().stage(&paths)
}

/// What was let go over the island is for a note.
#[tauri::command(async)]
fn take_dropped_files(app: AppHandle) -> notes::Staged {
    let load = app.state::<Island>().dropped.lock().unwrap().take();
    load.map(|load| app.state::<notes::Keeper>().stage_dropped(load)).unwrap_or_default()
}

#[tauri::command]
fn shelf(keeper: State<shelf::Keeper>) -> shelf::Shown {
    keeper.shown()
}

/// Off the main thread: it writes a file, and may open one.
#[tauri::command(async)]
fn act_on_shelf(action: shelf::Action, app: AppHandle) {
    app.state::<shelf::Keeper>().act(&app, action);
}

/// What was let go over the island is for the shelf. Off the main thread: it copies the files, and ends after that.
#[tauri::command(async)]
fn shelve_dropped(app: AppHandle) -> Option<NotShelved> {
    let load = app.state::<Island>().dropped.lock().unwrap().take();
    app.state::<shelf::Keeper>().take(&app, load?)
}

#[tauri::command]
fn tailscale(keeper: State<tailscale::Keeper>) -> tailscale::Shown {
    keeper.shown()
}

/// Whether it was done. Off the main thread: it waits for a program.
#[tauri::command(async)]
fn act_on_tailscale(action: tailscale::Action, app: AppHandle) -> bool {
    app.state::<tailscale::Keeper>().act(&app, action)
}

/// What sharing a port would run.
#[tauri::command]
fn plan_share(port: u16, funnel: bool, keeper: State<tailscale::Keeper>) -> Option<tailscale::Plan> {
    keeper.plan(port, funnel)
}

/// The servers that run on this computer. Off the main thread: it looks at every process.
#[tauri::command(async)]
fn servers() -> Vec<apps::Server> {
    apps::servers()
}

/// What was let go over the island is for another device. Off the main thread: a folder becomes a zip first.
#[tauri::command(async)]
fn send_dropped(app: AppHandle) {
    let load = app.state::<Island>().dropped.lock().unwrap().take();
    app.state::<tailscale::Keeper>().pack(&app, |_| load);
}

/// The same for things on the shelf, which stay there.
#[tauri::command(async)]
fn send_shelved(ids: Vec<u32>, app: AppHandle) {
    app.state::<tailscale::Keeper>().pack(&app, |folder| app.state::<shelf::Keeper>().load_of(&ids, folder));
}

/// The things on the shelf whose files are gone.
#[tauri::command(async)]
fn missing_shelved(app: AppHandle) -> Vec<u32> {
    app.state::<shelf::Keeper>().missing()
}

/// Lets the user look for one of those, and copies it again. The keyboard comes back to the island after it.
#[tauri::command(async)]
fn find_shelved(id: u32, app: AppHandle) -> Option<NotShelved> {
    let shelf = app.state::<shelf::Keeper>();
    let (folder, start) = shelf.place(id)?;
    let path = win32::pick_one(folder, start);
    ask_keyboard(&app, Ask::Take);
    shelf.found(&app, id, &path?)
}

/// Makes a zip of things on the shelf; `name` is without its ending. Off the main thread: it reads all of them.
#[tauri::command(async)]
fn zip_shelved(ids: Vec<u32>, name: String, app: AppHandle) -> Result<u32, NotShelved> {
    app.state::<shelf::Keeper>().zip(&app, &ids, &name)
}

/// The small picture of a note's file; empty when it is none.
#[tauri::command(async)]
fn note_picture(file: u32, app: AppHandle) -> Response {
    Response::new(app.state::<notes::Keeper>().picture(file).unwrap_or_default())
}

/// Something dragged over the island, sent as `island://files`; the same as in src/dropped.ts.
#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
enum FilesOver {
    /// In the pixels of the window.
    Over { x: i32, y: i32 },
    Dropped { x: i32, y: i32 },
    Gone,
}

/// Whether it may be dropped here.
fn files_over(app: &AppHandle, dragged: Dragged) -> bool {
    let island = app.state::<Island>();
    if let Dragged::Came(can_take, _) = dragged {
        trace::mark("files", can_take);
        // With the setting off, only an island that is open already: with the keyboard, as the pointer was elsewhere.
        let is_open = island.status.lock().unwrap().keyboard;
        island.files_over.store(can_take && (is_open || app.state::<shelf::Keeper>().opens()), Ordering::Relaxed);
        // It opens for them at once. Fails only once the window loop has ended.
        let _ = island.wake.send(Wake::Tick);
    }
    if !island.files_over.load(Ordering::Relaxed) {
        return false;
    }
    let told = match dragged {
        Dragged::Came(_, (x, y)) | Dragged::Moved((x, y)) => FilesOver::Over { x, y },
        Dragged::Dropped(load, (x, y)) => {
            *island.dropped.lock().unwrap() = load;
            FilesOver::Dropped { x, y }
        }
        Dragged::Left => FilesOver::Gone,
    };
    if !matches!(told, FilesOver::Over { .. }) {
        island.files_over.store(false, Ordering::Relaxed);
    }
    let _ = app.emit("island://files", told);
    true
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
fn tray(keeper: State<tray::Keeper>, island: State<Island>) -> tray::Told {
    let settings = island.settings.lock().unwrap();
    keeper.told(&settings, language(&settings))
}

/// A row of the tray's menu was pressed.
#[tauri::command]
fn act_on_tray(action: String, menu: State<menu::Keeper>) {
    if let Some(action) = tray::Action::named(&action) {
        menu.wake(menu::Wake::Act(action));
    }
}

#[tauri::command]
fn menu(keeper: State<menu::Keeper>) -> menu::Shown {
    keeper.shown()
}

/// What the screen showed behind the menu as it opened.
#[tauri::command]
fn menu_behind(keeper: State<menu::Keeper>) -> Response {
    Response::new(keeper.behind())
}

/// The page has drawn the menu: its window can show.
#[tauri::command]
fn menu_drawn(opening: u32, keeper: State<menu::Keeper>) {
    keeper.wake(menu::Wake::Drawn(opening));
}

#[tauri::command]
fn close_menu(keeper: State<menu::Keeper>) {
    keeper.wake(menu::Wake::Close);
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

#[tauri::command]
fn search(keeper: State<search::Keeper>) -> search::Shown {
    keeper.shown()
}

/// Off the main thread: it writes a file, or waits for the internet.
#[tauri::command(async)]
fn act_on_search(action: search::Action, app: AppHandle) {
    app.state::<search::Keeper>().act(&app, action);
}

/// Off the main thread: it goes through the names of all files.
#[tauri::command(async)]
fn find_on_computer(text: String, which: search::Which, app: AppHandle) -> search::Results {
    app.state::<search::Keeper>().find(&text, which)
}

/// The icon of an app of the Start menu; empty when it has none. Off the main thread: Windows may take a while for the first ones.
#[tauri::command(async)]
fn app_icon(id: String, app: AppHandle) -> Response {
    Response::new(app.state::<search::Keeper>().icon(&id).unwrap_or_default())
}

/// How bright the computer's own screen is, in percent; `None` when it cannot be turned.
#[tauri::command(async)]
fn brightness() -> Option<u8> {
    win32::brightness()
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

/// Off the main thread: it waits for the music's thread, or for the internet.
#[tauri::command(async)]
fn turn_volume(volume: music::Volume, app: AppHandle) -> Option<u8> {
    let music = app.state::<music::Keeper>();
    // The volume inside Spotify, and not that of its program in Windows.
    if music.shows_spotify() { app.state::<spotify::Keeper>().turn(&app, volume) } else { music.turn(volume) }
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

#[tauri::command]
fn youtube(keeper: State<youtube::Keeper>) -> youtube::YouTube {
    keeper.youtube()
}

#[tauri::command]
fn act_on_youtube(action: youtube::Action, keeper: State<youtube::Keeper>) {
    keeper.wake(youtube::Wake::Do(action));
}

/// A picture of a music service; empty when it did not come. Off the main thread: it waits for the internet.
#[tauri::command(async)]
fn service_picture(address: String) -> Response {
    Response::new(playlists::picture(&address).unwrap_or_default())
}

fn language(settings: &Settings) -> &'static str {
    texts::choose(&settings.language, win32::display_language().as_deref())
}

/// Something changed in the settings' folder. The window loop reads the settings at every turn by itself.
fn settings_changed(app: &AppHandle, folder: &Path) {
    let Some(new) = settings::reload(folder) else { return };
    let island = app.state::<Island>();
    let old = std::mem::replace(&mut *island.settings.lock().unwrap(), new.clone());
    if old == new {
        return;
    }
    if old.shortcuts != new.shortcuts {
        win32::shortcuts_changed(island.shortcuts.load(Ordering::Relaxed));
    }
    if old.start_with_windows != new.start_with_windows {
        tray::keep_start(app);
    }
    app.state::<tray::Keeper>().wake(tray::Wake::Look);
    let _ = app.emit("island://settings", new);
}

/// Follows the shortcuts of the settings until the app ends.
fn follow_shortcuts(app: &AppHandle) {
    let island = app.state::<Island>();
    let wanted = || {
        let shortcuts = island.settings.lock().unwrap().shortcuts.clone();
        let rest = island.shortcuts_rest.load(Ordering::Relaxed);
        SHORTCUTS.iter().map(|name| shortcuts::parse(shortcuts.get(name).filter(|_| !rest)?)).collect()
    };
    let pressed = |at: usize| {
        trace::mark("shortcut", SHORTCUTS[at]);
        if SHORTCUTS[at] == "microphone" {
            // Works without the island, which only tells of it.
            app.state::<sound::Keeper>().wake(sound::Wake::Shortcut);
        } else if SHORTCUTS[at] == "open" {
            ask_keyboard(app, Ask::Toggle);
        } else {
            // The web side shows the tab, and gives the keyboard back at the second press.
            let _ = app.emit("island://shortcut", SHORTCUTS[at]);
            ask_keyboard(app, Ask::Take);
        }
    };
    let taken = |at: usize| eprintln!("another app already has the shortcut for {:?}", SHORTCUTS[at]);
    win32::follow_shortcuts(|thread| island.shortcuts.store(thread, Ordering::Relaxed), wanted, pressed, taken);
}

pub fn run() {
    // Before anything of the app: Claude Code waits for it.
    if hook::run() {
        return;
    }
    if !old_name::bring_over() {
        return;
    }
    trace::mark("start", "");
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| ask_keyboard(app, Ask::Take)))
        .invoke_handler(tauri::generate_handler![
            act_on_batteries,
            act_on_calendar,
            act_on_claude,
            act_on_clipboard,
            act_on_github,
            act_on_repos,
            ask_repo,
            command_output,
            act_on_google,
            act_on_music,
            act_on_notes,
            act_on_search,
            act_on_shelf,
            act_on_spotify,
            act_on_sound,
            act_on_tools,
            act_on_system,
            act_on_tailscale,
            act_on_timers,
            act_on_tray,
            act_on_weather,
            act_on_youtube,
            announce,
            app_icon,
            batteries,
            brightness,
            calendar,
            change_shortcut,
            claude,
            claude_history,
            claude_output,
            clipboard,
            clipboard_picture,
            close_menu,
            copy_pages,
            code,
            copied_text,
            copy_code,
            copy_made,
            copy_text,
            drag_copy,
            drag_shelved,
            find_on_computer,
            find_shelved,
            github,
            github_labels,
            github_log,
            google,
            local_address,
            lyrics,
            menu,
            menu_behind,
            menu_drawn,
            missing_copies,
            missing_shelved,
            music,
            music_cover,
            note_picture,
            notes,
            open_location_settings,
            paste_copy,
            paste_target,
            paste_text,
            pick_files,
            plan_share,
            quiet_while_focusing,
            rest_shortcuts,
            save_code,
            save_event,
            save_note,
            save_tag,
            search,
            search_places,
            repo_detail,
            repos,
            send_dropped,
            send_shelved,
            send_to_github,
            servers,
            service_picture,
            set_regions,
            settings,
            shelf,
            shelve_dropped,
            spotify,
            status,
            sound,
            system,
            tailscale,
            take_dropped_files,
            take_keyboard,
            timers,
            tools,
            trace,
            trace_on,
            tray,
            turn_event,
            turn_volume,
            use_github_token,
            weather,
            windows_language,
            youtube,
            zip_shelved
        ])
        .on_window_event(|window, event| {
            // Alt+F4 while typing in the island closes only the island. The window for signing in to YouTube Music does close.
            let WindowEvent::CloseRequested { api, .. } = event else { return };
            match window.label() {
                "island" => {
                    api.prevent_close();
                    ask_keyboard(window.app_handle(), Ask::Release);
                }
                menu::LABEL => {
                    api.prevent_close();
                    window.state::<menu::Keeper>().wake(menu::Wake::Close);
                }
                _ => {}
            }
        })
        .setup(|app| {
            let folder = app.path().app_config_dir()?;
            let settings = settings::load(&folder);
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
            let (github_wake, github_wakes) = mpsc::channel();
            app.manage(github::Keeper::new(app.path().app_local_data_dir()?, github_wake));
            app.manage(repos::Keeper::new(app.path().app_local_data_dir()?));
            let (system_wake, system_wakes) = mpsc::channel();
            app.manage(system::Keeper::new(app.path().app_local_data_dir()?, system_wake));
            let (sound_wake, sound_wakes) = mpsc::channel();
            app.manage(sound::Keeper::new(app.path().app_local_data_dir()?, sound_wake));
            let (tailscale_wake, tailscale_wakes) = mpsc::channel();
            app.manage(tailscale::Keeper::new(app.path().app_local_data_dir()?, tailscale_wake));
            app.manage(tools::Keeper::new(app.path().app_local_data_dir()?));
            app.manage(music::Keeper::new(app.path().app_local_data_dir()?, music_wake));
            app.manage(spotify::Keeper::new(app.path().app_local_data_dir()?));
            let (youtube_wake, youtube_wakes) = mpsc::channel();
            app.manage(youtube::Keeper::new(app.path().app_local_data_dir()?, youtube_wake));
            app.manage(batteries::Keeper::new());
            let (search_wake, search_wakes) = mpsc::channel();
            app.manage(search::Keeper::new(app.path().app_local_data_dir()?, search_wake));
            app.manage(claude::Keeper::new(app.path().app_local_data_dir()?));
            app.manage(clipboard::Keeper::new(&app.path().app_local_data_dir()?));
            app.manage(shelf::Keeper::new(&app.path().app_local_data_dir()?));
            let (calendar_wake, calendar_wakes) = mpsc::channel();
            app.manage(calendar::Keeper::new(app.path().app_local_data_dir()?, calendar_wake));
            app.manage(google::Keeper::new(app.path().app_local_data_dir()?, |app| {
                app.state::<calendar::Keeper>().accounts_changed(app);
                app.state::<notes::Keeper>().accounts_changed(app);
            }));
            let (notes_wake, notes_wakes) = mpsc::channel();
            app.manage(notes::Keeper::new(&app.path().app_local_data_dir()?, notes_wake));
            app.state::<notes::Keeper>().tell_calendar(app.handle());
            app.manage(Island {
                regions: Mutex::new(Vec::new()),
                drawn: AtomicBool::new(false),
                status: Mutex::new(Status { presence: Presence::Normal, pointer: None, keyboard: false, muted: false }),
                settings: Mutex::new(settings),
                wake,
                news: news.clone(),
                windows_changed: AtomicBool::new(true),
                typing: AtomicIsize::new(0),
                shortcuts: AtomicU32::new(0),
                shortcuts_rest: AtomicBool::new(false),
                dragging: AtomicBool::new(false),
                files_over: AtomicBool::new(false),
                dropped: Mutex::new(None),
                catcher: AtomicIsize::new(0),
            });

            let (tray_wake, tray_wakes) = mpsc::channel();
            app.manage(tray::Keeper::new(tray_wake));
            let (told, tells) = mpsc::channel();
            app.manage(in_front::Keeper::new(told));
            let (menu_wake, menu_wakes) = mpsc::channel();
            app.manage(menu::Keeper::new(menu_wake));
            let icon = tray::show(app.handle())?;
            let changes = app.handle().clone();
            thread::spawn(move || win32::follow_folder(&folder, || settings_changed(&changes, &folder)));

            let window = app.get_webview_window("island").ok_or("the island window is missing from tauri.conf.json")?;
            let hwnd = window.hwnd()?.0 as isize;
            let app = app.handle().clone();
            let (tending, page, menu_icon) = (app.clone(), window.clone(), icon.clone());
            thread::spawn(move || {
                tray::keep_start(&tending);
                tray::follow(&tending, &icon, &page, &tray_wakes);
            });
            let (opening, icon) = (app.clone(), menu_icon);
            thread::spawn(move || menu::follow(&opening, &icon, &menu_wakes));
            let watched = app.clone();
            thread::spawn(move || window::follow(watched, window, hwnd, wakes));
            let catching = app.clone();
            thread::spawn(move || {
                let asked = catching.clone();
                let made = |hwnd| catching.state::<Island>().catcher.store(hwnd, Ordering::Relaxed);
                if let Err(error) = win32::catch_files(move |dragged| files_over(&asked, dragged), made) {
                    eprintln!("files cannot be dropped on the island: {error}");
                }
            });
            let pressing = app.clone();
            thread::spawn(move || follow_shortcuts(&pressing));
            let asking = app.clone();
            thread::spawn(move || claude::follow(&asking));
            let watching = app.clone();
            thread::spawn(move || claude::watch(&watching));
            let copying = app.clone();
            thread::spawn(move || clipboard::follow(&copying));
            let tidying = app.clone();
            thread::spawn(move || clipboard::tidy(&tidying));
            let clearing = app.clone();
            thread::spawn(move || shelf::tidy(&clearing));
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
            let noting = app.clone();
            thread::spawn(move || notes::remind(noting));
            let sharing = app.clone();
            thread::spawn(move || {
                let settings = sharing.clone();
                notes_sync::follow(sharing, notes_wakes, || {
                    texts::text(language(&settings.state::<Island>().settings.lock().unwrap()), "tabs.notes")
                });
            });
            let asking_github = app.clone();
            thread::spawn(move || github::follow(&asking_github, &github_wakes));
            let measuring = app.clone();
            thread::spawn(move || system::follow(&measuring, &system_wakes));
            let hearing = app.clone();
            thread::spawn(move || sound::follow(&hearing, &sound_wakes));
            let connecting = app.clone();
            thread::spawn(move || tailscale::follow(&connecting, &tailscale_wakes));
            let listening = app.clone();
            thread::spawn(move || tailscale::listen(&listening));
            let searching = app.clone();
            thread::spawn(move || search::follow(&searching, &search_wakes));
            let indexing = app.clone();
            thread::spawn(move || search::keep_index(&indexing));
            let playing = app.clone();
            thread::spawn(move || music::follow(playing, music_wakes));
            let looking = app.clone();
            thread::spawn(move || in_front::follow(&looking, &tells));
            let singing = app.clone();
            thread::spawn(move || youtube::follow(singing, youtube_wakes));
            thread::spawn(move || signals::follow(app, news, arriving));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Knoll could not start");
}
