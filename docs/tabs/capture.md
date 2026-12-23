# Capture

Capture takes screenshots, records the screen, and takes text and colours from the screen. Everything
stays on this computer.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Take a screenshot of a region, a window or the full screen, with or without a delay.
- Record the screen as MP4 or GIF, with the computer's sound and, if turned on, the microphone.
- Take the text from a part of the screen.
- Take a colour from the screen and copy it as HEX, RGB or HSL.
- Find the last captures again, mark them up, copy them or drag them into a document or chat.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Capture, `105:7908`.
- **Tab icon:** a dot inside a frame of corners; it fills when selected. See the Tab icons page
  (`135:1670`), number 17.
- **Lead text:** screenshots, screen recording, taking text and colour from the screen. Everything stays
  on this computer.
- **Colours:** recording is red: the Start recording icon, the time while recording and the video rows.
  Image rows are blue and text rows green.

## Screens

The top row has four chips: Capture, Record, Colours and Recent.

### Capture

Clicking a button closes the island and starts the selection; the result is copied to the clipboard.
The shortcuts work while the island is closed too.

- Six buttons, each with its shortcut: Region (Ctrl Shift 1), Window (Ctrl Shift 2), Full screen (Ctrl
  Shift 3), Take text (Ctrl Shift 4), Take colour (Ctrl Shift 5) and Start recording (Ctrl Shift 6).
- On the right of the top row, Delay: None, 3 s or 10 s. None is drawn selected.

### Record

The last choices are remembered. The island does not show in the recording. The microphone stays off
unless the user turns it on.

- Area: Full screen, Window or Region.
- Sound: Computer or Microphone.
- Format: MP4 or GIF.
- Full screen, Computer and MP4 are drawn selected.
- "Saved to the Videos > Capture folder", with Start recording.

### Colours

The last colours taken. Clicking a colour card copies the colour; on the card on the left, each format
is copied separately.

- **Card on the left:** the selected colour as a large swatch, its HEX, RGB and HSL values, each with a
  copy button. Below: Take colour, and buttons to pin, to make a note (a note icon) and to delete.
- **On the right:** one card per recent colour, with its swatch and HEX value. The selected one has a
  white outline.

### Recent

Images, videos and texts, newest first. A row can be dragged from the island into a document or a chat.

- A row shows its kind by icon and colour, a name (such as "Region, Chrome", "Full screen", or the
  first words of a text), a detail line ("1240 × 760, 2 min ago", "2 min 14 s, 32 MB", "42 words") and
  the time.
- A GIF carries the tag "GIF".
- Hovering an image shows Mark up and Copy in place of the time.

### Other screens

| Screen | What shows |
|---|---|
| Recording done | Opened with Open on the capsule. The title gives the recording and its time, length and size ("Recording 14:32, 2 min 14 s, 32 MB"), with Copy. Below: Area ("Full screen, 1920 × 1080"), Sound ("Computer sound, microphone off") and Location (`C:\Users\deniz\Videos\Capture`) |
| Mark up | For small fixes; the original file does not change. The image on the left; on the right Arrow, Blur and Crop, with Copy. "A blurred area cannot be opened again." |
| While recording | Opened by moving to the notch. "Recording" with the time in red ("02:14"), and Stop. Recorded: "Full screen, with computer sound. Microphone off." Island: "The island does not show in the recording. Ctrl Shift 6 also stops the recording." |
| Text taken | Opened with Edit on the capsule. The image on the left, the text found on the right, with Copy. "The text can be corrected. It does not leave the computer." |
| Nothing captured yet | When Recent is empty. "You have not captured anything yet." and "Ctrl Shift 1 selects a part of the screen." |
| Settings | Shortcuts change in the Settings tab. See [Settings](#settings) |

## Parts

Components on the page:

| Component | States | Notes |
|---|---|---|
| `Capture Card` | Normal, Hover | A capture button: icon, name and shortcut |

With it are the tab's icons: region, record, video, eyedropper, arrow, crop, stop and blur. The text
icon comes from the Clipboard tab, window from the System tab and screen from the Devices tab.

## Data

Everything stays on this computer.

| Data | Notes |
|---|---|
| Recent captures: kind (image, video, text), name, size, length, word count, time, file location | Newest first |
| Recordings | Saved to the Videos > Capture folder |
| Screenshots | Copied to the clipboard, and also saved to the Pictures folder if the setting is on |
| Text taken from the screen, and its corrections | |
| Recent colours, and which are pinned | |
| The last recording choices (area, sound, format) and the delay | Remembered |

## Actions

- Take a screenshot of a region, a window or the full screen, with a delay of none, 3 s or 10 s.
- Start and stop a recording, from the island or with Ctrl Shift 6.
- Take text from the screen, correct it and copy it.
- Take a colour, copy it in any format, pin it, make a note of it, delete it.
- Mark up an image with an arrow, blur or crop, and copy the result.
- Copy a capture, or drag it into a document or a chat.

## Events

Four events, drawn on the Closed island page (`0:1`). None is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Screenshot taken | A screenshot is taken | 3 s | Leaves no trace |
| Screen recording running | A recording starts | 8 s | The notch counts the time. Stopping it shows a capsule; its Open opens Recording done |
| Text taken from screen | Text is taken | 5 s | Edit opens Text taken. Leaves no trace |
| Colour taken from screen | A colour is taken | 3 s | Leaves no trace |

## Settings

Inside the tab, the Settings screen has four switches. The shortcuts are changed in the [Settings tab](settings.md).

| Setting | Drawn as |
|---|---|
| Copy the image to the clipboard | On |
| Also save the image to the Pictures folder | On |
| Include the mouse pointer in the recording | On |
| Delete captures older than 30 days | Off |

## Open questions

- How screenshots, recordings and text recognition are done on Windows, all without leaving the
  computer.
- How the island keeps itself out of screenshots and recordings.
- How the shortcuts are registered while the island is closed, and what happens when another app
  already uses one.
- Where screenshots are kept when they are not saved to the Pictures folder, so that Recent can show
  them.
- How a GIF is made, and whether it needs an outside tool.
- Where a marked-up image goes: only to the clipboard, or saved as a new file.
- What the note button on the Colours card does, and how many colours are kept.
- Whether the text taken also goes to the clipboard, and whether it shows in the
  [Clipboard tab](clipboard.md).
- Whether the microphone choice is remembered like the other recording choices, or always starts off.
- What "Delete captures older than 30 days" deletes: the list rows or the files too, and whether the
  files go to the Recycle Bin.
- How a region is chosen across several screens.
- The tab's folder name in `src/tabs/`.
