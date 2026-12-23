# Clipboard

Clipboard keeps everything the user copies, on this computer only. Clicking a card pastes it where the
user was last typing. A shortcut opens it from anywhere.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Get back anything copied earlier, and paste it with one click or one key.
- Keep the copies that matter (an IBAN, an address) pinned with a name.
- Turn a copy into a note, or the text in an image into text.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Clipboard, `51:757`.
- **Tab icon:** a clipboard; it fills when selected. See the Tab icons page (`135:1670`), number 6.

## Screens

### Recent copies

The first view.

- At the top, filter chips: All, Pinned, Text, Link, Image, File. On the right: search and settings
  buttons.
- A grid of cards, newest first; the rest scroll below.
- Each card shows the copy and where it came from:
  - Text: the text and the app it was copied from.
  - Link: the address in the link colour and the app.
  - Image: the picture filling the card.
  - Colour: a swatch and its code, such as `#3FD9C8`.
  - File: the file name and its size.
- A pinned card has a pin icon.
- Clicking a card pastes it where the user was last typing.

### Opened with the shortcut

- The top line says which window the paste will go to, such as "will be pasted into Word, the Report
  document".
- Each of the first eight cards has a number. Keys 1 to 8 pick a card; Esc closes.
- The first card is highlighted.
- The shortcut is chosen in the settings.

### Large preview

When the pointer rests on a card for half a second, a large preview opens next to it. It does not cover
the card itself. At the bottom of the preview, one button that depends on the type, then Pin, Turn into
note and Delete.

| Type | Preview | Its own button |
|---|---|---|
| Text | The whole text | Paste without formatting: drops the font and colour |
| Link | The page's title, the address, the app and how long ago | Open link |
| Image | The picture | Turn into text |
| Colour | The swatch with its HEX, RGB and HSL codes; each code can be copied on its own | Paste RGB |
| File | The type, name, size, page count, and the folder it is in | Show in folder |

### Drag and drop

A card can be dragged out of the island and dropped straight into a document, a chat or a folder.

### Other screens

| Screen | What shows |
|---|---|
| Pinned | The Pinned filter. A pinned card can be given a name, such as "IBAN" or "Work phone". Pinned cards are never deleted by the keeping time |
| Turn into note | The copy becomes a note with a title, a text, a tag and a time, and goes to the Notes tab. An image is added to the note as a file. A Save button |
| Text from an image | Opened by Turn into text: the picture on the left, its text on the right. The text can be corrected. It never leaves the computer. A Paste button |
| Search | Typing while the tab is open is enough to search. The matching cards show; a close button ends the search |
| Settings | Opened by the settings button. See [Settings](#settings) |
| Recording paused | A yellow dot and "Recording paused" with a Continue button. The old copies can still be used |

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Clipboard Card` | Text, link, image, colour or file; normal and selected |
| `Clipboard Preview` | Text, link, image, colour or file. The button on the left changes with the type; the ones on the right are pin, turn into note and delete |

With them are the tab's icons: text, link, image, file, colour, pin, copy, open, turn into text, paste
without formatting, and turn into note.

## Data

| Data | Notes |
|---|---|
| Each copy: type, content, the app it came from, when | Kept only on this computer |
| For a link: the page's title | |
| For a file: its path, size and page count | |
| Pinned or not, and a pin's name | |
| The window that will receive the paste | Shown when opened with the shortcut |

## Actions

- Paste a copy where the user was last typing, by a click or a number key.
- Paste text without formatting, or a colour as RGB.
- Open a link; show a file in its folder.
- Drag a copy into another app.
- Pin a copy and name it; delete a copy; clear all.
- Turn a copy into a note.
- Turn the text in an image into text.
- Search the copies.
- Pause and continue recording.

## Events

The tab produces no events of its own on the Closed island page.

## Settings

Inside the tab, the settings button opens "Clipboard settings":

| Setting | Choices |
|---|---|
| Save copies | On or off. When off, new copies are not kept |
| Keeping time | 1 day, 7 days, 30 days or always. Pinned copies are never deleted |
| Skipped apps | A list of apps whose copies are not kept, with a plus to add one. Password managers are always skipped |
| Shortcut | Opens the clipboard from anywhere |

A Clear all button sits at the top. It does not touch pinned copies.

The Settings page (`146:1589`) draws changing the clipboard shortcut: the keys are written as they are
pressed. When the shortcut is already used by another action, it says which one, and the shortcut is not
taken without the user agreeing; the other action is then left without a shortcut. See
[input.md](../systems/input.md) for how shortcuts work today.

## Open questions

- How the clipboard is watched on Windows, and how its history is stored on disk. Whether it is encrypted.
- How a password manager is recognised, so that its copies are always skipped.
- How the paste reaches the last window: how that window is remembered, and how the paste is sent.
- How text is read from an image on the computer, without sending it out.
- What happens to the paste when the island takes the keyboard.
- The default clipboard shortcut: the tab's settings show `Ctrl+Alt+P`; the Settings page shows
  `Ctrl+Alt+V`.
- How many copies are kept at most, and how large an image or file can be.
- Whether a file copy keeps the file itself, or only its path.
- The tab's folder name in `src/tabs/`.
