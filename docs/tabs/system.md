# System

System shows the computer's load, the apps running and the disk. Its data is read from Windows. It also closes an app, ends
one that hangs, and frees up disk space, each after showing what will happen.

This document is the plan of the tab, agreed with the user, and how it is built.

## Purpose

- See the processor, memory, graphics card and disk load at a glance, with the last minute as a line.
- See which apps use the most memory, and close one; force close it only if it does not close normally.
- See how full the disk is and what can be deleted safely, and free up space.
- Be told when memory or the disk runs out, or when an app stops responding.

The network and the open ports are in the [Network tab](network.md).

## Status

Built, with its motion, and tried in a copy of the app ([what was tried](#tried)). The parts:

| File | Role |
|---|---|
| [`src-tauri/src/system.rs`](../../src-tauri/src/system.rs) | Reads the load, keeps the choices and the disk's growth, carries out what the user asks for, and tells of the events. The rules are plain functions with tests |
| [`src-tauri/src/apps.rs`](../../src-tauri/src/apps.rs) | Puts processes together into apps |
| [`src-tauri/src/space.rs`](../../src-tauri/src/space.rs) | Finds and deletes `node_modules` and old temporary files |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `Counters`, `memory`, `cards`, `processes`, `app_windows`, `close_window`, `end_process`, `listeners`, `room_on`, `bin_size`, `empty_bin` |
| [`src/system/`](../../src/system/) | The system on the web side, outside the tab because the notch and the capsules show it too: `state.ts` the types and rules, `text.ts` the words, `store.ts` `useSystem` and `act`, `wanted.ts` what a capsule opens |
| [`src/tabs/system/`](../../src/tabs/system/) | The tab: `SystemPanel` picks the screen; `General`, `Apps`, `AppDetail`, `ForceClose`, `DiskView`, `FreeUp` and `SystemSettings` are the screens. `moves.ts` moves one look of the tab into the next, `Words` a line that says something else, `Waiting` the card that stands for what is still being read |
| [`styles/tabs/system.css`](../../src/assets/styles/tabs/system.css), [`theme/load.ts`](../../src/assets/theme/load.ts) | The tab's styles, and the size of the lines |

## Figma

- **Page:** System, `102:7240`.
- **Motion:** the "Geçişler" section, `683:1428`.
- **Tab icon:** a pulse line inside a circle; it fills when selected. See the Tab icons page (`135:1670`),
  number 16.
- **Lead text:** the computer's load, running apps and disk. Data is read from Windows.
- **Colours:** the lines and bars are blue. An app that is not responding is red: its icon, its bar and
  the "not responding" note.

### Not in Figma

These were added while the tab was written, and are still to be drawn:

- the processor and memory in the notch,
- the capsule "Figma recovered",
- the results in Free up space when something could not be deleted,
- the All button in the prototype's copy of Apps (`198:38451`), and the scene with every process there,
- the tab's sizes as variables.

## Screens

The top row has three chips, General, Apps and Disk, and the settings button. On Apps, All stands before it.

### General

Four cards: Processor, Memory, Graphics card and Disk. Clicking a card opens Apps sorted by that load.

- Each card shows the load as a percentage, one detail line and a line for the last minute that ends in
  a dot for now.
- The detail lines: the processor speed ("3.8 GHz"), memory used of the total ("11.4 / 16 GB"), graphics
  memory used of the total ("1.2 / 8 GB") and the disk speed ("18 MB/s").
- With more than one graphics card, the busiest is shown. Another one takes its place only when it is busier by 10 %, so that
  two that rest do not take turns. A computer without one shows "None".

### Apps

The app using the most memory comes first. Close asks the app to close normally; if it does not, force
closing is asked for separately, on the Force close screen.

- The list has the apps with a window and the servers that listen on a port. **All** shows every process.
- A row shows an icon for its kind (browser, code editor, other), its name, a detail line, a bar and its memory ("2.1 GB"). After a
  press on a card of General, the bar and the number show that load; the Apps chip goes back to memory.
- The detail line gives the processor use and the number of processes ("Processor 6%, 18 processes"). A server names its project and
  port instead ("eas-app, port 8081").
- A row can carry a tag: what a server is ("Metro"), "Windows" on a part of Windows, or "Not responding" on a frozen app with "for 40
  seconds" as its detail line.
- Hovering a row shows its memory, processor and process count in one line, with Location and Close in
  place of the bar. Location shows the program's file in File Explorer.
- While the pointer is over the list, the rows keep their order, so that a press hits the app it was meant for.
- What belongs to Windows, what runs as administrator and the island itself have no Close.
- While the apps are read for the first time, one card stands in place of the list, as on Disk: "Reading the apps. It takes a few seconds."

### Disk

Two cards side by side.

- **Disk card:** the drive Windows is on ("C: drive"), the free space ("164 GB free"), a bar, the used and total space
  ("312 GB used, 476 GB in all") and how much it grew this month ("Grew 21 GB this month"). In the first month it says since which day.
- **Deletable card:** the total that can be deleted (24.8 GB) and one line per kind with its
  size: node_modules of old projects ("node_modules, 6 old projects"), temporary files and the Recycle
  Bin. Pointing at the first line names the projects; pressing the Recycle Bin opens it in Windows. The Free up space button opens the
  Free up space screen.

While the disk is scanned for the first time, one card stands in place of the two: "Scanning the disk. This can take a few minutes. You can close the island
meanwhile." The chips stay above it, unlike in Figma, so that the user is not held there.

### Free up space

Says what will happen before deleting. Chips choose what to delete (node_modules, temporary files, Recycle Bin) and which projects (not
opened for 3 months, or all). A Result line says what follows: "Deleted permanently. Opening the project again needs npm install."
The button names the amount ("Delete 18 GB"). Only node_modules is
chosen at first. Afterwards the Result line says how much was freed, and how much could not be deleted.

### Other screens

| Screen | What shows |
|---|---|
| App detail | Opened by clicking a row. The title shows the app, its memory and processor use ("Chrome, 3.8 GB, processor 9%"), with Close. Below: its processes ("42 processes, the largest 640 MB"), how long it has been open ("6 h 20 min") and its folder (`C:\Program Files\Google\Chrome`) |
| Force close | The title shows the app and why it is asked for ("Figma, not responding, 40 s", "did not close" or "has no window"), with Force close. Caution: "Unsaved changes are lost." If you wait: "The island tells you if the app recovers. If it does not, it asks again after a minute." |
| Settings | See [Settings](#settings) |

The Force close screen opens by itself when an app that was asked to close still has a window after 5 s. An app that is frozen or has no
window cannot be asked, so its Close leads there at once. Going back means waiting.

## Data

All of it is read from Windows, and nothing is sent anywhere.

| Data | From |
|---|---|
| Processor load and speed, graphics card load, disk activity and speed | The performance counters of Windows. They have English names on every Windows |
| Memory used and total | `GlobalMemoryStatusEx` |
| Graphics memory | The counters and DXGI. A card without memory of its own shows what it shares |
| Processes: name, memory, processor, time open, file | The process list of Windows, and the description inside the program's file |
| Whether an app has a window, and whether it responds | Its windows. Windows calls one frozen after 5 s |
| Ports | The list of listeners. Those from 49152 up are left out: Windows gives them to whoever asks |
| A server's project and kind | Its command line: the folder before `node_modules`, and the package its program comes from |

### How apps are put together

- Processes with the same program file are one app. A program run by `node`, Python, Java and the like is a row of its own.
- The processes of WebView2 belong to the app that started them.
- "Windows" is what lies in the Windows folder, has no path, or belongs to Windows Defender.

### How often

| When | What is read |
|---|---|
| The tab is seen | Everything, every second |
| The processor and memory are in the notch | The four loads, every 3 s |
| Neither | The four loads, every 5 s, so that the tab opens with the last minute from the first time on |
| A warning is on | Whether a window hangs, each time the loads are read |
| Always | The disk's room, once a minute |

The processes are read only for the tab, when something hangs, and when the memory is full. While nothing shows the loads, they stay on
the Rust side; the web side is told when the tab opens. One reading of the four loads takes about 2 ms.

### The disk's growth

`system.json` keeps how much was used at the beginning of the month and at the first reading of the last day, beside the tab's choices.
A new month begins with the last day of the old one.

### What can be deleted

It is looked for when Disk or Free up space opens, and is good for 10 minutes. What was found is kept in `space.json`, in the app's folder, so after a start the
screens show it at once, and look for it anew behind it if it is older than that. Packages that are gone by then are left out. Nothing can be deleted until the
new sizes are there: the button waits, and Result says so. Only the very first time there is nothing to show, and the card of the scan stands there.

- **`node_modules`:** only in the repo folders of the [GitHub tab](github.md#the-computer), in a folder with a `package.json`. A project is old when
  no file of it was changed and nothing was committed in it for 90 days.
- **Temporary files:** in the user's own folder for them. A file has to be older than a day, by when it was changed and by when it came there.
- **The Recycle Bin** of the drive Windows is on, whole. Its size is looked at anew each time the screens open.
- Nothing follows a link to another place.
- pnpm shares files between projects, so with it less may come free than is shown.

## Actions

| Action | How |
|---|---|
| Close | Every window of the app is asked to close, as its own button does. The app may ask about unsaved work |
| Force close | Ends the processes of the app. Before each it is checked that the number still belongs to the same process |
| Wait | A frozen app is asked about again after a minute, and told of when it recovers |
| Free up space | Deletes for good. Only what the last scan found and the button counted: a file that has become a day old since then stays, and so does a Recycle Bin whose size has changed |

`node_modules` gets another name before it is deleted. That fails while a program has something in it open, so none is left half
deleted under a server that runs. See [decision 056](../planning/decisions.md#056-the-system-tab-deletes-only-what-is-not-missed).

## Motion

Chosen by the user on 2027-01-01 and drawn first: sixteen scenes with their timings, in the "Geçişler" section. In the code they are `SYSTEM` in `island.ts` and
`--motion-system-*` in `motion.css`; the slides are `SWAP`. What changes while the tab is hidden does not move when it is shown. With reduced motion nothing
moves, and the lines take a step with every load.

- **The lines** flow to the left without a stop, and the dot glides to each new load. They are drawn about a second behind the clock
  (`LOAD_BEHIND`), so that the next load is there already, and 20 times a second (`LOAD_FRAME_MS`): at 60 they took ten times as much of the processor.
  Of the percentages only the digits that change roll ([`Digits`](../systems/ui.md#components)); the small texts change at once.
- **General, Apps and Disk:** the top row stays and the ground of the chosen one glides; only what is under it slides. All comes with Apps.
- **A card of General** widens into the place of the list as it fades. The rows come from top to bottom, and their bars fill from the left.
- **The apps:** the bars grow and shrink to their new length, and rows glide to a new place ([`useCardMoves`](../../src/ui/useCardMoves.ts)). Under the pointer the bar
  fades, Location and Close grow one after the other, and the line under the name changes in its place.
- **App detail:** the ground of the row grows into the card, its name glides up into the title and Close into the top row; the facts come in turn. Going back,
  the card shrinks into the row again.
- **Closing:** the row dims, says "Closing", and a faint light passes until the app has closed; then it fades and those under it move up. An app that hangs
  turns red softly and its tag grows in.
- **Reading the apps and scanning the disk** look alike (`Waiting`): a slow light goes over the icon for as long as it takes. Then the card splits into what it stood for:
  into the rows, which come from top to bottom as their grounds fade, or into the two cards of the disk, where what they hold comes in turn. The bars fill.
- **Free up space:** the right card widens into the screen, and its button goes up into the top row and becomes the one that deletes; the other way round going back.
  With another choice the digits of the amount roll, and the button becomes as wide as they need (`useWidth`).
- **Deleting:** the button fills from the left while its size counts down (`gone`, `Countdown`). Then a tick grows in the result.
- **The other screens** slide as in the other tabs (`Swap`).

The hover look of a row is also given to a copy of it on its way out (`data-over`), as a copy knows nothing of the pointer.

## Events

Drawn on the Closed island page (`0:1`), except the last. See [events.md](../systems/events.md).

| Event | When | Capsule | Time on screen |
|---|---|---|---|
| `memory-full` | Memory stays above 90 % for one minute; again only after it was below 85 % | "Memory 92% full", the app that uses the most, Later and Show | 8 s |
| `disk-full` | Free space is below 20 GB, at most once a day | "14 GB left on the C: drive", how much can be freed, and Free up space | 8 s |
| `app-hung` | An app is frozen for 30 s, and can be closed from here | "Figma is not responding", for how long, Wait and Force close. Force close opens the screen that asks | 8 s |
| `app-back` | An app the user waited for responds again | "Figma recovered" | 4 s |

Only `disk-full` goes to the missed list: the others tell of a moment.

## Settings

The Settings screen has four switches. The limits are fixed.

| Setting | From the start |
|---|---|
| Tell me when memory passes 90% | On |
| Tell me when the disk falls below 20 GB | On |
| Tell me when an app stops responding | On |
| Show processor and memory in the notch | Off |

In the notch they stand in place of the date, while there is no trace: a pulse icon, then the processor and the memory ("34% 71%"). They
go before the weather.

## Tried

In a copy of the app with data of its own, on 2026-12-28:

- The four loads, the apps, the servers and every process, against a real computer with two graphics cards.
- Closing a window made for the trial; one that refuses, which led to the Force close screen; force closing a frozen one.
- The capsule of a frozen app after 30 s, Wait, and the capsule when it recovered.
- Scanning and deleting `node_modules` and temporary files in a trial folder, and emptying a Recycle Bin with one trial file. What the button
  said is what was freed.
- The motion, step by step in a browser with made-up data; the one of 2027-01-01 frame by frame, slowed down.

### To try

- The motion of 2027-01-01 in the installed app, with real loads and apps.
- The capsules of the memory and the disk with a computer that really runs out.
- Closing everyday apps that ask about unsaved work.
- Scanning real repo folders, and deleting while a server runs in one.
- The processor and memory in the notch for a day, and what it costs.
