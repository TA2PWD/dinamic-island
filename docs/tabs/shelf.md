# Shelf

Shelf is a place to put things down for a moment. The user drops a file, an image, a link or a text on the island, and
later drags it out into any window. The shelf has a copy of its own, so a file is still there when the original is gone.

## Purpose

- Carry files between windows without keeping both open side by side.
- Gather several things, then move them together or zip them.
- Keep a file at hand whatever happens to the original on the desktop.

## Status

Written, and tried by the user in the real app; its motion only in a browser so far. Sending to a device was
added with the [Tailscale tab](tailscale.md) and was not tried yet.

## Figma

- **Page:** Shelf, `131:1582`. Its Parts section has `Shelf Card` and the tab's icons.
- **Motion:** the "Geçişler" section, `662:1164`.
- **Tab icon:** a shelf; it fills when selected. See the Tab icons page (`135:1670`), number 22.

## Files

| File | Role |
|---|---|
| [`src-tauri/src/shelf.rs`](../../src-tauri/src/shelf.rs) | The shelf and its rules: `Keeper`, `Action`, `Load`, the copies, the zip |
| [`src-tauri/src/formats.rs`](../../src-tauri/src/formats.rs) | The shapes of what is dragged. Shared |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `catch_files`, `read_dragged`, `drag`, `copy_file`, `pick_one` |
| [`src/dropped.ts`](../../src/dropped.ts) | What is carried over the island, for this tab, Notes and Tailscale. Shared |
| [`src/shelf/`](../../src/shelf/) | `state.ts`: the shapes, the tiles, the name of a zip. `store.ts`: the state and the commands |
| [`src/tabs/shelf/`](../../src/tabs/shelf/) | The screens: `ShelfPanel`, `Cards`. `moves.ts`: what flies between them. `CopyIcon`, `usePassing`: small parts |

## Screens

### Dropping

- Something dragged onto the island opens it on this tab, with targets of the same size: **Drop on the shelf**, **Add to a note**, which makes a new note
  and opens it in Notes, and **Send to a device**, which opens the Tailscale tab to choose one. The target under the pointer is lit. Beside them, such as on
  the tab bar, it goes to the first one.
- Which targets there are is the same for the three tabs; see [tailscale.md](tailscale.md#dropping).
- When the island was left on the Notes tab or on Taildrop, it opens there and that tab takes it; see [notes.md](notes.md).
- With the setting off, only an island that is already open takes something.

### On the shelf

- At the top: how many things there are, their size, Empty and the settings. The newest card is first; the cards scroll.
- A card has an icon by type, the name, and below it the size, "Link", or "Text" with its number of words. While its file is copied, it
  tells how far it is.
- On hover: open, and remove. A text is copied to the clipboard instead of opened. Double click and Enter open too, Delete removes, the arrows move.
- Files that can run, such as `.exe`, are not opened; their folder is shown, as in Notes.
- Ctrl+click or Space selects; with a selection, a click is enough. The top line then has their size, Make a zip, Send to a device while there is one, and clear. Dragging
  a selected card takes all of them.

### What the top line says

The first of these that is so:

| Line | When |
|---|---|
| Does not fit, and why | For 5 s after something was refused |
| Emptied, or how many left, with Undo | For 5 s after something left the shelf |
| Zip ready, with Show in folder and Copy | For 10 s after a zip was made. Its card stands out |
| Selected | Something is selected |
| Not found, with Remove and Find the file | The copy of a file was deleted from the app's folder. Its card is yellow. Find begins in the folder of the original and copies the chosen file again |
| The older items are locked, with Refresh | Another program has the list open; see [The copies](#the-copies) |
| The number of things | Else |

### Motion

Chosen by the user on 2027-01-01 and drawn first: sixteen scenes with their timings, in the "Geçişler" section. In the code they are `SHELF` in `island.ts` and
`--motion-shelf-*` in `motion.css`; the slides are `SWAP` and the cards `CARDS`. What changes while the tab is hidden does not move when it is shown.

- **While something is carried** the target under the pointer widens and its icon rises a little; the others narrow and dim. Over the empty shelf its dashed frame splits into those of
  the targets, and they join again when it is carried away (`split` in `moves.ts`).
- **Dropped on the shelf:** the blue target shrinks into the card of the new thing, the other target fades, and the older cards glide to their new places (`land`). Until the new thing is there
  the targets stay, for 1.5 s at most.
- **While a file is copied** the ground of its card fills from left to right. Once all of it is there, the fill fades and the card gets its full colours.
- **Selecting:** the white frame fades in and the tick grows; in the top line only the digits that change roll ([`Digits`](../systems/ui.md#components)).
- **Zip:** copies of the selected cards fly onto each other in the first place and become the card of the zip, whose frame flashes once. The cards themselves stay (`flyIntoZip`).
- **Dragging out:** the selected cards go a little toward the one that is held, shrink and dim (`gather`). Dropped elsewhere they are gone and the others glide; cancelled, they softly go back.
- **Empty** shrinks the cards one after the other, then the dashed frame comes. Undo brings them back in turn.
- **What does not fit:** the top line comes with its words and shakes its head once.
- **A file that is gone** turns its card yellow softly. Once it is found the yellow fades, and the card fills again.
- **Under the pointer** the buttons of a card grow in. After copying, the icon of the button is a tick for half a second.
- **With the arrow keys** one frame glides from card to card ([`glideFrame`](../../src/ui/glideFrame.ts), shared with the Clipboard tab).
- **The cards** glide, a new one grows in and one that is gone shrinks away ([`useCardMoves`](../../src/ui/useCardMoves.ts)).
- **The settings** come from the right, and the top line slides ([`Swap`](../systems/ui.md#components)). What the empty shelf says rises a little as it comes.
- When a locked list can be read again, its cards grow in one after the other ([`useCameBack`](../../src/ui/useCameBack.ts)).

## What is dropped

The first of these forms that is there:

1. Files and folders, a folder with everything in it. What only leads elsewhere, such as a junction, is left out.
2. Files that another app makes only now, such as a picture from a web page or an attachment, up to 100 MB each.
3. A link: an address, or a text that is only an address.
4. A text. One over 100,000 letters becomes a `.txt` file.
5. A picture without a file, as `image.png`.

## The copies

- They lie in `shelf/files/<number>/` in the app's local folder. The original is never changed, moved or deleted.
- At most 2 GB for one thing, 5 GB and 100 things in all. What does not fit is refused, and nothing leaves to make room.
- A file keeps its mark that it came from the internet, so Windows still warns before running it.
- When something leaves the shelf, its copy stays one more day and is then deleted: a chat may read a dropped file only when it
  sends it. That holds for a zip too. Until 5 s have passed, Undo brings it back.
- What was half copied when the app ended is deleted at the next start.
- The list, with its texts and links, is sealed by Windows for this user (DPAPI), as the clipboard's is. The copies are not,
  because other apps open them.
- A list that cannot be read is moved to `items.broken`. One that another program has locked is left alone, and what is put down
  meanwhile is kept in `items.waiting`. The copies stay in both cases. See [Sealed lists](../systems/architecture.md#sealed-lists).

## Dragging out

- It always copies. Files go as files; a text or a link as words. Among files, a text goes as `.txt` and a link as `.url`.
- When another app took it, it leaves the shelf, unless the setting is off. When the drag was cancelled or refused, it stays.

## Zip

It goes on the shelf as a new thing, named like `shelf-december-24.zip`, with a number when the name is taken. Folders go in with
everything in them, and texts and links as files. The selected things stay.

## Events

One, drawn on the Closed island page (`0:1`); see [events.md](../systems/events.md).

| Event | When | Capsule |
|---|---|---|
| `shelved` | Something was put on the shelf and is all there | A shelf icon, "Added to the shelf", the number and size; 3 s. It shows once the island is closed, and leaves nothing behind |

## Settings

| Setting | At first |
|---|---|
| Open the island when a file is dragged | On |
| Remove from the shelf when dragged out | On |
| Remove items untouched for 7 days | Off |

They are kept with the shelf, not in `settings.json`.

## Testing

- `shelf.rs`: the limits, undo, what leaves when, names that are taken, copying a folder, the zip, a list that is locked or broken.
- `formats.rs`: the names of files that lie nowhere yet.
- `state.test.ts`: the tiles, the sizes, the date in a zip's name, long names.
- In a plain browser, `dispatchEvent(new CustomEvent("shelf", { detail: { items: […] } }))` fills the tab.
  The motion was looked at there frame by frame, slowed down, with a made-up Rust side that answers to the commands and tells of `island://files`.

## Known gaps

- Whether a dragged text or link is taken is up to the other app.
- A drop from a program that runs as administrator is not let through by Windows.
