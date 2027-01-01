# Search

Search finds apps, files, notes, clipboard copies and calendar events from one field. It also does sums
and conversions, and runs commands. A shortcut opens it from anywhere.

The plan was agreed with the user on 2026-12-30.

## Purpose

- Open an app or a file with a few letters and Enter.
- Find a note, a copy or an event without opening its tab.
- Answer a short question in place: a sum, a currency, a unit.
- Do small jobs from the field: start a timer, add a note, mute the sound.

## Status

Built, with its [motion](#motion). How it was tried is under [Tried](#tried).

| File | What it does |
|---|---|
| [`src-tauri/src/index.rs`](../../src-tauri/src/index.rs) | The names of the files: what is left out, reading the disk, finding, packing for the disk |
| [`src-tauri/src/search.rs`](../../src-tauri/src/search.rs) | The apps, what was opened last and how often, the rates, the small jobs; keeps the index up to date |
| [`src/search/`](../../src/search/) | Reading a text (`answer.ts` asks `sums.ts`, `units.ts`, `money.ts`, `timer.ts` and `commands.ts`), what fits it and in which order (`rank.ts`), the texts of times (`text.ts`) |
| [`src/tabs/search/`](../../src/tabs/search/) | The tab. `shown.ts` makes one kind of thing out of everything found, with its texts and what Enter does; `list.ts` puts them in order; `useResults.ts` asks Rust; `Rows.tsx`, `Ground.tsx`, `FieldWords.tsx` (what the empty field says) and `moves.ts` (the hop of an icon) hold what moves, and [`Digits`](../systems/ui.md#components) the answer |
| [`src/assets/styles/tabs/search.css`](../../src/assets/styles/tabs/search.css) | Its styles |

The notes, the copies and the events are read from where they are kept for every tab (`src/notes/`, `src/clipboard/`, `src/calendar/`), so nothing is
imported from another tab.

## Figma

- **Page:** Search, `54:757`.
- **Tab icon:** a magnifier; it fills when selected. See the Tab icons page (`135:1670`), number 7.

## Screens

### Empty

- The search field with the hint "Search, calculate or type a command". On the right of the field, five
  filter icons: apps, files, notes, clipboard and calendar. With none selected, every kind is searched.
- The eight most opened apps as tiles, each with its icon and name. As long as the island opened fewer, those with an open window fill the places.
- Under them, "Recently opened": three files or folders, each with its folder.
- The tab opens from anywhere with a shortcut, `Ctrl+Alt+F` at first. It stands on the right of "Recently opened"; pressing it opens the shared
  screen that changes a shortcut, drawn on the Settings page (`152:2689`).

### Typing

- The best result is a large card on the left. Enter opens it.
- The other results are rows on the right, each with its kind written at the end (Folder, Note,
  Calendar, Internet). The arrow keys move between them.
- The typed letters are highlighted in each result.
- The last row is always a web search for what was typed; it opens Google in the browser.
- The card and at most four rows, one of each kind before a second of the same.
- What was found stays until what fits the next letter is there. An Enter pressed in between waits for that.

### Keys

| Key | What it does |
|---|---|
| A letter, anywhere in the tab | Goes into the field |
| `↑` `↓` | Another result; in the empty screen the apps and files, where `←` `→` move too |
| `Enter`, `Ctrl+Enter` | The light button of the chosen result; its other button. A row says it under the pointer |
| `Tab` | The next filter; `Shift+Tab` leaves the field |

After something is done the field is empty again. For what cannot be seen, such as a note that was added, it says so for 5 s in place of the hint.

### Answers and commands

When the text is a question or a command, its answer becomes the best result, and Enter applies it.

| Typed | Best result | Buttons |
|---|---|---|
| A sum, such as `240*18` | The sum and its result | Copy, Paste. Enter pastes where the user was last typing |
| A currency, such as "50 dollars" | The amount in lira, the rate and its day | Copy, Paste. The rate comes from the internet |
| A unit, such as "12 inches" | The converted value and the kind (length, weight, temperature and the like) | Copy, Paste |
| A timer, such as "25 min focus" | A timer card that says it starts now | Start. It starts without going to the Timer tab |
| A note, such as "tomorrow at 9 pick up the parcel" | A note card with its time. An app or a file of that name goes before it | Add. The time and tag are read as in the Notes tab. Another row adds it as a calendar event |
| A computer command, such as "mute" | The command and the current state, such as the volume | One button that runs it, such as Mute. Commands cover volume, brightness, lock, sleep and the like. A row opens the matching Windows setting |

- What is copied and pasted is what the card shows, such as "2.000,00 TL".
- The brightness is that of a laptop's own screen. Without one the card says so and has no button.
- With three timers, or a second focus round, the card says so and has no button. A focus of the length set in the Timer tab starts its rounds.
- An event added this way reminds 10 minutes before, as in the form of the Calendar tab.

### Buttons by kind

The best result's buttons depend on its kind; Enter presses the last one. In a row, where the buttons cannot be seen, Enter opens a note instead of ticking it, and
shows a meeting in the calendar until 10 minutes before it.

| Kind | Buttons |
|---|---|
| File | Show in folder, Open |
| App | Run as administrator, Open. Windows still asks for approval when running as administrator |
| Note | Open, Done (the light one). The note can be marked done without opening it |
| Calendar event | Open in calendar, and Join when the event has a meeting link |
| Clipboard copy | Without formatting, Paste. It pastes where the user was last typing |

### Filter and no results

| State | What shows |
|---|---|
| One kind only | Clicking a filter icon limits the search to that kind; Tab also moves between them. Clicking the same icon again returns to all |
| No results | "Not found on your computer", with two buttons: Add as note and Search the web. What was typed is not lost |

### The question and the first reading

Drawn on 2026-12-30, in the section "Soru ve ilk okuma" (`545:22393`).

| State | What shows |
|---|---|
| Before shutting down | The best result becomes the question: "Shut down?", what may be lost, Cancel and a red Shut down. Sleep and restart ask in the same way, under their own names |
| Files read for the first time | A row above the web search says so, with how many files are read. Those can be found already. The row goes when the reading is over |

As in the question of the [tray](../systems/tray.md#before-the-app-closes), Cancel has the keyboard first, and a yes within the first 0.4 s is not taken, so that
a second Enter does not shut the computer down.

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Search Field` | Empty; typed |
| `Search Filter` | All, apps, files, notes, clipboard or calendar selected |
| `Result Row` | File, folder, app, note, calendar, clipboard, setting or internet; normal and selected. The selected row shows "Enter" |
| `Top Result` | File, app, note, calendar, clipboard, command, answer or question |
| `App Tile` | Six colours, for an app without an icon of its own. A real icon stands there without the tile behind it, as in the card and the rows |

With them is the tab's app icon.

## Data

| Searches | From |
|---|---|
| Apps | The apps in the Start menu, and how often each is opened from the island, counted on this computer only |
| Files and folders | [An index of the island's own](#the-index-of-files), with the recently opened ones |
| Notes | Notes |
| Copies | Clipboard |
| Events | Calendar |
| Windows settings | The pages in `SETTINGS` (`commands.ts`), by their name and by other words for them |
| Currency rates | [Frankfurter](https://frankfurter.dev), once a day, without an account. Without internet the last rate shows, with its date |

### The index of files

The island keeps its own list of file and folder names; the search of Windows is not used
([decision 065](../planning/decisions.md#065-search-keeps-its-own-index-of-files)).

- The disk is read whole once, in the background. Afterwards Windows tells what changed, so the disk is not read again and again.
- The list is kept on the disk. At the start it is used at once, and a short reading in the background finds what changed while the island was closed.
- Left out: `Windows`, `ProgramData`, `AppData`, `node_modules`, `.git`, `target`, the Recycle Bin and folders that start with a dot.
- Also left out: hidden files and folders, links, and folders of a cloud service that are not on the disk yet; those are found, but not what is in them.
- Only names are searched, not what is in the files. No administrator is needed.
- The user's own folders are also found by the name Windows shows, such as "İndirilenler" for `Downloads`; apps also by the name of their program and by
  their initials, such as "vs code".
- It takes about 5 MB of memory and on the disk for 170 thousand names. It is saved every half hour.
- When so much changed that Windows could not tell it all, the disk is read again behind everything else, at most every 10 minutes.

What is kept, in the app's local folder and sealed for this user of Windows: `search-files.dat` with the names, and `search.dat` with what was opened from the
island and how often, and the last rates.

### The order of the results

1. The answer, when the text is a sum, a conversion or a command.
2. The name itself, then what starts with the typed text, then what has every typed word at the start of a word, then what only contains it. Between equals,
   what is opened more often comes first.
3. The web search, always last. With a filter there is none.

Capitals and accents do not matter: "kadikoy" finds "Kadıköy".

## Actions

- Open an app, also as administrator; open a file or show it in its folder.
- Open a note or mark it done; open an event or join its meeting.
- Paste a copy, with or without formatting.
- Copy or paste an answer.
- Start a timer, add a note or an event.
- Run a computer command. Volume, brightness and lock run at once; sleep, restart and shut down ask first.
- Search the web for what was typed.

What goes to the internet: the typed text only when the web search is chosen, and the question for the rates, which says nothing about the user.

## Events

The tab produces no events of its own on the Closed island page.

## Settings

The shortcut is the only one: `Ctrl+Alt+F`, changed from the [empty screen](#empty) as well as from the shortcuts of the Settings page (`146:1589`).

## Motion

Chosen by the user on 2026-12-30 and 2027-01-01 and drawn first: fourteen scenes with their timings, in the "Geçişler" section of the page (`562:1633`).

- **While typing**, the rows that still fit glide to their new places in 160 ms. Those that no longer fit fade out, and new ones fade in. When another
  result is the best one, the card stays and only what is in it fades, so that everything is over at once.
- **The first letter:** the apps fade out in 90 ms, then the card and the rows come from 8 px below. Once the field is empty they sink back.
- **What is chosen:** one background glides in 140 ms from row to row, and another from filter to filter. The card has none, so from the card, and from
  no filter, it does not glide but fades in where it is needed.
- **An answer that changes** renews only the letters that are others, counted from the left: the old one leaves upwards and the new one comes from below in
  180 ms. A number that needs another size fades in as a whole.
- A movement that is not over when the next letter is typed goes on from where it is.
- **Something is done**, such as a copy or a note: the icon of the pressed button, or of the row, becomes a tick. After 620 ms the card sinks, the typed text
  fades and what was done comes from below in its place. Meanwhile the list stays as it was, and a second Enter does nothing. The next letter does not wait: it
  finds the field empty.
- **Something is opened:** its icon goes up 6 px once and settles with the spring, in 400 ms. It is opened at once; only the field waits for the hop.
- **The question before shutting down** slides into the card from the right while the rows beside it go dim, and the red button grows. Cancel takes it back the
  same way.
- **The card becomes of another kind**, such as a rate that arrives or a command that turns into a timer: only what is in it fades. While the rate is waited for, an arc turns.
- **The shortcut screen** comes from the right and goes back there.
- **With the arrow keys** in the empty screen one frame glides from app to app and on to the files, and takes their size on the way
  ([`glideFrame`](../../src/ui/glideFrame.ts)).
- **The first reading:** only the digits that change roll, in the row and under "Not found on your computer".
- **Under the pointer** the ground of an app, a file or a filter lights up softly.
- What changes while the tab is hidden does not move when it is shown. A tick that is still seen when the tab is left is over at once.

With reduced motion everything is at its end at once, and the field is emptied without the tick. The curve is in `motion.css` (`--motion-search-*`), the times that the code needs in `island.ts`
(`SEARCH`, and `WORDS` for the first letter).

## Left out

- Translation: dropped by the user on 2026-12-30, as too much work for what it gives.

## Tried

By the user on 2026-12-30, in the installed app, and all of it worked:

- Opening an app, also as administrator, and a file; the icons of the apps.
- The first reading of the disk, and finding a file that was just made.
- Pasting an answer and a copy where the user was typing.
- The rates, the brightness, lock, sleep, restart and shut down.

Every screen and the motion were compared with Figma in a browser, frame by frame.

What was added to the motion on 2027-01-01 was looked at in a browser only, with made-up data: typing, pressing Enter twice and changing the tab while the tick is
seen, and reduced motion too. Not tried in the installed app yet.

By hand in a browser (`npm run dev`), its data comes with `dispatchEvent(new CustomEvent("search", { detail: … }))`, what is found on the computer with `"found"`, the
brightness with `"brightness"`, and `new CustomEvent("shortcut", { detail: "search" })` opens the tab.
