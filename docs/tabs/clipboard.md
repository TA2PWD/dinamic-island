# Clipboard

Clipboard keeps everything the user copies, on this computer only. Clicking a card pastes it where the
user was last typing. A shortcut opens it from anywhere.

## Purpose

- Get back anything copied earlier, and paste it with one click or one key.
- Keep the copies that matter (an IBAN, an address) pinned with a name.
- Turn the text in an image into text. Turn a copied text or link into a note.

## Status

Written, and tried by the user in the real app: recording, pasting, also with a window that runs
as administrator in front, the shortcut and changing it, and dragging out. The motion and the shorter keeping times came later and have only been
looked at in a browser.

## Figma

- **Page:** Clipboard, `51:757`. Its Parts section has `Clipboard Card`, `Clipboard Preview` and the tab's icons.
- **Motion:** the "Geçişler" section, `651:2393`.
- **Tab icon:** a clipboard; it fills when selected. See the Tab icons page (`135:1670`), number 6.
- The screen for changing a shortcut is on the Settings page (`146:1589`).

## Files

| File | Role |
|---|---|
| [`src-tauri/src/clipboard.rs`](../../src-tauri/src/clipboard.rs) | The history and its rules: `Keeper`, `Action`, what is kept and for how long |
| [`src-tauri/src/formats.rs`](../../src-tauri/src/formats.rs) | The shapes of texts, files and pictures on the clipboard. Shared |
| [`src-tauri/src/paste.rs`](../../src-tauri/src/paste.rs) | Pasting into the window the user was typing in. Shared; see [input.md](../systems/input.md#pasting) |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `follow_clipboard`, `read_clipboard`, `put_on_clipboard`, `drag`, `seal`, `png_of`, `text_in`, `pages_of` |
| [`src/clipboard/`](../../src/clipboard/) | `state.ts`: the shapes, filters, search, colours. `store.ts`: the state and the commands |
| [`src/paste.ts`](../../src/paste.ts) | Pasting, from the web side. Shared |
| [`src/shortcuts/`](../../src/shortcuts/) | A tab's own shortcut and the screen that changes it. Shared |
| [`src/tabs/clipboard/`](../../src/tabs/clipboard/) | The screens: `ClipboardPanel`, `Cards`, `Preview`, `ImageText`, `ClipboardSettings`. Their motion: `usePreview`, `useSearchField`, `flight.ts` |

## What is kept

Windows tells of every copy; nothing is polled, and `Win+V` keeps working. Of what lies on the clipboard, the first
of these is kept: files, a text that is not blank, a picture. A text on its own that is an `http(s)` address is a link,
and one written as `#3FD9C8`, `rgb(…)` or `hsl(…)` is a colour.

**Not kept:**

- What the app that copied marks as not for a history. Password managers, private browser windows and some tools do it.
- Copies from the password managers in `PASSWORD_MANAGERS` and from the apps the user skips.
- What the island itself puts on the clipboard.
- A picture, or a text with its formatting, over 20 MB.
- Anything while saving is off.

**Rules:**

- The same thing copied again makes no second card: the old one moves to the front, with its pin and name.
- At most 500 copies, without counting the pinned ones, and for 1 day unless set otherwise. Pinned copies stay.
- A single picture file, such as a photo copied in Explorer, is an image: the card shows the picture, and pasting gives the
  file. Several files together, and a picture Windows cannot open, over 20 MB or only in the cloud, are files. At every start the
  kept files are looked at again, and those that are pictures become images.
- Of a file only its path is kept, and of a picture file a small picture. When it is gone, its card is dim and cannot be pasted.
- The title of a link is the words that were copied with it, or else its site. The page is never asked.

### On the disk

In `clipboard/` in the app's local data folder: `copies` has the list and the tab's settings. `<id>.whole` has all of a
long or formatted text, or the picture, and `<id>.small` a picture 600 px wide. Each is sealed by Windows for this user
(DPAPI): another user of the computer cannot read them, but any program run by the user can. See
[decision 040](../planning/decisions.md#040-the-copies-are-kept-sealed-on-the-disk).

A list that cannot be read is moved to `copies.broken`. One that another program has locked is left alone, and what is copied
meanwhile is kept in `copies.waiting`. The files of the copies stay in both cases. See
[Sealed lists](../systems/architecture.md#sealed-lists). Which apps are skipped and whether saving is off are in the list too: while it is
locked everything but the password managers' copies is kept, and what should not have been goes when the two are joined.

## Screens

### Recent copies

- At the top the filters All, Pinned, Text, Link, Image and File, and on the right search and settings. A colour is
  among the texts.
- Cards, newest first, four in a row; the rest scroll. Each shows the copy and the app it came from; a file shows its size.
  The name given to a pinned copy is the title of its card, with the copy small below it.
- Clicking a card pastes it. The order does not change by it.
- A card can be dragged into a document, a chat or a folder. A picture then also lies as a file in the temporary folder,
  unsealed, until the next drag or start.

### Opened with the shortcut

`Ctrl+Alt+P` unless changed. The top row says which window the paste goes to. The first card is highlighted and has the
focus.

| Key | Effect |
|---|---|
| `1` to `8` | Paste that card |
| Arrow keys, `Enter` | Move over the cards, paste |
| A letter, `0` or `9` | Starts the search. In the search, digits are text |
| `Esc`, or the shortcut again | Closes |

Opened by the pointer, the keyboard stays in the user's app; the search button takes it.

### Large preview

After the pointer has rested on a card for half a second, over the other half of the cards. Below it a button that
depends on the type, then pin and delete. A pinned copy has a field for its name at the top.

| Type | Preview | Its own button |
|---|---|---|
| Text | Its first 2,000 letters | Paste as plain text: drops the font and colour |
| Link | The title, the address, the app and how long ago | Open link |
| Image | The picture | Turn into text; for a picture file also Show in folder |
| Colour | The swatch with its HEX, RGB and HSL codes; each can be copied | Paste RGB |
| File | The type, name, size, pages of a PDF, and its folder | Show in folder |

### Others

| Screen | What shows |
|---|---|
| Deleted | In place of the filters, for 5 seconds: Undo. There is no question before deleting or clearing |
| Only copied | The window takes no keys from the island, because it runs as administrator: the copy is on the clipboard and the user presses `Ctrl+V` |
| Text from an image | The picture and its text, which can be corrected and pasted. Windows reads it on this computer, in the languages it has a text recognition pack for |
| Search | Every word must be found in the text, the title, the name or the app, whatever the capitals and accents. `Enter` pastes the first |
| Recording paused | Saving is off. The old copies can still be used |
| The list is locked | In place of the filters: the older copies are open in another program, and Refresh. New copies come in below. Not when opened with the shortcut, where the row says which window is pasted into |

### Motion

Chosen by the user on 2027-01-01 and drawn first: twenty scenes with their timings, in the "Geçişler" section. In the code they are `CLIPBOARD` in `island.ts` and
`--motion-clipboard-*` in `motion.css`; the slides are `SWAP` and the cards `CARDS`. What changes while the tab is hidden does not move when it is shown.

- **The preview** grows out of its card into the half beside it, its parts coming one after the other, and shrinks back into the card. Of an image the picture grows along. To another card
  the box stays and only what is in it fades; when that card is under the box, it glides to the other half. See `usePreview`.
- **Pasting** makes the frame of the card flash once, and a tick stands in its corner for half a second.
- **The search button** stretches to the left and becomes the field while the filters fade; closing it goes the same way back. See `useSearchField`.
- **Turn into text:** the picture flies from the preview to its place, a thin line of light passes over it, and the text comes line by line. Windows is often faster than the light: the text
  then waits until it has passed once, about a second after the press. While reading takes longer, the light goes on. See `flight.ts`.
- **With the shortcut** the numbers grow in one after the other, and one white frame glides from card to card with the arrow keys.
- **The cards** glide to their new places when a copy comes, goes or is pinned, and with another filter or search
  ([`useCardMoves`](../../src/ui/useCardMoves.ts)). A new one grows in, one that is gone shrinks away. A copy deleted in its preview goes once the preview is back in the card.
- **Clear all** goes back to the cards first; those not pinned shrink one after the other, and the pinned ones glide to the front. Undo brings them back in turn.
- **Pinning:** the pin grows in on the card, its button turns white, and the field for the name opens above the copy. A name becomes the title of the card, and the copy goes below it.
- **A copied code of a colour:** its icon is a tick for half a second.
- **Dragging out:** the card shrinks a little and dims, and comes back softly.
- **One ground** glides between the filters, and between the keeping times ([`Ground`](../systems/ui.md#components)).
- **Skipped apps:** the pressed one lights up, the screen goes back, and the app grows in beside the others. One taken off shrinks, and the others glide.
- **The row above the cards** and the screens slide: a deeper screen comes from the right, going back from the left. The yellow dot of a row grows in after it.
- **Under the pointer** the grounds light up softly. What an empty tab says rises a little as it comes.
- When a locked list can be read again, its cards grow in one after the other ([`useCameBack`](../../src/ui/useCameBack.ts)).

## Settings

| Setting | Choices |
|---|---|
| Save copies | On or off; the same as pausing |
| Keeping time | 3, 6 or 12 hours, 1 day or 3 days |
| Skipped apps | The plus lists the apps the kept copies came from; pressing a skipped one takes it off the list |
| Shortcut | Kept in `settings.json`; see [input.md](../systems/input.md#the-shortcuts) |

Clear all deletes everything but the pinned copies.

Until 2027-01-01 the keeping times were 1, 7 and 30 days and always. A time chosen then still holds, so that no copies are deleted without the user knowing: it stands beside the others
until another is chosen.

## Testing

- `clipboard.rs`: kinds, colours, duplicates, limits, undo, skipped apps, sealed files, a list that is locked or broken, and a keeping time written in days.
- `formats.rs`: texts, files, pictures and link titles, there and back.
- `state.test.ts`, `keys.test.ts`: filters, search, codes, arrow keys, reading a pressed shortcut.
- In a plain browser, `dispatchEvent(new CustomEvent("clipboard", { detail: { copies: […] } }))` fills the tab, and
  `new CustomEvent("shortcut", { detail: "clipboard" })` opens it as its shortcut does. Pictures need the real app.

## Known gaps

- A copied file or picture cannot become a note.
