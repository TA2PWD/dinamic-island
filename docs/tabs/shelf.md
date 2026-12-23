# Shelf

Shelf is a place to put things down for a moment. The user drops a file, an image, a link or a piece of
text on the island, and later drags it out into any window. The file itself does not move; the shelf
remembers where it is.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Carry files between windows without keeping both windows open side by side.
- Gather several things, then move them together, zip them, or send them to the phone.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Shelf, `131:1582`.
- **Tab icon:** a shelf; it fills when selected. See the Tab icons page (`135:1670`), number 22.

## Screens

### Dropping

- Dragging a file to the top edge of the screen opens the island by itself.
- The content area splits into two targets:
  - **Drop on shelf**, with the hint that it can be dragged into another window later.
  - **Send to phone**, with the phone's name and "Tailscale".
- The target under the pointer is outlined and lit.
- The file stays where it was; the shelf remembers its place.

### On the shelf

- At the top: the number of items and their total size, an Empty button and a settings button.
- One card per item: an icon by type, the name, and the size. A link shows "Link"; text shows "Text" and
  its word count.
- Hovering a card shows two buttons on it: open, and remove from the shelf.
- A card can be dragged straight into another window.

### Dragging out

- Dropping a card copies the file; holding Shift moves it.
- Dropped into a chat or an email, the file is attached.

### Several at once

- Ctrl selects several items. Selected cards are outlined and show a tick.
- The top line says how many are selected and their size. Buttons: Make zip, Send to phone, and clear
  the selection.
- Dragging one selected card takes all of them.

### Other screens

| Screen | What shows |
|---|---|
| Empty shelf | On first open: "Shelf is empty", and a hint to drag and drop a file, image, link or text |
| File not found | When the original file was moved or deleted. The card's text turns yellow and says it moved. The top line names the file and the folder it was in. Buttons: Remove from shelf, Find file |
| Sending to the phone | The devices on Tailscale, each with its state (online, offline). The one being sent to shows a progress bar, the amount sent, and Cancel. A line says the files go straight between devices and are not uploaded to a site |
| Zip made | The zip is added to the shelf as a new item next to the selected ones, marked new. Buttons: Show in folder, Copy |
| Emptied | "Shelf emptied, the files are still in place". The files are not deleted, and Undo brings the shelf back |
| Settings | See [Settings](#settings) |

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Shelf Card` | Normal; hovered; selected; not found |

With it are the tab's icons: shelf and zip.

## Data

| Data | Notes |
|---|---|
| Each item: type, name, size, and the path of the file | Or the link, or the text |
| Where the file was, for a file that is no longer found | |
| When each item was last touched | For the 7-day clean-up |
| A copy of each file, when the user turns that on | |
| The devices on Tailscale and their state | For sending to the phone; see the Tailscale tab |

The shelf is remembered when the computer is turned off.

## Actions

- Drop a file, an image, a link or text on the shelf.
- Drag an item out: copy, or move with Shift.
- Open an item; remove it from the shelf; empty the shelf and undo.
- Select several items; make a zip; send them to a device on Tailscale; cancel a send.
- Find a file that moved.

## Events

One event, drawn on the Closed island page (`0:1`). It is not in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Capsule | Time on screen | After |
|---|---|---|---|---|
| File dragged | A file comes near the top edge | A shelf icon, "Drop on shelf" and "Bring the file here" | While the drag lasts | Nothing stays |

## Settings

Inside the tab, the settings button opens four switches:

| Setting | Drawn as |
|---|---|
| Open the island when a file is dragged | On |
| Remove from the shelf when dragged out | On |
| Remove items untouched for 7 days | Off |
| Also keep a copy of the files | Off |

## Open questions

- How a drag over the top edge is noticed while the island window ignores the pointer; see
  [window.md](../systems/window.md) and [input.md](../systems/input.md).
- How a moved file is found again.
- Where the copies of files are kept, and how much room they may take.
- How sending works: Taildrop through the Tailscale command line, and what happens when Tailscale is not
  installed.
- Which device is "the phone" in the drop target, when there are several.
- Where the zip is written.
- Whether dragging out a link or text works into every app.
- The tab's folder name in `src/tabs/`.
