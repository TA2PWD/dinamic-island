# System

System shows the computer's load, the apps running, the disk and the network. Its data is read from
Windows. It also closes an app that hangs and frees up disk space, each after showing what will happen.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- See the processor, memory, graphics card and disk load at a glance, with the last minute as a line.
- See which apps use the most memory, and close one; force close it only if it does not close normally.
- See how full the disk is and what can be deleted safely, and free up space.
- See the network speed, the connection, and which programs listen on which ports.
- Be told when memory or the disk runs out, or when an app stops responding.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** System, `102:7240`.
- **Tab icon:** a pulse line inside a circle; it fills when selected. See the Tab icons page (`135:1670`),
  number 16.
- **Lead text:** the computer's load, running apps, disk and network. Data is read from Windows.
- **Colours:** the lines and bars are blue. An app that is not responding is red: its icon, its bar and
  the "not responding" note.

## Screens

The top row has four chips: General, Apps, Disk and Network.

### General

Four cards: Processor, Memory, Graphics card and Disk. Clicking a card opens Apps sorted by that load.

- Each card shows the load as a percentage, one detail line and a line for the last minute that ends in
  a dot for now.
- The detail lines: the processor speed ("3.8 GHz"), memory used of the total ("11.4 / 16 GB"), graphics
  memory used of the total ("1.2 / 8 GB") and the disk speed ("18 MB/s").

### Apps

The app using the most memory comes first. Close asks the app to close normally; if it does not, force
closing is asked for separately, on the Force close screen.

- A row shows the app's icon, its name, a detail line, a bar and its memory (such as "2.1 GB").
- The detail line gives the processor use and the number of processes ("Processor 6%, 18 processes").
  For a program behind a project, it names the project and port instead ("eas-app, port 8081").
- A row can carry a tag: "Metro" on a node row, "Not responding" on a frozen app with "for 40 seconds"
  as its detail line.
- Hovering a row shows its memory, processor and process count in one line, with Location and Close in
  place of the bar.

### Disk

Two cards side by side.

- **Disk card:** the drive ("C: drive"), the free space ("164 GB free"), a bar, the used and total space
  ("312 GB used, 476 GB in all") and how much it grew this month ("Grew 21 GB this month").
- **Deletable card:** the total that can be deleted safely (24.8 GB) and one line per kind with its
  size: node_modules of old projects ("node_modules, 6 old projects"), temporary files and the Recycle
  Bin. The Free up space button opens the Free up space screen; it shows what will be deleted and asks
  for approval.

### Network

Two cards side by side. Clicking open ports shows which program listens on each.

- **Speed card:** the download speed in large type ("24.6 Mb/s"), the upload speed beside it ("upload
  3.1 Mb/s") and a line for the last minute.
- **Connection card:** the network and its band ("home-wifi, 5 GHz"), the local address, the latency
  ("14 ms"), today's traffic ("8.4 GB down, 1.1 GB up") and the number of open ports.

### Other screens

| Screen | What shows |
|---|---|
| App detail | Opened by clicking a row. The title shows the app, its memory and processor use ("Chrome, 3.8 GB, processor 9%"), with Close. Below: its processes ("42 processes, the largest 640 MB"), how long it has been open ("6 h 20 min") and its location (`C:\Program Files\Google\Chrome`) |
| Free up space | Says what will happen before deleting. Chips choose what to delete (node_modules, temporary files) and which projects (not opened for 3 months, or all). A Result line says what follows: "Deleted permanently. Opening the project again needs npm install." The button names the amount ("Delete 18 GB") |
| Force close | When an app does not close normally. The title shows the app and how long it has not responded ("Figma, not responding, 40 s"), with Force close. Caution: "Unsaved changes are lost." If you wait: "The island tells you if the app recovers. If it does not, it asks again after a minute." |
| Open ports | Opened from Network. "4 ports listening", one line per port with its program and project (such as "8081 node, eas-app" and "5432 postgres"). "Click to open in the browser. To free a port, close its program from Apps." Button: Refresh |
| Disk scanning | At the first open, while the deletable files are looked for. A disk icon, "Disk scanning" and "This can take a few minutes. You can close the island meanwhile." |
| Settings | When to notify. See [Settings](#settings) |

## Parts

The tab has no components of its own. Its Parts section holds only icons: window, disk, close and
clean. The browser, code and folder icons come from the Screen time tab, and refresh from the Timer
tab. The Downloads tab uses this tab's close icon and its bin for delete.

## Data

All of it is read from Windows.

| Data | Notes |
|---|---|
| Processor load and speed, for the last minute | |
| Memory used and total, for the last minute | |
| Graphics card load and memory used and total, for the last minute | |
| Disk activity and speed, for the last minute | |
| Running apps: name, icon, memory, processor use, process count, largest process, time open, location, whether it responds | Sorted by memory, or by the load whose card was clicked |
| The project and port behind a program, such as a node process | For the detail line, the tag and Open ports |
| Disk: free, used and total space, and how much it grew this month | Needs the size kept over time |
| Deletable files: node_modules of old projects, temporary files, the Recycle Bin, with sizes | Found by scanning the disk at the first open |
| Network: download and upload speed for the last minute, the network name and band, local address, latency, today's traffic | |
| Open ports: port, program, project | |

## Actions

- Sort Apps by a load, by clicking its card on General.
- Close an app normally; force close it after the Force close screen.
- Show an app's location.
- Free up space: choose what to delete and which projects, then delete.
- Open a listening port in the browser.
- Refresh the open ports.

## Events

Three events, drawn on the Closed island page (`0:1`). None is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Memory full | Memory stays above 90% for one minute | 8 s | |
| Disk full | Free space falls below 20 GB | 8 s | At most once a day |
| App not responding | An app is frozen for 30 seconds | 8 s | Force close first opens the Force close screen |

## Settings

Inside the tab, the Settings screen has four switches.

| Setting | Drawn as |
|---|---|
| Tell me when memory passes 90% | On |
| Tell me when the disk falls below 20 GB | On |
| Tell me when an app stops responding | On |
| Show processor and memory in the notch | Off |

## Open questions

- How each value is read from Windows, how often, and whether it is read while the island is closed;
  the events and the notch need it then.
- Where the graphics card load and memory come from.
- How the disk growth this month is kept, and where.
- How old projects are found: which folders are searched, and what "not opened for 3 months" is
  measured by.
- Which folders count as temporary files.
- Whether Free up space can empty the Recycle Bin: the Deletable card lists it, but the Free up space
  screen offers only node_modules and temporary files.
- Deleting is permanent and cannot be undone. Whether that is enough, given that the Result line says so
  before the delete.
- How Close asks an app to close normally, and how the island sees that it did not.
- How a program is matched to its project and port, and where tags such as "Metro" come from; whether
  this is shared with the [EAS tab](eas.md) and the [Devices tab](devices.md).
- Whether Apps lists only apps with windows, or every process (the node row is a process).
- What Location opens: the folder in File Explorer, or the App detail screen.
- What clicking a port opens for a program that is not a web server, such as postgres.
- What the latency is measured to, and whether today's traffic counts from midnight or from when the
  island started.
- How the processor and memory look in the notch; it is not drawn on this page. See
  [island.md](../systems/island.md).
- How the 90% and 20 GB thresholds relate to the switches: fixed, or changed in the switch text.
- The tab's folder name in `src/tabs/`.
