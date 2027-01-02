# Architecture

Knoll is one transparent window with two halves. The Rust side owns the window and everything
Windows can tell. The web side draws the island and decides what it shows. This document is the map:
who owns what, how the halves talk, and what must stay the same on both sides. Each part has its own
document, linked below.

## Purpose

- **Rust ([`src-tauri/`](../../src-tauri/), Tauri 2):** Places the window, hides it over full-screen
  apps, tells whether the pointer is on the island, moves the keyboard to the island and back, follows
  the shortcut, watches the computer for events (battery, internet, lock keys), keeps the timers, reads the weather, and follows the music. It never draws.
- **Web ([`src/`](../../src/), React 19, Vite 8, TypeScript 7):** Draws every state of the island,
  decides when it opens and closes, decides which event shows, and runs the tabs. It never calls Windows.

The window has a fixed size and is transparent. What grows and shrinks is the island, drawn inside it
with CSS. Rust does not know the island's shapes; it only knows the boxes the web side reports.

## Files

| Place | Role | Document |
|---|---|---|
| [`src-tauri/src/lib.rs`](../../src-tauri/src/lib.rs) | Start-up, shared state, the commands the web side calls | This one |
| [`src-tauri/src/tray.rs`](../../src-tauri/src/tray.rs) | The icon beside the clock, what its menu does, and whether the island's page still answers | [tray.md](tray.md) |
| [`src-tauri/src/menu.rs`](../../src-tauri/src/menu.rs) | The window of the tray's menu | [tray.md](tray.md#the-menus-window) |
| [`src-tauri/src/losses.rs`](../../src-tauri/src/losses.rs) | What stops when the app closes | [tray.md](tray.md#before-the-app-closes) |
| [`src-tauri/src/window.rs`](../../src-tauri/src/window.rs) | The main loop: position, visibility, pointer, focus | [window.md](window.md), [input.md](input.md) |
| [`src-tauri/src/geometry.rs`](../../src-tauri/src/geometry.rs) | Window size and position, which drawn part is under the pointer | [window.md](window.md) |
| [`src-tauri/src/visibility.rs`](../../src-tauri/src/visibility.rs) | When the island hides or becomes a thin line | [window.md](window.md) |
| [`src-tauri/src/on_top.rs`](../../src-tauri/src/on_top.rs) | When the island goes back above another always-on-top window | [window.md](window.md) |
| [`src-tauri/src/keyboard.rs`](../../src-tauri/src/keyboard.rs) | When typing goes to the island | [input.md](input.md) |
| [`src-tauri/src/shortcuts.rs`](../../src-tauri/src/shortcuts.rs) | Reading shortcuts, telling AltGr from Ctrl+Alt | [input.md](input.md) |
| [`src-tauri/src/signals.rs`](../../src-tauri/src/signals.rs) | The computer's events | [events.md](events.md) |
| [`src-tauri/src/in_front.rs`](../../src-tauri/src/in_front.rs) | Which events the user already sees in the window in front | [events.md](events.md#the-window-in-front) |
| [`src-tauri/src/batteries.rs`](../../src-tauri/src/batteries.rs) | The batteries of the computer and the connected devices | [home.md](../tabs/home.md) |
| [`src-tauri/src/timers.rs`](../../src-tauri/src/timers.rs) | The timers, the focus session and the stopwatch | [timer.md](../tabs/timer.md) |
| [`src-tauri/src/hush.rs`](../../src-tauri/src/hush.rs) | When Windows' do-not-disturb is on for a focus round | [timer.md](../tabs/timer.md#windows-notifications) |
| [`src-tauri/src/music.rs`](../../src-tauri/src/music.rs) | Which player is shown, its song and cover, and what is told of them | [music.md](../tabs/music.md) |
| [`src-tauri/src/lyrics.rs`](../../src-tauri/src/lyrics.rs) | The lyrics from LRCLIB, and those kept on disk | [music.md](../tabs/music.md) |
| [`src-tauri/src/spotify.rs`](../../src-tauri/src/spotify.rs) | The Spotify account: signing in, the queue, the playlists, the heart | [music.md](../tabs/music.md) |
| [`src-tauri/src/youtube.rs`](../../src-tauri/src/youtube.rs), [`youtube.js`](../../src-tauri/src/youtube.js) | The island's own player of YouTube Music, in a hidden window; the script that runs in its page | [music.md](../tabs/music.md#youtube-music) |
| [`src-tauri/src/playlists.rs`](../../src-tauri/src/playlists.rs) | What Spotify and YouTube Music share | [music.md](../tabs/music.md) |
| [`src-tauri/src/google.rs`](../../src-tauri/src/google.rs) | The Google accounts, for every tab that needs Google | [calendar.md](../tabs/calendar.md#google) |
| [`src-tauri/src/calendar.rs`](../../src-tauri/src/calendar.rs) | The calendars, their events and the reminders | [calendar.md](../tabs/calendar.md) |
| [`src-tauri/src/notes.rs`](../../src-tauri/src/notes.rs) | The notes, their files and the reminders | [notes.md](../tabs/notes.md) |
| [`src-tauri/src/notes_sync.rs`](../../src-tauri/src/notes_sync.rs) | The notes in Google Calendar and Drive | [notes.md](../tabs/notes.md#in-google) |
| [`src-tauri/src/claude.rs`](../../src-tauri/src/claude.rs) | What the sessions of Claude Code ask for, their limits, and what is told of them | [claude-code.md](../tabs/claude-code.md) |
| [`src-tauri/src/claude_sessions.rs`](../../src-tauri/src/claude_sessions.rs) | The open sessions of Claude Code and what runs behind them | [claude-code.md](../tabs/claude-code.md#the-open-sessions) |
| [`src-tauri/src/claude_history.rs`](../../src-tauri/src/claude_history.rs) | Its recent sessions, pinning and deleting them | [claude-code.md](../tabs/claude-code.md#sessions-and-history) |
| [`src-tauri/src/claude_start.rs`](../../src-tauri/src/claude_start.rs) | Opening it in the terminal or in VS Code | [claude-code.md](../tabs/claude-code.md#starting-a-session) |
| [`src-tauri/src/hook.rs`](../../src-tauri/src/hook.rs) | The app started by Claude Code as its hook and status line, and by itself to find a terminal's window | [claude-code.md](../tabs/claude-code.md#the-hooks) |
| [`src-tauri/src/claude_setup.rs`](../../src-tauri/src/claude_setup.rs) | The island in the settings of Claude Code | [claude-code.md](../tabs/claude-code.md#setup-and-undo) |
| [`src-tauri/src/github.rs`](../../src-tauri/src/github.rs) | The GitHub account, what waits there for the user, and what is told of it | [github.md](../tabs/github.md) |
| [`src-tauri/src/github_api.rs`](../../src-tauri/src/github_api.rs) | What is asked of GitHub, and reading its answers | [github.md](../tabs/github.md#reading) |
| [`src-tauri/src/repos.rs`](../../src-tauri/src/repos.rs) | The repos on the computer, cloning, and the commands that run | [github.md](../tabs/github.md#the-computer) |
| [`src-tauri/src/git.rs`](../../src-tauri/src/git.rs) | What is asked of `git`, and why something did not work | [github.md](../tabs/github.md#the-computer) |
| [`src-tauri/src/scripts.rs`](../../src-tauri/src/scripts.rs) | The commands of a `package.json`, and running them | [github.md](../tabs/github.md#the-computer) |
| [`src-tauri/src/tailscale.rs`](../../src-tauri/src/tailscale.rs) | The tailnet, what is sent and shared, and what is told of it | [tailscale.md](../tabs/tailscale.md) |
| [`src-tauri/src/tailscale_cli.rs`](../../src-tauri/src/tailscale_cli.rs) | What is asked of the Tailscale program, and reading its answers | [tailscale.md](../tabs/tailscale.md#data) |
| [`src-tauri/src/clipboard.rs`](../../src-tauri/src/clipboard.rs) | The copies, what is kept of them and for how long | [clipboard.md](../tabs/clipboard.md) |
| [`src-tauri/src/shelf.rs`](../../src-tauri/src/shelf.rs) | The shelf, its copies of files and the zip | [shelf.md](../tabs/shelf.md) |
| [`src-tauri/src/formats.rs`](../../src-tauri/src/formats.rs) | The shapes of texts, files and pictures on the clipboard | [clipboard.md](../tabs/clipboard.md) |
| [`src-tauri/src/paste.rs`](../../src-tauri/src/paste.rs) | Pasting into the window the user was typing in | [input.md](input.md#pasting) |
| [`src-tauri/src/sign_in.rs`](../../src-tauri/src/sign_in.rs) | Signing in on a page of the browser, for Google and Spotify | [calendar.md](../tabs/calendar.md#google) |
| [`src-tauri/src/web.rs`](../../src-tauri/src/web.rs) | Writing and reading the texts in web addresses | This document |
| [`src-tauri/src/weather.rs`](../../src-tauri/src/weather.rs) | The places, their forecasts, and what is told of them | [weather.md](../tabs/weather.md) |
| [`src-tauri/src/system.rs`](../../src-tauri/src/system.rs) | The computer's load, its apps and its disk, and what is told of them | [system.md](../tabs/system.md) |
| [`src-tauri/src/apps.rs`](../../src-tauri/src/apps.rs) | Processes put together into apps | [system.md](../tabs/system.md#how-apps-are-put-together) |
| [`src-tauri/src/space.rs`](../../src-tauri/src/space.rs) | What can be deleted from the disk | [system.md](../tabs/system.md#what-can-be-deleted) |
| [`src-tauri/src/sound.rs`](../../src-tauri/src/sound.rs) | The devices of sound, the microphone and the volume of every app, meetings, and what is told of them | [sound.md](../tabs/sound.md) |
| [`src-tauri/src/tools.rs`](../../src-tauri/src/tools.rs) | The choices of the Tools tab, its QR codes, and the address of the computer on its network | [tools.md](../tabs/tools.md) |
| [`src-tauri/src/search.rs`](../../src-tauri/src/search.rs) | The apps, the files opened last, the rates of money and the small jobs of the Search tab | [search.md](../tabs/search.md) |
| [`src-tauri/src/index.rs`](../../src-tauri/src/index.rs) | The names of the files on the disk, and finding one among them | [search.md](../tabs/search.md#the-index-of-files) |
| [`src-tauri/src/files.rs`](../../src-tauri/src/files.rs) | Replacing a file in one step, and the sealed lists of the notes, the clipboard and the shelf | [settings.md](settings.md#writing), [Sealed lists](#sealed-lists) |
| [`src-tauri/src/settings.rs`](../../src-tauri/src/settings.rs) | The settings file | [settings.md](settings.md) |
| [`src-tauri/src/old_name.rs`](../../src-tauri/src/old_name.rs) | Copies what the app had while it was called Dinamic Island | [settings.md](settings.md#the-move-from-dinamic-island) |
| [`src-tauri/src/texts.rs`](../../src-tauri/src/texts.rs) | The tray's text in the chosen language | [language.md](language.md) |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | Every Windows API call | The document of the part that uses it |
| [`src-tauri/src/trace.rs`](../../src-tauri/src/trace.rs) | Timing marks, written only when `ISLAND_TRACE` names a file | This one |
| [`src/main.tsx`](../../src/main.tsx) | Loads the settings and draws the app | This one |
| [`src/menu/`](../../src/menu/) | The page of the tray's menu, in a window of its own | [tray.md](tray.md) |
| [`src/App.tsx`](../../src/App.tsx) | Gives the island the settings and the language as they are now | [settings.md](settings.md) |
| [`src/island/`](../../src/island/) | Shapes and sizes, opening and closing, the closed and open island | [island.md](island.md) |
| [`src/events/`](../../src/events/) | Which event shows, the capsule, the notch trace, missed events | [events.md](events.md) |
| [`src/rustState.ts`](../../src/rustState.ts) | `rustState`: what Rust owns, such as the timers and the weather, as the web side reads and changes it | This document |
| [`src/dropped.ts`](../../src/dropped.ts) | What is carried over the island | [input.md](input.md) |
| [`src/shelf/`](../../src/shelf/) | The shelf as the web side reads it | [shelf.md](../tabs/shelf.md) |
| [`src/batteries/`](../../src/batteries/) | The batteries as the web side reads them | [home.md](../tabs/home.md) |
| [`src/timers/`](../../src/timers/) | The timers as the web side reads them | [timer.md](../tabs/timer.md) |
| [`src/music/`](../../src/music/) | The music, Spotify and YouTube Music as the web side reads them, and the parts the closed island shares with the tab | [music.md](../tabs/music.md) |
| [`src/google/`](../../src/google/) | The Google accounts as the web side reads them | [calendar.md](../tabs/calendar.md) |
| [`src/calendar/`](../../src/calendar/) | The calendar as the web side reads it, and reading a sentence | [calendar.md](../tabs/calendar.md) |
| [`src/notes/`](../../src/notes/) | The notes as the web side reads them, and reading a sentence | [notes.md](../tabs/notes.md) |
| [`src/claude/`](../../src/claude/) | Claude Code as the web side reads it | [claude-code.md](../tabs/claude-code.md) |
| [`src/github/`](../../src/github/) | GitHub as the web side reads it | [github.md](../tabs/github.md) |
| [`src/repos/`](../../src/repos/) | The repos on the computer as the web side reads them | [github.md](../tabs/github.md#the-computer) |
| [`src/tailscale/`](../../src/tailscale/) | Tailscale as the web side reads it | [tailscale.md](../tabs/tailscale.md) |
| [`src/clipboard/`](../../src/clipboard/) | The copies as the web side reads them | [clipboard.md](../tabs/clipboard.md) |
| [`src/search/`](../../src/search/) | What a typed text means, what fits it, and what the computer finds | [search.md](../tabs/search.md) |
| [`src/fold.ts`](../../src/fold.ts) | Comparing texts without capitals and accents, for every search | This document |
| [`src/paste.ts`](../../src/paste.ts) | Pasting, from the web side | [input.md](input.md#pasting) |
| [`src/shortcuts/`](../../src/shortcuts/) | A tab's own shortcut, and the screen that changes one | [input.md](input.md#the-shortcuts) |
| [`src/weather/`](../../src/weather/) | The weather as the web side reads it | [weather.md](../tabs/weather.md) |
| [`src/system/`](../../src/system/) | The computer's load, apps and disk as the web side reads them | [system.md](../tabs/system.md) |
| [`src/sound/`](../../src/sound/) | The devices, the microphone and the volumes as the web side reads them | [sound.md](../tabs/sound.md) |
| [`src/tools/`](../../src/tools/) | The choices of the Tools tab, and what only the Rust side can do for it | [tools.md](../tabs/tools.md) |
| [`src/tabs/`](../../src/tabs/) | The tabs and their registry | [tab-framework.md](tab-framework.md) |
| [`src/i18n/`](../../src/i18n/) | The interface texts in each language | [language.md](language.md) |
| [`src/ui/`](../../src/ui/) | Shared components | [ui.md](ui.md) |
| [`src/assets/`](../../src/assets/) | The theme, fonts and icons | [theme.md](theme.md) |
| [`src/settings.ts`](../../src/settings.ts) | The settings as the web side reads them | [settings.md](settings.md) |
| [`src/browserDefaults.ts`](../../src/browserDefaults.ts) | Turns off the browser's own keys and menu in the built app | [input.md](input.md) |
| [`src/trace.ts`](../../src/trace.ts) | The web side's timing marks, sent to `trace.rs` | This one |
| [`scripts/measure.py`](../../scripts/measure.py) | Drives the real app and reads its timing marks | This one |

## How it works

### Start-up

1. `run()` in `lib.rs` first copies what is left under the [old name](settings.md#the-move-from-dinamic-island), if anything is. It loads `settings.json`, keeps the shared state (`Island`) and adds the tray icon.
2. It starts these threads, each running until the app ends; the window thread starts one more that only
   keeps its pace, and the signals thread one for the lock keys:

   | Thread | Function | Pace |
   |---|---|---|
   | Window | `window::follow` | Wakes on a `Wake` from its channel: a `Tick` from `window::tick` every `POINTER_EVERY` (40 ms), or every `POINTER_NEAR` (15 ms) while the pointer moves near the island, or an ask for the keyboard at once; the open windows when Windows tells of a change, or every `WINDOWS_EVERY` (2 s) |
   | Window events | `win32::follow_windows` | Waits for Windows to tell of a change to another app's window or to the display |
   | Shortcut | `win32::follow_shortcuts` | Waits for Windows to report a shortcut, or for the settings to change them |
   | Settings | `win32::follow_folder` | Waits for Windows to tell of a change in the settings' folder |
   | Tray | `tray::follow` | Asks the island's page every 5 s whether it is there; wakes when the menu is used, the settings change or WebView2 ends |
   | Tray menu | `menu::follow` | Rests until a right click on the icon; while the menu is open it looks every 40 ms whether the user has turned to something else |
   | Signals | `signals::follow` | Waits for `News`: Windows tells of the battery and the connection, on threads of its own |
   | Timers | `timers::follow` | Waits for the first `announce`; then until a timer changes, looking at the clock at least every second while one runs |
   | Music | `music::follow` | Rests until Windows tells of a player, or the user asks for something |
   | YouTube Music | `youtube::follow` | Rests until the user asks for something; while its window is open it asks the page every second, and every 0.25 s until it plays |
   | Weather | `weather::follow` | Waits for the first `announce`; then half an hour, or until the internet, the computer waking or the user wakes it |
   | Calendar | `calendar::follow` | Reads Google every 5 minutes, or when the user or a change wakes it |
   | Reminders | `calendar::remind` | Looks at the clock every 5 seconds |
   | Notes | `notes::remind` | Looks at the clock every second |
   | Notes in Google | `notes_sync::follow` | Syncs every 5 minutes, or when the user or a change wakes it |
   | Claude Code | `claude::follow` | Waits for a hook to open the pipe; each hook gets a thread of its own until it has its answer |
   | Claude Code's sessions | `claude::watch` | Reads the sessions' own files every 2 s, and every 10 s while none is open; every hour a thread of its own renews the copies of the pinned ones |
   | GitHub | `github::follow` | Reads the lists every minute and the runs that are going every 10 s, or when the user, the internet or the computer waking wakes it; rests while no account is connected |
   | Tailscale | `tailscale::follow` | Reads the tailnet when something changes, and by itself every 5 s while its tab is seen; else seldom |
   | Tailscale's changes | `tailscale::listen` | Waits for what `tailscale debug watch-ipn` tells; starts it again when it ends |
   | System | `system::follow` | Reads the load every second while its tab is seen, every 3 s for the notch, else every 5 s |
   | Sound | `sound::follow` | Looks every second while its tab is seen, else every 2 s, and then only at who uses the microphone; at once when Windows tells of a device or the user does something. While the microphone is tried, a thread of its own reads its level every 50 ms |
   | Clipboard | `win32::follow_clipboard` | Waits for Windows to tell of something new on the clipboard |
   | Search | `search::follow` | Rests until the Search tab is shown; then reads the Start menu, the open windows and what was opened last |
   | Names of files | `search::keep_index` | Reads the disk once, then takes up what Windows tells of; one more thread per disk (`win32::follow_names`) waits for that |
   | Lock keys | `signals::follow_keys` | Looks every `KEYS_EVERY` (100 ms) |

3. The web side starts in `main.tsx`: it asks for the settings, the status, the timers, the weather, the computer's load, its sound, the choices of the tools, the music, Spotify, YouTube Music, the calendar, the Google accounts, Tailscale and the language of Windows, then draws
   `App`, which draws `Island`.

Only one copy of the app runs (`tauri-plugin-single-instance`). Starting it again opens the island and
gives it the keyboard.

### How the halves talk

The web side calls Rust through commands; Rust tells the web side through events.

| Direction | Name | Carries | When |
|---|---|---|---|
| Web → Rust | `settings` | The settings | Before the first drawing (`loadSettings`), and again after listening to `island://settings` |
| Web → Rust | `windows_language` | The display language of Windows | Once, at start-up |
| Web → Rust | `status` | The current `Status` | Before the first drawing (`loadStatus`), and again after listening to `island://status` |
| Web → Rust | `timers` | The timers | Before the first drawing (`startTimers`), and again after listening to `island://timers` |
| Web → Rust | `act_on_timers` | One `Action`, such as start or pause | The user does something with a timer |
| Web → Rust | `quiet_while_focusing` | `on` | The user turns the island's quiet in a focus round on or off, in the Timer tab |
| Web → Rust | `music`, `spotify`, `youtube` | What is playing; the accounts and what they show | Before the first drawing, and again after listening to their events |
| Web → Rust | `act_on_music`, `act_on_spotify`, `act_on_youtube` | One `Action`, such as pause or like | The user does something in the Music tab |
| Web → Rust | `music_cover`, `service_picture` | A picture as bytes, empty without one | The cover changes; a playlist or a queued song is drawn |
| Web → Rust | `lyrics` | The lines of a song, `null` without any, an error when the service did not answer | A new song while the Music tab can be seen |
| Web → Rust | `turn_volume` | The player's volume changes by so many percent (`by`), or to one (`to`); gives the new one, or null. `by: 0` only asks | The wheel over the player bar and the song, the line on the cover |
| Web → Rust | `weather` | The places and their forecasts | Before the first drawing (`startWeather`), and again after listening to `island://weather` |
| Web → Rust | `act_on_weather` | One `Action`, such as add or remove | The user changes a place or a choice |
| Web → Rust | `system` | The load, the apps, the disk and the choices | Before the first drawing, and again after listening to `island://system` |
| Web → Rust | `act_on_system` | One `Action`, such as watch, close or free | The tab comes into sight or leaves it; the user does something with an app, the disk or a choice |
| Web → Rust | `sound` | The devices, the apps, who uses the microphone and the choices | Before the first drawing, and again after listening to `island://sound` |
| Web → Rust | `act_on_sound` | One `Action`, such as watch, turn-app or microphone | The tab comes into sight or leaves it; the user does something in the Sound tab or on its capsule |
| Web → Rust | `tools` | The choices of the Tools tab | Before the first drawing, and again after listening to `island://tools` |
| Web → Rust | `act_on_tools` | One `Action`: choose, or show the saved code | The user changes a choice, or presses Show in folder |
| Web → Rust | `copied_text` | The text on the clipboard; `unasked` leaves out what must not be kept and what the island copied | The user pastes with the pointer; the tab opens, if the user chose that |
| Web → Rust | `copy_made` | A result, and whether it is a `secret` | A result is copied |
| Web → Rust | `code`, `copy_code`, `save_code` | A text; `code` gives its squares, or `null` when it is too long | A link is pasted; Copy image; Save |
| Web → Rust | `local_address` | The address of the computer on its network, or `null` | A link to `localhost` is pasted |
| Web → Rust | `search_places` | A text; the answer is the places with that name | The user types in the search |
| Web → Rust | `open_location_settings` | | The user presses Open Windows setting |
| Web → Rust | `batteries` | The batteries | Before the first drawing (`startBatteries`), and again after listening to `island://batteries` |
| Web → Rust | `act_on_batteries` | `read`: the devices are read again | The home page is shown, and once a minute while it can be seen |
| Web → Rust | `calendar`, `google` | The calendars with their events; the accounts | Before the first drawing, and again after listening to their events |
| Web → Rust | `act_on_calendar`, `act_on_google` | One `Action`, such as delete or add | The user does something in the Calendar tab |
| Web → Rust | `save_event` | A new or changed event; tells whether it was done | The user presses Add or Save |
| Web → Rust | `notes` | The notes, their tags and where they live | Before the first drawing, and again after listening to `island://notes` |
| Web → Rust | `act_on_notes` | One `Action`, such as tick or snooze | The user does something with a note |
| Web → Rust | `save_note`, `save_tag` | A new or changed note or tag; gives its number, or `null` when it was not kept | The user saves one |
| Web → Rust | `pick_files`, `take_dropped_files` | The files copied for a note, how many were refused, and a dropped text or link | Add file; something is let go over the island for a note |
| Web → Rust | `note_picture` | The small picture of a file as bytes | An open note has a picture |
| Web → Rust | `claude` | The sessions of Claude Code, what runs behind them, what they ask for, the usage and the setup | Before the first drawing, and again after listening to `island://claude` |
| Web → Rust | `act_on_claude` | One `Action`, such as an answer or the setup | The user does something in the Claude Code tab or on its capsule |
| Web → Rust | `claude_history` | The recent sessions that are not open, and whether one can be brought back | History or New session is shown |
| Web → Rust | `claude_output` | The end of what a background command wrote, `null` without any | Its output is shown, and again while it runs |
| Web → Rust | `github` | The account, the repos and the lists | Before the first drawing, and again after listening to `island://github` |
| Web → Rust | `act_on_github` | One `Action`, such as read or choose | The user does something in the GitHub tab or on its capsule |
| Web → Rust | `use_github_token` | A pasted token; why it was refused, or `null` | The user pastes a token |
| Web → Rust | `send_to_github` | One `Ask`: a comment, a new issue, taking an issue, a merge or running again; why it failed, or `null` | The user sends one |
| Web → Rust | `github_log`, `github_labels` | The steps and the end of the log of a broken run; the labels of a repo | A broken run is opened; New issue is shown |
| Web → Rust | `repos` | The repo folders, the repos on the computer, what is being cloned and the commands | Before the first drawing, and again after listening to `island://repos` |
| Web → Rust | `act_on_repos` | One `Action`, such as look, clone or stop | The user does something with the repos on the computer; `look` and `fetch` also every 30 s while repos are shown; the Rust side asks GitHub at most every 5 minutes |
| Web → Rust | `tailscale` | The devices, the exit node, the accounts, the shares, the arrivals and what is being sent | Before the first drawing, and again after listening to `island://tailscale` |
| Web → Rust | `act_on_tailscale` | One `Action`, such as connect or send; whether it was done | The user does something in the Tailscale tab or on its capsule; the tab comes into sight or leaves it |
| Web → Rust | `plan_share`, `servers` | The command and the address of a share; the servers that run on this computer | Sharing a port is shown |
| Web → Rust | `send_dropped`, `send_shelved` | Makes what was let go, or things on the shelf, ready for sending | Something is let go for a device; Send to a device on the shelf |
| Web → Rust | `ask_repo` | The folder of a repo and one `Ask`: pull, push, commit, switch, a new branch or starting a command; why it failed, or nothing | The user asks for one |
| Web → Rust | `repo_detail` | The changed files, the branches and the commands of a repo | Repo detail is shown, and again every 10 s |
| Web → Rust | `command_output` | The last lines a command wrote | Its output is shown, and again every second |
| Web → Rust | `clipboard` | The copies and the tab's choices | Before the first drawing, and again after listening to `island://clipboard` |
| Web → Rust | `act_on_clipboard` | One `Action`, such as pin or delete | The user does something in the Clipboard tab |
| Web → Rust | `clipboard_picture`, `missing_copies` | The small picture of a copy as bytes; the copies whose files are gone | A picture is drawn; the tab is shown or the copies change |
| Web → Rust | `copy_pages`, `copy_text` | The number of pages of a copied PDF; the text in a copied picture | The large preview of a PDF; Turn into text |
| Web → Rust | `search` | The apps opened most, what was opened last, how far the first reading of the disk is, and the rates | Before the first drawing, and again after listening to `island://search` |
| Web → Rust | `act_on_search` | One `Action`, such as open or power | The Search tab is shown; the user does something in it |
| Web → Rust | `find_on_computer` | A text, and whether apps, files or both; the answer is what fits | Every letter typed in the Search tab |
| Web → Rust | `app_icon`, `brightness` | The icon of an app as PNG bytes, empty without one; the brightness in percent, `null` when it cannot be turned | An app is drawn; a command about the brightness is typed |
| Web → Rust | `paste_target`, `paste_copy`, `paste_text` | The window a paste would go to; a paste, which tells whether it was only copied | The tab is opened with its shortcut; the user pastes |
| Web → Rust | `drag_copy` | A copy the pointer carries out of the island | The user drags a card |
| Web → Rust | `shelf` | The things on the shelf and the tab's choices | Before the first drawing, and again after listening to `island://shelf` |
| Web → Rust | `act_on_shelf` | One `Action`, such as open or remove | The user does something in the Shelf tab |
| Web → Rust | `shelve_dropped` | Puts on the shelf what was let go; ends once it is copied, with the first thing refused and why | Something is let go over the island for the shelf |
| Web → Rust | `drag_shelved` | Things the pointer carries out of the island; `false` when one is gone | The user drags a card |
| Web → Rust | `zip_shelved`, `find_shelved`, `missing_shelved` | The number of a new zip; a file copied again; the things whose copies are gone | Make a zip; Find the file; the tab is shown or the things change |
| Web → Rust | `rest_shortcuts`, `change_shortcut` | Whether the shortcuts rest; a new shortcut, or why it was refused | The screen that changes a shortcut; see [input.md](input.md#the-shortcuts) |
| Web → Rust | `turn_event` | A kind of event and its way: show, missed or off | For the Settings tab; nothing calls it yet |
| Web → Rust | `announce` | Nothing | Once, after listening to `island://event` |
| Web → Rust | `set_regions` | The boxes of the drawn parts that take the pointer | Whenever the boxes change; the first ones also let the window show |
| Web → Rust | `take_keyboard` | Take or give back the keyboard | A text field is pressed, or Esc |
| Web → Rust | `trace_on` | Whether timing marks are wanted | Once, at start-up |
| Web → Rust | `trace` | One timing mark, with the time it was made | At each mark, only while tracing is on |
| Rust → Web | `island://status` | `Status`: presence, the part under the pointer, whether the island has the keyboard, whether it is muted | Whenever it changes |
| Rust → Web | `island://settings` | The settings | When `settings.json` has changed; see [settings.md](settings.md#while-the-app-runs) |
| Rust → Web | `island://timers` | The timers | Whenever they change; before the event that tells of it |
| Rust → Web | `island://weather` | The places and their forecasts | Whenever they change; before the event that tells of it |
| Rust → Web | `island://system` | The same as the command `system` | Every second while the tab is seen, every 3 s for the notch; else when something but the load changes |
| Rust → Web | `island://sound` | The same as the command `sound` | Whenever it changes; before the event that tells of it |
| Rust → Web | `island://sound-level` | How loud the microphone is, from 0 to 1 | Every 50 ms while it is tried |
| Rust → Web | `island://tools` | The same as the command `tools` | Whenever a choice changes |
| Rust → Web | `island://music`, `island://spotify`, `island://youtube` | The same as the commands `music`, `spotify` and `youtube` | Whenever they change |
| Rust → Web | `island://calendar`, `island://google` | The same as the commands `calendar` and `google` | Whenever they change |
| Rust → Web | `island://notes` | The same as the command `notes` | Whenever it changes |
| Rust → Web | `island://files` | `over`, `dropped` or `gone`, with the place in the window's pixels | A file, a picture, a link or a text is carried over the island |
| Rust → Web | `island://shelf` | The same as the command `shelf` | Whenever it changes, and while a file is copied |
| Rust → Web | `island://claude` | The same as the command `claude` | Whenever it changes; before the event that tells of it |
| Rust → Web | `island://claude-history` | The same as the command `claude_history` | After a session was pinned, unpinned, deleted or brought back |
| Rust → Web | `island://github` | The same as the command `github` | Whenever it changes; before the event that tells of it |
| Rust → Web | `island://repos` | The same as the command `repos` | Whenever it changes; before the event that tells of it |
| Rust → Web | `island://tailscale` | The same as the command `tailscale` | Whenever it changes, and while a file is sent; before the event that tells of it |
| Rust → Web | `island://clipboard` | The same as the command `clipboard` | Whenever it changes |
| Rust → Web | `island://search` | The same as the command `search` | Whenever it changes |
| Rust → Web | `island://shortcut` | The name of a tab | That tab's own shortcut is pressed |
| Rust → Web | `island://batteries` | The batteries | Whenever they change |
| Rust → Web | `island://event` | One event from the computer, a timer, the weather, the system, the sound, the calendar or the music | When something changes |
| Rust → Web | `island://seen` | The number of an event (`told`) | The user has gone to the window where it happened |

Events sent before the web side listens are lost. So the web side first listens, then asks:
`status` returns what is true now, and `announce` makes the signals thread read everything again and tell the
trouble that already exists, such as being offline.

### Who decides what

| Question | Decided by |
|---|---|
| Where the window sits, and whether it shows | Rust |
| Whether the island is normal, a thin line, or hidden | Rust, with the `overMaximised` setting and the menu of the tray |
| Whether the pointer is on the island | Rust, against the boxes the web side reported |
| Whether clicks reach the island or the app below | Rust |
| Whether the island opens or closes | Web |
| Which shape is drawn, and how big | Web |
| What happened to the computer | Rust |
| Which event shows, and for how long | Web |
| Whether the island has the keyboard | Rust, when the shortcut is pressed or the web side asks |

### Hovering opens the island

```mermaid
sequenceDiagram
    participant W as Windows
    participant R as Rust (window.rs)
    participant J as Web (useIsland.ts)
    J->>R: set_regions (closed island box)
    loop every 40 ms
        R->>W: where is the pointer?
    end
    R->>R: part_at: pointer is on the island
    R->>R: let clicks reach the window
    R->>J: island://status, pointer = island
    J->>J: wait openDelayMs, then open
    J->>R: set_regions (open island box)
```

When the pointer leaves the boxes, Rust lets clicks through to the app below again and reports
`pointer: null`. The web side closes the island after `CLOSE_DELAY_MS`.

### Sealed lists

The notes, the clipboard and the shelf each keep a list sealed by Windows for this user (DPAPI), with files that belong to it beside it.
`List` in `files.rs` reads and writes all three, so that a list that cannot be read costs neither itself nor its files:

- **Locked by another program, such as a backup.** It is tried again for about a second. If it stays locked, the tab starts empty and
  says so, with a Refresh button ([`Locked`](ui.md#components)). The list is looked at again when the tab opens and when Refresh is
  pressed (`Action::Look`, and `Seen` in the notes), and before a new copy is kept. The notes are looked at whenever the island opens,
  on any tab, because of their reminders (`Island.tsx`). There is no timer for it
  ([decision 047](../planning/decisions.md#047-a-locked-list-is-looked-at-when-its-tab-opens)).
- **The waiting list.** Nothing is written over a locked list. What is added meanwhile goes to `<list>.waiting`, sealed too, so it is
  still there when the app ends. When the list can be read again, in the tab or at the next start, the two become one, and the
  waiting list is removed as soon as the whole is written. If the app ends just before that, they are joined a second time, which
  changes nothing.
- **Joining.** Each tab does it in its own way (`take_in`; `take_in_list` in `notes.rs`). A setting changed since holds; the others are
  those of the list. What was copied from an app the user had skipped goes. The notes stay in the home they had, and one connected
  since counts only if they had none.
- **Broken.** The list, or the waiting list, is moved to `<list>.broken`.
- **Their files.** Each tab deletes files that belong to nothing at the start, but not while `List::is_lost`.
- **Numbers.** Without the list, the numbers in it are not known. New things then count on from `List::first_id`, the seconds since 1970,
  which counting never reaches, so nothing takes the number or the files of something in the list.

### In a plain browser

`npm run dev` runs the web side without Rust. `useStatus` stands in for it: the page's own pointer
events set `pointer`, and `Ctrl+Alt+Space` toggles `keyboard`. The settings are the defaults in
`settings.ts`. Events are sent by hand; see [events.md](events.md).

## Rules

- **The window never changes size.** Opening and closing is only a CSS animation inside it. See
  [window.md](window.md).
- **Rust knows boxes, not shapes.** The web side reports what it draws with `set_regions`; Rust tests the
  pointer against those boxes and nothing else. Outside the window, nothing counts as hit.
- **Windows API calls only in `win32.rs`.** Rules live in Rust files without Windows calls, so they can
  be tested: `geometry.rs`, `visibility.rs`, `on_top.rs`, `keyboard.rs`, `shortcuts.rs`, `settings.rs`, `batteries.rs`, `timers.rs`, `hush.rs`, `weather.rs`, `system.rs`, `apps.rs`, `space.rs`, `sound.rs`, `tools.rs`, `music.rs`, `lyrics.rs`, `playlists.rs`, `spotify.rs`, `youtube.rs`, `sign_in.rs`, `google.rs`, `calendar.rs`, `notes.rs`, `notes_sync.rs`, `clipboard.rs`, `shelf.rs`, `search.rs`, `index.rs`, `formats.rs`, `web.rs`, `tailscale_cli.rs`, `tray.rs`, `menu.rs`, `losses.rs`,
  and `events` in `signals.rs`. `window.rs` ties them to Windows.
- **The island never takes the keyboard by itself.** See [input.md](input.md).
- **Fixed dev port.** Vite serves on port 1430, which `devUrl` in `tauri.conf.json` points to.
- **Fonts are files.** The content security policy allows fonts only as files, so Vite inlines nothing
  (`assetsInlineLimit: 0`).

## Shared with the other side

These exist in both halves and must change together.

| What | Rust | Web |
|---|---|---|
| `Status` | `Status` in `lib.rs` | `Status` in `useStatus.ts` |
| Presence | `Presence` in `visibility.rs` | `Presence` in `shape.ts` |
| Parts and boxes | `Part`, `Region` in `geometry.rs` | `Part`, `Region` in `shape.ts` |
| Settings and their defaults | `Settings` in `settings.rs` | `Settings`, `DEFAULTS` in `settings.ts` |
| Event names | `Event` in `signals.rs`, `timers.rs`, `weather.rs`, `system.rs`, `sound.rs`, `music.rs`, `claude.rs`, `github.rs`, `repos.rs` and `tailscale.rs`, `Told` in `calendar.rs`, `notes.rs` and `shelf.rs` | `Incoming` in `catalogue.ts` |
| Timers and what can be done with them, and their limits | `Timers`, `Action` in `timers.rs` | `Timers`, `Action` in `src/timers/state.ts` |
| Music and its services, what can be done with them, and how many playlists show | `Music`, `Spotify`, `YouTube`, their `Action`s, `Playlist`, `Track`, `LIKED` and `SHOWN` in `music.rs`, `spotify.rs`, `youtube.rs` and `playlists.rs` | The same in `state.ts`, `spotify.ts`, `youtube.ts` and `services.ts` in `src/music/` |
| Weather, what can be done with it, and its limits | `Weather`, `Action`, `WET_CHANCE` and the wind limits in `weather.rs` | `Weather`, `Action` and the same limits in `src/weather/state.ts` |
| The computer's load, its apps, its disk, and what can be done with them | `Shown`, `Action`, `Choices` in `system.rs`, `App` in `apps.rs` | `System`, `Action`, `Choices`, `App` in `src/system/state.ts` |
| The devices of sound, the apps, what can be done with them, and what counts as loud | `Shown`, `Device`, `App`, `Choices`, `Action`, `LOUD` in `sound.rs` | `Sound`, `Device`, `App`, `Choices`, `Action`, `LOUD` in `src/sound/state.ts` |
| The choices of the Tools tab, its codes, and the longest text of one | `Choices`, `Action`, `Code`, `LONGEST` in `tools.rs` | `Choices`, `Action`, `Code` in `src/tools/store.ts`, `LONGEST_CODE` in `src/tabs/tools/read.ts` |
| Calendar, its events and what can be done with them | `Shown`, `Draft`, `Action`, `COMPUTER` in `calendar.rs` | `Calendars`, `Draft`, `Action`, `COMPUTER` in `src/calendar/state.ts` |
| Notes and what can be done with them, and their limits | `Shown`, `Draft`, `TagDraft`, `Action`, `COLOURS`, `LONGEST_TITLE` in `notes.rs` | `Notes`, `NoteDraft`, `NotesAction`, `COLOURS`, `LONGEST_TITLE` in `src/notes/state.ts` |
| What is carried over the island | `FilesOver` in `lib.rs` | `Told` in `src/dropped.ts` |
| Claude Code: its sessions, what runs behind them, what they ask for, the usage and the setup | `Shown`, `Ask`, `Choices`, `Action` in `claude.rs`, `Session`, `Item` in `claude_sessions.rs`, `Past`, `History` in `claude_history.rs`, `Setup` in `claude_setup.rs` | `Claude`, `Request`, `Choices`, `Action`, `Session`, `Item`, `Past`, `History`, `Setup` in `src/claude/state.ts` |
| The shelf and what can be done with it | `Shown`, `Choices`, `Action`, `Refused` in `shelf.rs` | `Shelf`, `Choices`, `Action`, `Refused` in `src/shelf/state.ts` |
| GitHub: the account, the lists, what can be done with them, and why something failed | `Shown`, `Action`, `Ask`, `Problem` in `github.rs`, `Pull`, `Issue`, `Mention`, `Run`, `Repo`, `Broken`, `Scope`, `Fail` in `github_api.rs` | The same names, and `Github`, in `src/github/state.ts` |
| The repos on the computer, what can be done with them, and why something failed | `Shown`, `Detail`, `Action`, `Ask` in `repos.rs`, `Change`, `Branch`, `Why` in `git.rs`, `Script` in `scripts.rs` | `Repos`, `Detail`, `Action`, `Ask`, `Change`, `Branch`, `Why`, `Script` in `src/repos/state.ts` |
| Tailscale: the devices, what can be done with them, and why something failed | `Shown`, `Action`, `Plan` and what they hold in `tailscale.rs`, `Device`, `Account`, `Share`, `Phase`, `Way` in `tailscale_cli.rs`, `Server` in `apps.rs` | `Tailscale`, `Action` and the same names in `src/tailscale/state.ts` |
| Copies and what can be done with them | `Shown`, `Copy`, `Choices`, `Action` in `clipboard.rs` | `Clipboard`, `Copy`, `Choices`, `Action` in `src/clipboard/state.ts` |
| What the Search tab asks the computer | `Shown`, `App`, `Rates`, `Item`, `Results`, `Which`, `Action` in `search.rs` | `Search`, `App`, `Rates`, `Item`, `Results`, `Which`, `SearchAction` in `src/search/state.ts` |
| How well a name fits, and letters without accents | `rank` and `fold` in `index.rs` | `rankOf` in `src/search/rank.ts`, `fold` in `src/fold.ts` |
| Google accounts | `Google`, `Service`, `Action`, `Page` in `google.rs` | `Google`, `Service`, `GoogleAction` in `src/google/state.ts` |
| Batteries | `Batteries`, `Action` in `batteries.rs` | `Batteries`, `Action` in `src/batteries/state.ts` |
| Low battery limit | `Battery::alarm` in `signals.rs` | `LOW` in `src/batteries/state.ts` |
| Critical battery limit | `CRITICAL_BATTERY` in `signals.rs` | `CRITICAL_BATTERY` in `catalogue.ts` |
| Window size | `FRAME_CSS` in `geometry.rs`, `width` and `height` in `tauri.conf.json` | `SIZES` in `shape.ts` must fit inside it |

## Testing

`npm run check` runs everything; a warning counts as an error:

1. `tsc` for the app and `tsc -p tsconfig.test.json` for the tests.
2. `npm test`: the web tests (`src/**/*.test.ts`, with `node --test`).
3. `cargo test --lib`: the Rust tests, in the files without Windows calls.
4. `cargo clippy -- -D warnings`.

Only the real app (`npm run app:dev`) shows the window's behaviour: position, hiding over full screen,
clicks reaching the app below, focus, the shortcut and the tray icon.

### Measuring speed

`python scripts/measure.py` measures how fast the island answers, on the release build
(`npx tauri build --no-bundle`), with no other copy of the app running. It starts the app with
`ISLAND_TRACE` set to a file, then moves the pointer onto the island and away, presses the shortcut and
Esc, and starts the app a few times. Both sides write timing marks into that file: Rust through
`trace::mark`, the web side through `mark` in `trace.ts`, which sends them with the `trace` command. All
marks use the system clock, so the script can compare them with the moment it sent the input.

- A web mark carries the time Rust received it, so the way from the web side to Rust is measured too.
- `markFrame` marks three moments of the frame a change produced: when it begins (`-begin`, the time
  `requestAnimationFrame` gives), when the page has done its part of it (`-painted`, a message posted from
  that callback), and when the next frame begins. The script cannot see the screen.
- `markFrames` gives the gaps between frames for a while after each change, and once at start-up while
  nothing moves.
- With tracing off, `trace_on` returns false once and no mark is sent; the Rust side checks a
  `OnceLock`.
- The script records whether the computer runs on battery: Windows then slows the processor, and every
  step takes about twice as long.

`python scripts/measure_windows.py NAME=EXE [NAME=EXE ...]` compares builds by how they follow other
windows: how soon the island hides for a full-screen window and shows again, and the Rust process's CPU at
rest and while the pointer moves. It opens its own test window, and refuses to start while another
full-screen window hides the island.

## Known gaps

- The island follows only the main monitor; see [window.md](window.md).
- The side island does not show the camera; see [island.md](island.md).
- The settings cannot be changed from the app; see [settings.md](settings.md).
- Shortcut gaps; see [input.md](input.md).
