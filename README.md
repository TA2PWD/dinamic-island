# Dinamic Island

A bar for Windows 11 that sits at the top centre of the screen and opens when the pointer hovers over it.
The interface is React, window management is Rust (Tauri 2).

## Commands

```powershell
npm install
npm run app:dev      # the app; interface changes show at once
npm run dev          # interface only, in the browser: http://localhost:1430
npm test             # interface tests
cargo test --manifest-path src-tauri/Cargo.toml
npm run check        # everything: types, all tests, clippy
npm run app:build    # installer: src-tauri/target/release/bundle/nsis
python scripts/measure.py   # how fast the island answers, on the release build
python scripts/measure_windows.py before=OLD.exe after=NEW.exe   # how builds follow other windows
```

To quit while it runs, right-click the tray icon and choose **Quit**.

## Structure

| Place | Role |
|---|---|
| `src-tauri/src/lib.rs` | Start-up, the commands the web side calls, the tray icon |
| `src-tauri/src/window.rs` | The window's position, visibility, and where clicks and the keyboard go |
| `src-tauri/src/on_top.rs` | When the island goes back above another always-on-top window |
| `src-tauri/src/visibility.rs` | Hiding rules: hidden when the front window is full screen, a thin line over a maximised window |
| `src-tauri/src/win32.rs` | Reads the pointer and the open windows from Windows |
| `src-tauri/src/keyboard.rs` | When typing goes to the island |
| `src-tauri/src/shortcuts.rs` | Reads the shortcuts in the settings |
| `src-tauri/src/signals.rs` | Produces events when the battery, internet, Caps Lock or Num Lock change |
| `src-tauri/src/settings.rs` | Reads, writes and backs up the settings file |
| `src/island/` | The island's sizes, opening and closing, drawing |
| `src/events/` | Events: their rules, order, the capsule, the trace in the notch, missed events |
| `src/tabs/` | Tabs, each in its own folder |
| `src/ui/` | Parts shared by the tabs: icon, button, list row |
| `src/assets/` | The theme and every style sheet: colours, sizes, text, motion, fonts, icons |
| `assets/` | Images for this page and exports from Figma; not used by the app |

The window has a fixed size (840×340); the open island, its shadow and the side island fit inside it. What grows and shrinks is the island drawn inside.
Rust follows the pointer and lets clicks outside the island through to the app below.
The window takes focus only on the shortcut or when a text field is pressed, and gives it back to the previous window when it closes.

## Keyboard

| Key | What it does |
|---|---|
| `Ctrl+Alt+Space` | Opens and closes the island. Works from any app |
| `←` `→` `Home` `End` | Switch tabs in the tab bar |
| `Tab` | Moves into the content |
| `Ctrl+Tab`, `Ctrl+Shift+Tab` | Next or previous tab, from anywhere |
| `Esc` | Closes and returns to the previous window |

While the keyboard is on the island, it stays open even if the pointer leaves. Unfinished text is not cleared when the island closes.

## Settings

Until the settings screen arrives, settings are changed in
`%APPDATA%\com.dinamicisland.desktop\settings.json`. The app reads the file at start-up. A file that
cannot be read is kept as `settings.broken.json` and the default settings are used.

| Setting | Values |
|---|---|
| `openDelayMs` | How long the pointer must rest before the island opens, in milliseconds |
| `overMaximised` | Over a maximised window: `line` thin line, `notch` notch, `hidden` hidden |
| `showDate` | Date on the closed island: `true` or `false` |
| `quiet` | Quiet hours: `on`, `from`, `to`. Only important events show |
| `shortcuts` | `open`: the shortcut that opens the island, for example `Ctrl+Alt+Space`. Left empty, there is no shortcut. Does not work if another app uses it |
| `eventsOff` | Events turned off: `offline`, `online`, `battery-low`, `charging`, `caps-lock`, `num-lock` |

## Adding an event

1. In `src/events/catalogue.ts`, add its kind, duration and order.
2. In `src/events/describe.ts`, add its icon and text.
3. Send it from Rust with `island://event`.

To try one while developing, in the console:
`dispatchEvent(new CustomEvent("island", { detail: { kind: "offline" } }))`

## Adding a tab

1. Copy the `src/tabs/example` folder.
2. Add a line to the `TABS` list in `src/tabs/index.ts`.
