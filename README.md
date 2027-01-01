<picture><source media="(prefers-color-scheme: dark)" srcset="assets/figma/opening-dark.svg"><img src="assets/figma/opening-light.svg" width="100%" alt="Knoll: a bar at the top of Windows 11 that opens when you point at it"></picture>

**Small until you need it.** Knoll sits at the top centre of the screen. At rest it is a small notch with the time and the date. Point at it and it opens; move away and it closes. The interface is React, and Rust (Tauri 2) manages the window.

<p><a href="docs/README.md"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/brand/docs-dark.svg"><img src="assets/brand/docs-light.svg" height="44" alt="Documentation"></picture></a><a href="docs/planning/tasks.md"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/brand/tasks-dark.svg"><img src="assets/brand/tasks-light.svg" height="44" alt="Open work"></picture></a><a href="docs/design/design-language.md"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/brand/design-dark.svg"><img src="assets/brand/design-light.svg" height="44" alt="Design"></picture></a></p>

> [!NOTE]
> This is early work. The island itself runs today, and there is no release to download yet. Home, Music, Calendar, Timer, Notes, Clipboard, Shelf, GitHub, Weather, System, Sound, Tools, Search and Claude Code work; the other tabs are designed but not built.

## What works today

<picture><source media="(prefers-color-scheme: dark)" srcset="assets/figma/events-dark.svg"><img src="assets/figma/events-light.svg" width="100%" alt="The closed island: time and date at rest, a low battery, Caps Lock, and a count of missed events"></picture>

- **The island.** It opens on hover or with `Ctrl+Alt+Space`. Clicks beside it go to the app below.
- **Tabs.** Home, Music, Calendar, Timer, Notes, Clipboard, Shelf, GitHub, Weather, System, Sound, Tools, Search and Claude Code.
- **Events.** Battery low, charging, internet lost and back, Caps Lock and Num Lock show for a moment.
- **Missed events.** What came while the island was hidden waits in a list.
- **Out of the way.** It hides when an app is full screen, and becomes a thin line over a maximised window.
- **Quiet hours.** Only important events show between the hours you choose.
- **Turkish and English.** It follows the language of Windows.

## What comes next

Every tab is drawn in Figma before it is built. These are four of the 25; the pictures are the designs, in Turkish.

<p><a href="docs/tabs/music.md"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/figma/tab-music-dark.svg"><img src="assets/figma/tab-music-light.svg" width="50%" alt="Music: player, lyrics, queue and playlists"></picture></a><a href="docs/tabs/github.md"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/figma/tab-github-dark.svg"><img src="assets/figma/tab-github-light.svg" width="50%" alt="GitHub: reviews, issues and runs waiting for you"></picture></a></p>
<p><a href="docs/tabs/ssh.md"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/figma/tab-ssh-dark.svg"><img src="assets/figma/tab-ssh-light.svg" width="50%" alt="SSH: your servers, through ssh-control"></picture></a><a href="docs/tabs/claude-code.md"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/figma/tab-claude-dark.svg"><img src="assets/figma/tab-claude-light.svg" width="50%" alt="Claude Code: answer a permission request in place"></picture></a></p>

The rest are in [`docs/tabs/`](docs/tabs/), one document for each.

## Run it

You need Windows 11, Node.js, and Rust with the C++ build tools of Visual Studio.

```powershell
npm install
npm run app:dev      # the app; interface changes show at once
npm run app:build    # installer: src-tauri/target/release/bundle/nsis
```

If you used it while it was called Dinamic Island, quit the old one first. The first start copies your settings, notes and sign-ins; the old ones stay as a backup.

To quit while it runs, right-click the tray icon and choose **Quit**.

## Keyboard

| Key | What it does |
|---|---|
| `Ctrl+Alt+Space` | Opens and closes the island. Works from any app |
| `Ctrl+Alt+P` | Opens the island on the Clipboard tab. Works from any app |
| `Ctrl+Alt+F` | Opens the island on the Search tab. Works from any app |
| `Ctrl+Alt+M` | Turns the microphone off and on in every app. Works from any app |
| `←` `→` `Home` `End` | Switch tabs in the tab bar |
| `Tab` | Moves into the content |
| `Ctrl+Tab`, `Ctrl+Shift+Tab` | Next or previous tab, from anywhere |
| `Esc` | Closes and returns to the previous window |

While the keyboard is on the island, it stays open even if the pointer leaves. Unfinished text is not cleared when the island closes.

## Settings

Until the settings screen arrives, settings are changed in `%APPDATA%\com.knoll.desktop\settings.json`. A change takes effect as soon as the file is saved. If the file cannot be read at start-up, it is kept as `settings.broken.json` and the default settings are used.

| Setting | Values |
|---|---|
| `language` | `system` follows Windows; `tr` or `en` chooses one |
| `openDelayMs` | How long the pointer must rest before the island opens, in milliseconds |
| `overMaximised` | Over a maximised window: `line` thin line, `notch` notch, `hidden` hidden |
| `showDate` | Date on the closed island: `true` or `false` |
| `hour12` | A clock of 12 hours instead of 24: `true` or `false` |
| `quiet` | Quiet hours: `on`, `from`, `to`. Only important events show |
| `shortcuts` | `open`: the shortcut that opens the island, for example `Ctrl+Alt+Space`. `clipboard`: the one that opens the Clipboard tab, `Ctrl+Alt+P`. `search`: the one that opens the Search tab, `Ctrl+Alt+F`. `microphone`: the one that turns the microphone off and on, `Ctrl+Alt+M`. Left empty, there is no shortcut. Does not work if another app uses it |
| `eventsOff` | Events turned off, by their names in [events.md](docs/systems/events.md#3-the-rules-of-each-kind), such as `caps-lock` or `claude-done`; `github-running` is a run on GitHub in the notch, and `claude-running` is the number of Claude Code sessions in the notch |
| `eventsOnlyMissed` | Events that show no capsule and only go to the missed list, by the same names, such as `claude-stopped` |

## Development

```powershell
npm run dev          # interface only, in the browser: http://localhost:1430
npm test             # interface tests
cargo test --manifest-path src-tauri/Cargo.toml
npm run check        # everything: types, all tests, clippy
python scripts/measure.py   # how fast the island answers, on the release build
python scripts/measure_windows.py before=OLD.exe after=NEW.exe   # how builds follow other windows
```

<details>
<summary>Where things are</summary>

| Place | Role |
|---|---|
| `src-tauri/src/lib.rs` | Start-up, the commands the web side calls |
| `src-tauri/src/tray.rs`, `src-tauri/src/menu.rs` | The icon beside the clock, and the window of its menu |
| `src-tauri/src/window.rs` | The window's position, visibility, and where clicks and the keyboard go |
| `src-tauri/src/on_top.rs` | When the island goes back above another always-on-top window |
| `src-tauri/src/visibility.rs` | Hiding rules: hidden when the front window is full screen, a thin line over a maximised window |
| `src-tauri/src/win32.rs` | Reads the pointer and the open windows from Windows |
| `src-tauri/src/keyboard.rs` | When typing goes to the island |
| `src-tauri/src/shortcuts.rs` | Reads the shortcuts in the settings |
| `src-tauri/src/signals.rs` | Produces events when the battery, internet, Caps Lock or Num Lock change |
| `src-tauri/src/settings.rs` | Reads, writes and backs up the settings file |
| `src-tauri/src/texts.rs` | The tray's text in the chosen language |
| `src/island/` | The island's sizes, opening and closing, drawing |
| `src/menu/` | The page of the tray icon's menu |
| `src/events/` | Events: their rules, order, the capsule, the trace in the notch, missed events |
| `src/tabs/` | Tabs, each in its own folder |
| `src/i18n/` | The interface texts, one file per language |
| `src/ui/` | Parts shared by the tabs: icon, button, list row |
| `src/assets/` | The theme and every style sheet: colours, sizes, text, motion, fonts, icons |
| `assets/` | Images for this page and exports from Figma; not used by the app |

The window has a fixed size (840×340); the open island, its shadow and the side island fit inside it. What grows and shrinks is the island drawn inside.
Rust follows the pointer and lets clicks outside the island through to the app below.
The window takes focus only on the shortcut or when a text field is pressed, and gives it back to the previous window when it closes.

</details>

### Adding an event

1. In `src/events/catalogue.ts`, add its kind, duration and order.
2. In `src/events/describe.ts`, add its icon and text. The text itself goes into every file in `src/i18n/`.
3. Send it from Rust with `island://event`.

To try one while developing, in the console:
`dispatchEvent(new CustomEvent("island", { detail: { kind: "offline" } }))`

### Adding a tab

1. Make a folder in `src/tabs/` with its panel, and its style sheet in `src/assets/styles/tabs/`.
2. Add its title and texts to every file in `src/i18n/`.
3. Add a line to the `TABS` list in `src/tabs/index.ts`.
