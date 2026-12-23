# Downloads

Downloads shows the files being downloaded and the files already downloaded in one list. Running
downloads stay at the top; when one finishes, it joins the list as the newest file.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Follow running downloads: their progress, speed and time left.
- Pause, resume or cancel a download.
- Open a downloaded file, show it in its folder, move it or delete it.
- Drag a downloaded file straight into a folder, a document, a chat or an email.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Downloads, `115:8733`.
- **Tab icon:** an arrow down into a tray; it fills when selected. See the Tab icons page (`135:1670`),
  number 19.
- **Lead text:** downloading and downloaded files in one list. Running downloads stay at the top; when
  one finishes, it moves into the list as the newest file.
- **Colours:** a running download is blue, a paused one yellow, and one whose connection dropped red.

## Screens

The top row says how many files are downloading and the total speed (such as "2 files downloading, 8.9
MB/s"). On the right are Search, Open folder and Settings.

In every list, hovering a row shows that row's buttons in place of its time.

### One list

Running downloads at the top, finished ones below, newest first. Hovering a finished file shows Show in
folder, Delete and Open.

- A running download shows its icon by type, the name, the size done and the time left (such as "1.2 /
  2.1 GB, 3 min left"), a bar and a percentage.
- A finished file shows its size and when it finished.

### While downloading

A download can be paused or cancelled. If the connection drops, it resumes from where it stopped.

- Hovering a running download shows Cancel and Pause.
- A paused download is yellow ("Paused, 84 / 320 MB"); one whose connection dropped is red ("Connection
  lost, 36 / 95 MB").

### Drag and drop

Dropping a file on a folder moves it there; with Ctrl held, it is copied. Dropping it on a document, a
chat or an email attaches it.

### Selecting several

Files are selected with Ctrl or Shift. The selected files are moved, deleted or dragged together.

- The top row says how many are selected and their total size (such as "3 files selected, 26 MB"), with
  Delete, Move and a button to clear the selection.

### Other screens

| Screen | What shows |
|---|---|
| Search | Starting to type while the list is open is enough. A search field with the matching files; hovering a file shows Show in folder, Delete and Open |
| After deleting | The file goes to the Recycle Bin and can be brought back. The top row says "rapor.pdf deleted, in the Recycle Bin", with Undo |
| Move | The folders used last come first. One row per folder with its path (such as "Documents > Projects"); hovering shows Move here. The last row is Choose another folder, which opens the Windows folder window |
| Browser extension missing | Asked once, at the first download. "An extension is needed for the percentage and for pausing. Without it, only the amount downloaded and the speed show." Buttons: Not now and Install the extension |
| Empty list | "No downloaded files yet. What you download is listed here by itself." Button: Open folder |
| Settings | The folder watched is the Windows Downloads folder. See [Settings](#settings) |

## Parts

The tab has no components of its own. Its Parts section holds only icons: pause, resume, move, undo and
extension. The file and image icons come from the Clipboard tab, video from the Capture tab, package
from the Devices tab, and delete and close from the System tab.

## Data

| Data | Notes |
|---|---|
| Running downloads: name, type, size done and total, speed, time left, state (running, paused, connection lost) | The percentage and pausing need the browser extension |
| Downloaded files: name, type, size, when it finished | From the Windows Downloads folder |
| The folders used last | For Move |
| The last deleted file | For Undo |
| Whether the browser extension is installed, and whether the user said Not now | Asked once |

## Actions

- Pause, resume and cancel a download.
- Open a file, show it in its folder, delete it (to the Recycle Bin) and undo the delete.
- Move one or several files to a folder; drag them to a folder (move, or copy with Ctrl), or into a
  document, chat or email.
- Search the list.
- Open the Downloads folder.
- Install the browser extension.

## Events

Three events, drawn on the Closed island page (`0:1`). None is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| File downloading | A download starts | 4 s | |
| File downloaded | A download finishes | 4 s | Leaves no trace |
| Download stopped | The connection drops | 8 s | Resume continues from where it stopped |

## Settings

Inside the tab, the Settings screen has four switches. The folder watched is the Windows Downloads
folder.

| Setting | Drawn as |
|---|---|
| Tell me when a download finishes | On |
| Tell me when a download stops | On |
| Remove files older than 30 days from the list; the files stay | Off |
| Sort finished files into folders by type | Off |

## Open questions

- How running downloads are read: which browsers the extension supports, how it talks to the island,
  and what the island sees without it.
- Who pauses, resumes and cancels a download: the browser through the extension, or the island.
- Where the extension is installed from, and who publishes it.
- How "Sort finished files into folders by type" moves the user's files with a way to undo it, as the
  project rules ask, and which folders it uses.
- Whether moving a file can be undone, as deleting can.
- How a file is attached when dropped on a document, a chat or an email.
- How this list relates to the [Shelf tab](shelf.md) and to the Tailscale tab's arrivals, which are
  also saved to the Downloads folder.
- The tab's folder name in `src/tabs/`.
