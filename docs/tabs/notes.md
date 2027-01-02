# Notes

Notes are short cards. A note can have a time; when the time comes, the island reminds the user with a
sound. Tags give the cards their colour and also open like folders. Files can be added to any note.

## Purpose

- Write a note in one sentence, with its time and tag in the same sentence.
- Be reminded when a note's time comes, once or again and again.
- Keep files with the note they belong to.
- Keep the notes in one place: a Google account or this computer.

## Status

Written on 2026-12-24. The rules have tests, and the screens and the capsule have been seen in a plain browser with sample
notes. The user has connected a real Google account: adding, changing and
deleting notes here reaches the calendar and Drive, and a time changed on the phone comes back. Reminding with its
sound, snooze and OK, moving to another account, and dropping files from File Explorer and the desktop work too.

The motion was written on 2027-01-01 and looked at frame by frame in a browser with sample notes. It has not been tried in the installed app yet.

## Files

| File | Role |
|---|---|
| [`src-tauri/src/notes.rs`](../../src-tauri/src/notes.rs) | The notes, tags and files, what can be done with them, and the reminders |
| [`src-tauri/src/notes_sync.rs`](../../src-tauri/src/notes_sync.rs) | Google: what goes there, what comes from there, moving to another account |
| [`src/notes/`](../../src/notes/) | The notes as the web side reads them (`state.ts`, `store.ts`), reading a sentence (`sentence.ts`), and the texts of times and repeats (`text.ts`) |
| [`src/tabs/notes/`](../../src/tabs/notes/) | The screens. `NotesPanel.tsx` decides which one shows |
| [`notes.css`](../../src/assets/styles/tabs/notes.css) | The styles |

## Figma

- **Page:** Notes, `45:757`. **Motion:** the "Geçişler" section, `634:2510`.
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
- A card shows the title, the time with a bell, and the number of files with a paperclip. A note with a time has a
  box to tick; one without has a dot in the tag's colour. A repeating note has a small repeat icon beside its time.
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
- Clicking the time chip shows a box over the note: the time, typed as in a new note, the repeats, and Remove time. A time
  that cannot be read shows a warning, and the note keeps the one it had.
- On the right, the files. A photo shows as a preview; other files show as rows with their type, name
  and size. Clicking a file opens it in its own app.

### Writing and editing

| Scene | What happens |
|---|---|
| New note | Typing in the cards or a folder starts one too. Shift+Enter begins a second line, which becomes the text; Enter saves. The note is written as one sentence, such as "tomorrow at 9 oil change #car". The time and the `#` tag are picked out of the text and coloured. Under the text: the tag chip, the time chip and Add file. A Save button at the top |
| Picking a tag | Typing `#` lists the matching tags; Enter picks the first. A name that does not exist becomes a new tag |
| Dropping a file | Files carried onto the island open this tab when the island was left on it; else the [Shelf tab](shelf.md) opens, and its [Add to a note](tailscale.md#dropping) makes a new note. Dropped on a card or into an open note, they are added to it. Dropped on empty space, they make a new note with the first file's name. A link or a text always makes a new note, or goes into the one being written |
| New tag | A name and a row of the seven colours. The note cards and the folder take the chosen colour |
| Editing a tag | Right-clicking a tag opens the same screen, with a delete button beside Save |
| Repeating note | The repeat is picked out of the sentence with the time. A repeat chip shows beside the time chip |
| Picking a repeat | Clicking the repeat chip shows the choices: none, every day, weekdays, days of the week, every month, every year. The days show only while days of the week is selected |

### Special states

| State | What shows |
|---|---|
| Overdue | The note moves to the front, and its time turns red |
| Done | The box is ticked, the card dims and moves to the end |
| First open | Only the New note card, with the hint "Write, set a time, drop a file" and an example sentence |
| No internet | Notes and reminders keep working, and sync later. The account button shows a warning dot, and a tip says how many notes will sync when the internet is back |
| The list is locked | In place of the tags: the older notes are open in another program and do not remind until they can be read, and Refresh. New notes can be written, and remind |
| Drive is full | Notes with a time go on syncing. The account button shows a warning dot, and its tip and the account screen say that the rest waits for room |

### Motion

Chosen by the user on 2027-01-01 and drawn first: eighteen scenes with their timings, in the "Geçişler" section. In the code they are `NOTES` in `island.ts` and
`--motion-notes-*` in `motion.css`; the slides are `SWAP` and the cards `CARDS`. What changes while the tab is hidden does not move when it is shown.

- **Opening a note:** its card grows into the screen and the title flies to its new place; what is in the note comes one after the other. Going back, the screen shrinks
  into the card. The New note card grows into the field in the same way ([`useStage`](../../src/tabs/notes/useStage.ts)).
- **Saving a new note:** the field shrinks into the place of the new card, and the others make room.
- **The folders:** each card goes into the folder of its tag as the folders come, and comes out of it on the way back. A folder that is opened swells, and its notes come out.
- **The other screens** slide: a deeper one comes from the right, going back from the left.
- **Ticking:** the box fills, the tick is drawn as a line, and the card dims. It stays where it was for half a second, so that the tick is seen, and then glides to the end
  ([`useHeld`](../../src/tabs/notes/useHeld.ts)). A repeating note rolls to its next time then.
- **The cards** glide to their new places when one comes, goes or is ticked, and with another tag ([`useCardMoves`](../../src/ui/useCardMoves.ts)). A new one grows in, one
  that is gone shrinks away. Those of other tags dim.
- **The times and the numbers of files** on the cards roll ([`Digits`](../systems/ui.md#components)). The colour of a time that is near comes softly, and an overdue one turns red.
- **Writing a sentence:** the ground of a word that was understood opens from left to right. Its chip grows in, and the others slide aside.
- **Lists and boxes** open from what they belong to: the tags and the time from their chips, the matching tags from the `#`, the repeats from theirs.
- **One ground** glides to what is chosen: the tags at the top, the view, the repeat and the account ([`Ground`](../systems/ui.md#components)).
- **Files over a card:** it swells and the rest dims. When they are dropped it dips, and the paperclip grows in or its number rolls. In an open note a new file
  grows in, a deleted one shrinks, and the others glide.
- **The colour of a tag:** the ring grows around the new one and shrinks around the old one.
- **Under the pointer** the ground lights up softly; a card and a folder give way a little while they are pressed.
- **When a locked list can be read again**, its cards grow in one after the other ([`useCameBack`](../../src/ui/useCameBack.ts)). What the row
  itself does is in [`Locked`](../systems/ui.md#components).
- **When something is wrong with the account**, the warning dot of its button grows in, and shrinks away when it is over. On the account
  screen the warning slides into the place of the switch, and the button that helps grows in.

### Google account

The account button left of the view switcher opens this. Accounts already connected in the Calendar tab
are ready here.

| Scene | What shows |
|---|---|
| First connection | "Where should the notes live?" The notes live in one place, chosen here: a Google account, or this computer (then they do not show on the phone). A row adds a Google account in the browser. A side panel says what is used: a "Notes" calendar in Google Calendar for timed notes and their tags, and a "Knoll" folder in Drive for plain notes and files. It says the app cannot see the rest of Drive. A Connect button |
| Only on this computer | The computer is chosen. The side panel says that reminders ring here and do not show on the phone. Choosing an account brings the Connect button |
| Connected | The same choice, with when it last synced, and a switch to also show timed notes in the Calendar tab. It is on from the start; one that was turned off stays off in another account |
| Drive is full | A warning under what is used says what waits for room. No button: the connection is fine |
| The Drive API is off | The warning says so. A button at the top right opens the API's page in the browser |
| The permission ended | The warning says so, and that the notes go on here. A Connect again button at the top right. The same when the account did not allow what the notes need |
| Changing the account | It asks first; nothing moves before the user agrees. The question says how many notes and files move to the other account. For a work account it warns that the company manages it, and the notes may be lost on leaving the job. Cancel and Move buttons |

## Rules

### The sentence

The reader of the Calendar tab is used, in the language of the interface; see
[calendar.md](calendar.md#the-sentence). For a note:

- A time without a day is today, or tomorrow if it has passed.
- A day without a time reminds at 09.00.
- "in 20 min" counts from now.
- A repeat is read too: "every day at 22.00", "every Tuesday and Friday at 9".
- A note has at most one tag. A tag of several words is written with `_`: `#Ev_işleri`.
- A note of today without a time reminds at the next full hour once 09.00 has passed.

### Repeating

- Every day, on weekdays, on chosen days of the week, every month or every year. There is no end date.
- Ticking the box moves the note to its next date; it does not end the note.
- One that is not ticked shows as overdue, and reminds again at its next time.
- Deleting it deletes all of its dates.

### Reminding

- Snooze is always 10 minutes, as often as the user wants.
- In full screen only the sound plays, and the reminder goes to the missed list.
- A reminder that came while the app was closed shows at the next start, without a sound.

### Done and deleted

- A done note stays dimmed at the end for 7 days. Then it is deleted with its files, at Google too.
- Deleting a note asks nothing; Undo shows for 5 seconds.
- Deleting a tag, from its own screen, keeps its notes. They become untagged.

### Files

- A copy is kept with the note, so the note stays whole when the original is gone. A file can have 100 MB at most.
- Documents and pictures open in their own app. Files that can run, such as `.exe`, `.bat` and `.ps1`, are never opened;
  they are shown in their folder.

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Note Card` | One per tag colour |
| `Folder Card` | One per tag colour |
| `Note Tag` | Each colour, and no colour; normal and selected |
| `Note Time` | Normal; near; past; each with or without the repeat icon |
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

### On this computer

The list of notes is sealed by Windows for this user (DPAPI), as the clipboard's is. The files lie unsealed, because other
apps open them. All notes are kept here even when they live in Google, so the tab and its reminders work without internet.

They are in the `notes` folder beside `settings.json`. A list that cannot be read is moved to `notes.broken`. One that
another program has locked is left alone, and what is written meanwhile is kept in `notes.waiting`; the list is looked at again
whenever the island opens. The files of the notes stay in both cases. See [Sealed lists](../systems/architecture.md#sealed-lists).

A time is kept as what the clock on the wall shows, in minutes since the start of 1970, so 09.00 stays 09.00 in another time
zone. `wallOf` and `dateOf` in `state.ts` change it to a date and back.

### In Google

| What | Where |
|---|---|
| A note with a time | An event in a "Notes" calendar, its text in the description. The phone reminds at its time too |
| A note without a time, and all files | The "Knoll" folder in Drive |

- A note moves between the two when its time is added or removed.
- Changes go both ways: a title, text or time changed on the phone, or a note deleted there, changes here too. An event added
  to the "Notes" calendar becomes a note. When a note was changed in both places, the last change stays.
- A done note has a "✓" before its title in the calendar. After its 7 days, its files in Drive go to the bin.
- The notes need two permissions: calendars the app made itself, and Drive files it made itself. Every account is asked for them when
  it is connected, in either tab, so Connect here needs no second sign-in. Google asks again only for an account that has not
  allowed them, such as one connected before 2026-12-29. The user turns the Drive API on in their project.
- Connecting an account in the Calendar tab does not move the notes there. The user chooses where they live.
- Google is read every 5 minutes and when the tab is shown; a change here goes 2 seconds later. After a failure it is tried again every minute.
- When Drive is full, the notes that need no room there still go. The files go after all the notes, up to the first without room, and it is
  tried again at the next reading.
- While the project is not published, the permission ends every seven days. Notes and reminders go on here, and sync
  after connecting again.

The connection is shared with the Calendar tab; see [calendar.md](calendar.md#google).

## Actions

- Write a note, with a time, a tag and files. The Clipboard tab makes one of a copied text or link.
- Edit a note, mark it done, delete it.
- Add a file by the button or by dropping it.
- Open a file in its own app.
- Make a repeat, by the sentence or its chip.
- Make a tag, choose its colour, delete it.
- Filter by a tag, or switch to the folder view.
- Choose where the notes live, and move them to another account.
- Show timed notes in the Calendar tab.

## Events

One event, drawn on the Closed island page (`0:1`), in the Timer and file group. Its name is
`note-due`; see [events.md](../systems/events.md).

| Event | When | Capsule | Time on screen | After |
|---|---|---|---|---|
| Reminder | A note's time comes, with a sound | A bell, the note's title, its time, and two buttons: Snooze 10 min and OK | At most 30 s | If it is not answered, the notch keeps a bell and the count, such as "1 note" |

The Settings page lists the reminder among the events that still show during quiet hours.

## Settings

The Settings page (`146:1589`) lists Google under Accounts as one connection used by Calendar, Notes and
Drive. Where the notes live is chosen inside the tab.

## Testing

- `notes.rs`: repeats, reminding, snoozing, done and deleted notes, tags, files that run, names from elsewhere, and a list that is locked or broken, and the switch for the Calendar tab.
- `notes_sync.rs`: repeats and events there and back, and what happens when a note was changed here, there or in both, or Drive is full.
- `notes.test.ts`: the sentence in both languages, order, folders, tags, how times and repeats are written.
- `held.test.ts`: where a note stands that was just ticked or deleted.
- `queue.test.ts`: the capsule of a note and the trace in the notch.
- In a plain browser, `dispatchEvent(new CustomEvent("notes", { detail: { notes: […], tags: […] } }))` fills the tab. Files need
  the real app.

## Known gaps

- Changing or deleting a single day of a repeating note on the phone has no effect here.
- A repeat the tab does not have, such as every two weeks or one with an end, comes as a note without a repeat.
- A tag without notes does not reach Google.
- Moving to another home deletes the old "Notes" calendar and puts the old Drive folder in the bin, after reading both a last time.
