# Search

Search finds apps, files, notes, clipboard copies and calendar events from one field. It also does sums
and conversions, and runs commands. A shortcut opens it from anywhere.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Open an app or a file with a few letters and Enter.
- Find a note, a copy or an event without opening its tab.
- Answer a short question in place: a sum, a currency, a unit.
- Do small jobs from the field: start a timer, add a note, mute the sound.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Search, `54:757`.
- **Tab icon:** a magnifier; it fills when selected. See the Tab icons page (`135:1670`), number 7.

## Screens

### Empty

- The search field with the hint "Search, calculate or type a command". On the right of the field, five
  filter icons: apps, files, notes, clipboard and calendar. With none selected, every kind is searched.
- The eight most opened apps as tiles, each with its icon and name.
- Under them, "Recently opened": three files or folders, each with its folder.
- The tab opens from anywhere with a shortcut, such as `Ctrl+Alt+F`.

### Typing

- The best result is a large card on the left. Enter opens it.
- The other results are rows on the right, each with its kind written at the end (Folder, Note,
  Calendar, Internet). The arrow keys move between them.
- The typed letters are highlighted in each result.
- The last row is always a web search for what was typed; it opens in the browser.

### Answers and commands

When the text is a question or a command, its answer becomes the best result, and Enter applies it.

| Typed | Best result | Buttons |
|---|---|---|
| A sum, such as `240*18` | The sum and its result | Copy, Paste. Enter pastes where the user was last typing |
| A currency, such as "50 dollars" | The amount in lira, the rate and the time of the rate | Copy, Paste. The rate comes from the internet |
| A unit, such as "12 inches" | The converted value and the kind (length, weight, temperature and the like) | Copy, Paste |
| A timer, such as "25 min focus" | A timer card that says it starts now | Start. It starts without going to the Timer tab |
| A note, such as "tomorrow at 9 pick up the parcel" | A note card with its time | Add. The time and tag are read as in the Notes tab. Another row adds it as a calendar event |
| A computer command, such as "mute" | The command and the current state, such as the volume | One button that runs it, such as Mute. Commands cover volume, brightness, lock, sleep and the like. A row opens the matching Windows setting |

### Buttons by kind

The best result's buttons depend on its kind.

| Kind | Buttons |
|---|---|
| File | Show in folder, Open |
| App | Run as administrator, Open. Windows still asks for approval when running as administrator |
| Note | Open, Done. The note can be marked done without opening it |
| Calendar event | Open in calendar, and Join when the event has a meeting link |
| Clipboard copy | Without formatting, Paste. It pastes where the user was last typing |

### Filter and no results

| State | What shows |
|---|---|
| One kind only | Clicking a filter icon limits the search to that kind; Tab also moves between them. Clicking the same icon again returns to all |
| No results | "Not found on your computer", with two buttons: Add as note and Search the web. What was typed is not lost |

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Search Field` | Empty; typed |
| `Search Filter` | All, apps, files, notes, clipboard or calendar selected |
| `Result Row` | File, folder, app, note, calendar, clipboard, setting or internet; normal and selected. The selected row shows "Enter" |
| `Top Result` | File, app, note, calendar, clipboard, command or answer |
| `App Tile` | Six colours. The real app icon will replace it |

With them is the tab's app icon.

## Data

| Searches | From |
|---|---|
| Apps | The computer's installed apps, and how often each is opened |
| Files and folders | The computer, with the recently opened ones |
| Notes | Notes |
| Copies | Clipboard |
| Events | Calendar |
| Windows settings | The computer |
| Currency rates | The internet |

## Actions

- Open an app, also as administrator; open a file or show it in its folder.
- Open a note or mark it done; open an event or join its meeting.
- Paste a copy, with or without formatting.
- Copy or paste an answer.
- Start a timer, add a note or an event.
- Run a computer command: volume, brightness, lock, sleep and the like.
- Search the web for what was typed.

## Events

The tab produces no events of its own on the Closed island page.

## Settings

Nothing for Search is drawn on the Settings page (`146:1589`) yet.

## Open questions

- How files and apps are found on Windows: the Windows search index, a scan of our own, or both. Which
  folders are included.
- Where the currency rates come from, and how often they are read.
- Translation: the page's heading names it, but no scene shows it.
- The default shortcut, and whether it is set on the Settings page.
- How the result is ranked when several kinds match.
- Which computer commands exist, and which of them ask before they run, such as sleep.
- How the tab reads other tabs' data (notes, copies, events) without importing from them; see
  [tab-framework.md](../systems/tab-framework.md).
- The tab's folder name in `src/tabs/`.
