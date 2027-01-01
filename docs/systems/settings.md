# Settings

The user's settings live in one JSON file that Rust owns. A change to it is taken up at once; there is no
settings screen yet, so the user edits the file by hand. This document covers where the file is, how it
is read and written safely, and what each setting is used for. How a user changes settings is in
[user/settings.md](../user/settings.md).

## Purpose

- Keep the user's choices in a file they can find and edit.
- Never lose them: a broken file is set aside, not overwritten, and every write keeps the previous file.
- Give both halves the same settings, with a default for anything missing.

## Files

| File | Role |
|---|---|
| [`src-tauri/src/settings.rs`](../../src-tauri/src/settings.rs) | `Settings` and its defaults; `load`, `reload` and `save` |
| [`src-tauri/src/lib.rs`](../../src-tauri/src/lib.rs) | Loads the file at start-up; `settings_changed`; the `settings` command |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `follow_folder` tells when the folder changes |
| [`src-tauri/src/old_name.rs`](../../src-tauri/src/old_name.rs) | The move from the old name of the app |
| [`src/settings.ts`](../../src/settings.ts) | `Settings` on the web side, `DEFAULTS`, `loadSettings`, `useLiveSettings`, `useSettings` for the tabs, `isQuiet` |
| [`src/main.tsx`](../../src/main.tsx) | Loads the settings before drawing the island |

## How it works

### The file

The file is `settings.json` in the app's config folder, which Tauri gives as `app_config_dir`:
`%APPDATA%\com.knoll.desktop\` on Windows. The last part is the `identifier` in `tauri.conf.json`.

| File | What it is |
|---|---|
| `settings.json` | The settings |
| `settings.backup.json` | The previous `settings.json`, kept by every write |
| `settings.broken.json` | A `settings.json` that could not be read, set aside |
| `settings.json.new` | Exists only for a moment during a write |

### Reading

At start-up, `run()` in `lib.rs` calls `load`, which handles every case:

| The file | Result |
|---|---|
| Does not exist | The defaults, written to a new file so the user can find and edit it |
| Cannot be opened, for example locked | The defaults; the file is left alone |
| Is not valid JSON, or a value has the wrong type | Renamed to `settings.broken.json`; the defaults are used |
| Lacks some settings | Each missing one takes its default, inside nested objects too |
| Has settings the app does not know | They are ignored |
| Begins with a byte order mark | It is skipped; some editors write one |

The web side asks for the result with the `settings` command, in `loadSettings` before it draws
the island. In a plain browser (`npm run dev`) there is no Rust side, and `DEFAULTS` in `settings.ts`
is used.

### The move from Dinamic Island

The app was called Dinamic Island until 2026-12-29, and its folders and sign-ins had that name. `old_name::bring_over` runs before
anything else of the app, as Tauri makes the window's own folder at once. It works only while the new folder is missing and the old one is there:

| What | From | To |
|---|---|---|
| Settings | `%APPDATA%\com.dinamicisland.desktop` | `%APPDATA%\com.knoll.desktop` |
| What the tabs keep | `%LOCALAPPDATA%\com.dinamicisland.desktop` | `%LOCALAPPDATA%\com.knoll.desktop` |
| Sign-ins, in Windows Credential Manager | `Dinamic Island/…` | `Knoll/…` |

- **Everything is copied; the old ones stay as a backup.** The app never deletes the old folders. Signing out also deletes the old copy of that sign-in.
- **Nothing is half done.** A folder is copied under another name (`com.knoll.desktop.half`) and gets its own when all of it is there. A start that was cut off begins again.
- **Nothing new is written over.** Once the new folder is there, the old one is not looked at again, so what the old app writes later does not come over.
- **The old app must be closed.** While it runs, a window of Windows asks to close it and try again. The same window tells when the copy failed, such as on a full disk. The app does not start until then.
- **Left out:** the page's own folder (`EBWebView`), which holds nothing of the user's, and the caches in the session of YouTube Music.

Things outside these folders follow by themselves:

| What | When |
|---|---|
| Starting with the computer | An installed copy takes the old entry out at every start, and keeps "turned off" in Windows as it was |
| The settings of Claude Code | An installed copy renews entries that name `dinamic-island.exe` as it starts, after a backup |
| The folder in Drive | Gets the new name at the next sync, if it still has the one the island gave it |
| The Notes calendar and stashes | Those with the old mark are still known |
| The installed old app | The installer removes it; see [installer.md](installer.md#the-old-name) |

### While the app runs

Windows tells when something in the folder changes. `settings_changed` then reads the file again with `reload`,
and if the settings are different, it keeps them, wakes the tray and sends them to the web side as
`island://settings`. `App` hands them to the island and the tabs. Every setting takes effect at once, the
shortcuts included.

A file that cannot be read now is left where it is, and the settings stay as they were: an editor may still be
writing it. Only the next start sets a broken file aside.

### Writing

`save` writes in three steps, so a crash cannot leave half a file behind:

1. Copy the current `settings.json` to `settings.backup.json`.
2. Write the new settings to `settings.json.new`.
3. Rename `settings.json.new` to `settings.json`, replacing it in one step.

The last two are `replace` in [`files.rs`](../../src-tauri/src/files.rs), which the files of the timers, the weather, the music, Spotify, YouTube Music, Google and the calendar use too.

`save` runs when the file does not exist yet, when a shortcut is changed in the island (`change_shortcut`), when `quiet.whileFocusing` is turned in the Timer tab (`quiet_while_focusing`), when the way of an event is chosen (`turn_event`, for the Settings tab), and when starting with the computer is turned on or off
in the menu of the [tray](tray.md). `settings_changed` then takes the change up like one made by hand.

### The settings

The file uses camelCase names; Rust maps them to snake_case. The defaults are in `Settings::default()`
in `settings.rs` and `DEFAULTS` in `settings.ts`.

| Setting | Type | Used by | What it does |
|---|---|---|---|
| `language` | `system` or a language's code, like `tr` | Web, `chooseLanguage` | The language of the island; `system` follows Windows; see [language.md](language.md) |
| `openDelayMs` | Number | Web, `useIsland` | How long the pointer rests on the closed island before it opens; see [island.md](island.md) |
| `overMaximised` | `line`, `notch` or `hidden` | Rust, `as_wanted` | What the island becomes over a maximised window; see [window.md](window.md) |
| `showDate` | `true` or `false` | Web, `Island` | The date beside the time in the notch |
| `hour12` | `true` or `false` | Web, `clockTime` | A clock of 12 hours instead of 24 |
| `quiet` | `{ on, from, to, whileFocusing }` | Web, `isQuiet` | Quiet hours, as `"22:00"`; only important events show; see [events.md](events.md). `whileFocusing` makes a running focus round quiet too, even with `on` off; the [Timer tab](../tabs/timer.md#the-settings-screen) turns it |
| `eventsOff` | List of event kinds | Web, the event queue; Rust, for the sound of Claude Code | Events turned off; see [events.md](events.md#7-turned-off-events) |
| `eventsOnlyMissed` | List of event kinds | The same | Events that make no capsule and only go to the missed list |
| `shortcuts` | `{ open, clipboard, search, microphone }` | Rust, the shortcut thread | The shortcuts that open the island, its Clipboard tab and its Search tab, and turn the microphone off and on, as `"Ctrl+Alt+Space"`; empty for none; see [input.md](input.md) |
| `startWithWindows` | `true` or `false` | Rust, `tray::keep_start` | Windows starts the app when the user signs in; only an installed copy. See [tray.md](tray.md#starting-with-the-computer) |

Quiet hours start at `from` and end just before `to`. When `from` is later than `to`, they run past
midnight: `22:00` to `08:00` is the night.

## Adding a setting

1. In `settings.rs`, add the field to `Settings` (or a nested struct) and its value to `Default`.
2. In `settings.ts`, add the same field, in camelCase, to `Settings` and `DEFAULTS`.
3. Check that a file without the new setting still loads, and takes the default.
4. Describe it for users in [user/settings.md](../user/settings.md).

## Rules

- **Rust owns the file.** The web side only reads what Rust loaded; it never touches the file.
- **A broken file is set aside, never overwritten.** The user's edits stay in `settings.broken.json`, so
  they can be fixed instead of typed again.
- **A locked file is left alone.** It may only be busy for a moment; replacing it with the defaults would
  lose the user's settings.
- **Every write keeps the previous file**, and replaces the file in one step.
- **A missing setting is not an error.** Older files keep working when a setting is added.

## Shared with the other side

| What | Rust | Web |
|---|---|---|
| Every setting and its default | `Settings`, `Quiet`, `Shortcuts`, `OverMaximised` and their `Default` in `settings.rs` | `Settings` and `DEFAULTS` in `settings.ts` |

The defaults are written twice. They must stay the same, or the app behaves differently in a plain
browser than in the real app.

## Testing

- `settings.rs`: the first start writes the defaults; what is saved is loaded and the old file is backed
  up; a missing setting takes its default, with a byte order mark in front; a broken file is set aside, but a
  half-written one is left alone while the app runs.
- `settings.test.ts`: quiet hours within a day and past midnight, and during a focus round.

## Known gaps

- There is no settings screen: apart from the shortcuts of the Clipboard and Search tabs, the user edits the file by hand.
- A mistake made in the file while the app runs is not told to the user.
- One wrong value sets the whole file aside, and every other setting goes back to its default until the
  user fixes it.
- A quiet hour that cannot be read as a time, such as `"ten"`, silently turns quiet hours off.
- An unknown name in `eventsOff` or `eventsOnlyMissed` is ignored without a word.
