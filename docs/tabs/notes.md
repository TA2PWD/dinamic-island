# Notes

Notes are short cards. A note can have a time; when the time comes, the island reminds the user with a
sound. Tags give the cards their colour and also open like folders. Files can be added to any note.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Write a note in one sentence, with its time and tag in the same sentence.
- Be reminded when a note's time comes.
- Keep files with the note they belong to.
- Keep the notes in one place: a Google account or this computer.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Notes, `45:757`.
- **Tab icon:** a note; it fills when selected. See the Tab icons page (`135:1670`), number 5.
- **Accent colour:** `color/accent/note` (`--color-accent-note` in [`dark.css`](../../src/assets/theme/themes/dark.css)).
  It marks a note whose time is near, such as "in 20 min", and the time written in a new note.
- **Tag colours:** seven: yellow, orange, green, blue, purple, pink and grey.

## Screens

### All notes

The first view.

- At the top, the tags as chips, each with its colour dot and number of notes, after an All chip. A plus
  button adds a tag.
- On the right of the top row: the account button (a letter), and the view switcher: all notes or
  folders.
- A grid of note cards. The first card is always a dashed New note card.
- A card shows the title, a box to tick or a dot in the tag's colour, the time with a bell, and the number
  of files with a paperclip.
- A time that is near is shown on an accent-coloured chip, such as "in 20 min".
- Clicking a tag at the top keeps only its notes in view; the rest move below them.

### Folders

- The button at the top right groups the same notes by tag. The view that was open last is remembered.
- One folder card per tag: the colour dot, the name, the number of notes, and the next timed note, such
  as "20.30, Close the oven".
- An Untagged folder for notes without a tag.
- A dashed New tag card.

### Inside a folder

- A back button, the tag's name and its number of notes.
- The folder's notes, after a New note card. A new note started here takes the folder's tag by itself.

### An open note

- At the top: a back button, the tag chip, the time chip, then buttons to add a file and to delete, and a
  Done button.
- On the left, the title and the text.
- On the right, the files. A photo shows as a preview; other files show as rows with their type, name
  and size. Clicking a file opens it in its own app.

### Writing and editing

| Scene | What happens |
|---|---|
| New note | The note is written as one sentence, such as "tomorrow at 9 oil change #car". The time and the `#` tag are picked out of the text and coloured. Under the text: the tag chip, the time chip and Add file. A Save button at the top |
| Picking a tag | Typing `#` lists the matching tags; Enter picks the first. A name that does not exist becomes a new tag |
| Dropping a file | A file dropped on a card is added to that note. A file dropped on empty space makes a new note |
| New tag | A name and a row of the seven colours. The note cards and the folder take the chosen colour. Right-clicking a tag also opens this screen |

### Special states

| State | What shows |
|---|---|
| Overdue | The note moves to the front, and its time turns red |
| Done | The box is ticked, the card dims and moves to the end |
| First open | Only the New note card, with the hint "Write, set a time, drop a file" and an example sentence |
| No internet | Notes and reminders keep working, and sync later. The account button shows a warning dot, and a tip says how many notes will sync when the internet is back |

### Google account

The account button left of the view switcher opens this. Accounts already connected in the Calendar tab
are ready here.

| Scene | What shows |
|---|---|
| First connection | "Where should the notes live?" The notes live in one place, chosen here: a Google account, or this computer (then they do not show on the phone). A row adds a Google account in the browser. A side panel says what is used: a "Notes" calendar in Google Calendar for timed notes and their tags, and a "Dinamic Island" folder in Drive for plain notes and files. It says the app cannot see the rest of Drive. A Connect button |
| Connected | The same choice, with when it last synced, and a switch to also show timed notes in the Calendar tab |
| Changing the account | It asks first; nothing moves before the user agrees. The question says how many notes and files move to the other account. For a work account it warns that the company manages it, and the notes may be lost on leaving the job. Cancel and Move buttons |

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Note Card` | One per tag colour |
| `Folder Card` | One per tag colour |
| `Note Tag` | Each colour, and no colour; normal and selected |
| `Note Time` | Normal; near; past |
| `Note Checkbox` | Empty; ticked |
| `New Note Card` | One state |
| `View Switcher` | All notes; folders |
| `File Row` | PDF, TXT, MD; other types show their extension |
| `Account Button` | Connected; warning; not connected |
| `Storage Option` | Normal; selected |

With them are the tab's icons: folder, grid, paperclip, back and delete.

## Data

| Data | Notes |
|---|---|
| Notes: title, text, tag, time, done or not | |
| Tags: name and colour | |
| Files of each note | Kept with the note |
| Where the notes live | A Google account or this computer |
| When the notes last synced | |

The design places timed notes and their tags in a "Notes" calendar in Google Calendar, and plain notes and
files in a "Dinamic Island" folder in Drive. The Google connection is shared with the Calendar tab; see
[calendar.md](calendar.md).

## Actions

- Write a note, with a time, a tag and files.
- Edit a note, mark it done, delete it.
- Add a file by the button or by dropping it.
- Open a file in its own app.
- Make a tag and choose its colour.
- Filter by a tag, or switch to the folder view.
- Choose where the notes live, and move them to another account.
- Show timed notes in the Calendar tab.

## Events

One event, drawn on the Closed island page (`0:1`), in the Timer and file group. It is not in the event
catalogue yet; see [events.md](../systems/events.md).

| Event | When | Capsule | Time on screen | After |
|---|---|---|---|---|
| Reminder | A note's time comes, with a sound | A bell, the note's title, its time, and two buttons: Snooze 10 min and OK | At most 30 s | If it is not answered, the notch keeps a bell and the count, such as "1 note" |

The Settings page lists the reminder among the events that still show during quiet hours.

## Settings

The Settings page (`146:1589`) lists Google under Accounts as one connection used by Calendar, Notes and
Drive. Where the notes live is chosen inside the tab.

## Open questions

- How a note is stored in Google: as a calendar event, a Drive file, or both, and how a note moves between
  them when its time is added or removed.
- Where the notes and files of this computer are kept, and in what format.
- How the sentence is read for its time, and in which languages.
- When a card has a box to tick and when it has only a dot.
- How long a done note is kept.
- Whether a note can have more than one tag.
- How snooze works after the first snooze, and whether its length can be changed.
- Whether the reminder can play when the island is hidden or the app is closed.
- What happens to a tag's notes when the tag is deleted.
- How a file is opened safely: which types open in their app, and whether the user is asked first.
- The tab's folder name in `src/tabs/`.
