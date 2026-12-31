# Calendar

Calendar shows the month on the left and the selected day on the right. The month never moves; the right
side switches between the day's events, an event's details, the add form, and the Google accounts.


## Purpose

- See today's events and the rest of the month in one look.
- Join an upcoming meeting with one click.
- Add an event by typing one sentence.
- Bring the events of several Google accounts, and of this computer, together in one list.

## Status

Built. Two real Google accounts, one of them of a company, have been connected and show together. Adding,
changing and deleting events have been tried by the user and reach Google. The parts:

| File | Role |
|---|---|
| [`src-tauri/src/google.rs`](../../src-tauri/src/google.rs) | The Google accounts: signing in, the permissions, asking Google. Shared by every tab that needs Google |
| [`src-tauri/src/sign_in.rs`](../../src-tauri/src/sign_in.rs) | Signing in on a page of the browser, shared with Spotify |
| [`src-tauri/src/calendar.rs`](../../src-tauri/src/calendar.rs) | The calendars and events, those of this computer, syncing, and the reminders |
| [`src/calendar/`](../../src/calendar/) | The calendar on the web side: `state.ts` what can be read from it, `sentence.ts` reading a sentence, `text.ts` its texts, `store.ts` the calendars and the day on show |
| [`src/google/`](../../src/google/) | The Google accounts on the web side |
| [`src/tabs/calendar/`](../../src/tabs/calendar/) | The tab: `CalendarPanel` decides what the right side shows; `form.ts` what the form will save; `useDrag` carries an event to a day, and `Carried` is its card; `Events` are the rows of a day, `Strip` the row at the bottom |
| [`styles/tabs/calendar.css`](../../src/assets/styles/tabs/calendar.css) | The tab's styles |

## Figma

- **Page:** Calendar, `33:703`.
- **Tab icon:** a calendar; it fills when selected. See the Tab icons page (`135:1670`), number 3.
- **Motion:** the "Geçişler" section, `603:1728`.
- **Colours:** each calendar has its own colour, shown as dots in the month and as the line beside an
  event. The time left before an upcoming event uses `color/accent/notification`. In the add form, the
  date and time the app understood are shown in `color/status/info`.

## Screens

Every scene keeps the month on the left. Only the right side changes. The steps to a Google project are the exception: they
take the whole tab, and are not drawn in Figma.

### Movement

What changes slides in 220 ms while the old one slides out the other way ([`Swap`](../systems/ui.md#components)):

- Another day or month comes from the right when it is later, and from the left when it is earlier.
- On the right side a view that is further in, such as an event, the form or the accounts, comes from the right; going back
  comes from the left.

The rest was chosen by the user on 2026-12-31 and drawn first. The scenes and their timings, also those of what is told above, are in the
"Geçişler" section of the page (`603:1728`); in the code they are `CALENDAR` in `island.ts` and `--motion-calendar-*` in `motion.css`. What
changes while the tab is hidden does not move when it is shown. What is only there at times comes and goes with
[`useComes`](../../src/ui/useComes.ts), and the rows move with [`useCardMoves`](../../src/ui/useCardMoves.ts).

- **The selected day:** the grey circle glides to the day that is clicked. While today is selected it stands under today's circle.
- **An event that is added, deleted or taken back:** its row grows in or shrinks away, and the others glide to their new places. After the form or
  the details, the day first shows its events as they were, and 120 ms later as they are: otherwise the row would move unseen.
- **The dots in the month** grow in with the first event of a day and shrink away with the last, also when a calendar is turned off or on.
- **The row at the bottom** (deleted, connection lost) rises 12 px as it fades in, and sinks the same way. The list makes room for it softly.
- **Dragging an event:** its row dims and a card grows beside the pointer; the day under the pointer gets a ring. Dropped on a day, the card shrinks
  into it; dropped elsewhere, it glides back to its row.
- **The Today button** grows in when another month is shown, and shrinks away.
- **The add form:** when the sentence changes a chip, its text crossfades and its width glides. The reminder grows in with the first time. The ground of the
  selected calendar crossfades.
- **An event about to start:** its card fades in and Join grows in; the digits of the minutes roll. An event that is over dims slowly.
- **The warning dot** on an account's letter grows in, and shrinks away once the account is connected again.

### Month

- The header shows the month and year, with arrows to the previous and next month.
- Weeks start on Monday. Days of the next and previous months are dimmed, and weekend days are in the
  secondary text colour.
- Today is a filled circle. Another selected day has a grey circle.
- A small dot under a day means it has events. The dot takes the colour of the day's first event. Today has none: its events
  are the first view.
- Clicking a day opens its events on the right.

### Day

The first view.

- A header: "Today" or the weekday, then the full date.
- On the right of the header: one letter per connected account, stacked on top of each other, then a
  plus button. The letters open the accounts; the plus opens the add form.
- One row per event: a line in the calendar's colour, the title, and the start and end time.
- Events that are over are dimmed.
- An upcoming meeting is raised on a card. It shows the minutes left, such as "10 min", and a Join
  button.
- The events of every account that is turned on are shown together.

### Adding an event

Opens from the plus button.

- A text field where the event is written as one sentence, such as "Dentist appointment tomorrow 14.00".
  The app reads the date and time from the sentence and colours that part.
- Under the field, three chips: the date, the start and end time, and the reminder (such as "10 min
  before"). Clicking a chip changes it by hand; see [The sentence](#the-sentence).
- A row of calendars, each with its colour dot; one is selected.
- Cancel and Add buttons.
- The day the event will go to is selected in the month.

### Accounts

Opens from the account letters.

- A header with a back arrow, "Accounts", and when the accounts were last synced, such as "synced 2 min
  ago".
- One row per Google account: a letter, the account's name and address, a switch that shows or hides its
  events, and an arrow. Clicking the row opens that account's calendars.
- A row for this computer: events that belong to no account, with its own switch. It has a single calendar, so it has no
  arrow, unlike in Figma.
- A last row to add a Google account. It says that it opens in the browser.

### With the pointer

| Interaction | Result |
|---|---|
| Click an event | Its details open: the title, the date and time, the calendar and its account, and when it reminds. Buttons: Delete, Edit and Join |
| Delete an event | A row says the event was deleted, with an Undo button, for 5 seconds. Only then is it deleted at Google |
| Drag an event onto a day in the month | The event moves to that day. Its time stays the same |
| Start typing in the day's view | The add form opens. A click on an empty day gives the island the keyboard for it |
| Move to another month | A Today button shows in the month's header. One click returns to today |

### Special states

| State | What shows |
|---|---|
| Empty day | "This day is empty", a hint to start typing or add below, and an Add event button |
| Many events | Events that last all day are at the top; the rest scroll with the wheel |
| Same event in two accounts | It shows once, and its line has both calendars' colours |

### Google connection

The password is never typed on the island; permission is given on Google's page in the browser.

| State | What shows |
|---|---|
| Not connected | Shown on the first open. It explains that connecting keeps the events the same as on the phone, and that the tab also works without connecting, with the events kept only on this computer. Buttons: Connect to Google, and Continue without an account |
| Waiting for approval | Until permission is given in the browser: a spinner, a line asking the user to choose the account on Google's page, and that Calendar and Notes are connected together. A Cancel button |
| Connection lost | A warning dot shows only on the lost account's letter. A warning row names the account, with a Reconnect button |
| An account's calendars | The account with a Remove button, then each calendar with its colour and a switch. Calendars are turned on and off one by one |
| Removing an account | It asks first. The question says the events stay in Google and only stop showing on this computer; for the account where the notes live, also that the notes are only on this computer from then on. Cancel and Remove buttons |

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Month Calendar` | Today; another day selected; another month |
| `Calendar Side` | Day; empty day; many events; deleted; connection lost; details; not connected; waiting for approval; calendars; accounts; remove account; same event |
| `Event Row` | Normal; upcoming; past |
| `Event Form` | One state |

With them are the tab's icons: plus, and computer (for the events of this computer).

## Google

### The connection

- As with Spotify, each user brings a Google project of their own
  ([decision 038](../planning/decisions.md#038-each-user-brings-their-own-google-project)). The steps are in
  [google.md](../user/google.md), and the tab shows them the first time.
- The project gives a client ID and a client secret. One pair serves all of the user's accounts, and every tab that uses
  Google. The ID is in `google.json`; the secret and each account's permission are in Windows Credential Manager, under
  `Knoll/Google`.
- Signing in is Google's page in the browser, with PKCE. Its answer comes to a port of this computer that is open only
  meanwhile.
- An account is connected once, for every part of the island that uses Google
  ([decision 058](../planning/decisions.md#058-a-google-account-is-connected-once-for-everything)). The permissions asked for: the
  address of the account, reading the list of calendars, reading and changing events, and two for the notes; see
  [notes.md](notes.md#in-google). What the user leaves out on Google's page only stops the part that needs it. YouTube Music is not
  among them: it has a sign-in of its own. The "Notes" calendar of the account where the notes live shows here only
  when the Notes tab says so, and never reminds from here.
- Removing an account takes the permission back at Google too, and deletes what was kept of it here.

### Adding a part that uses Google

1. Add it to `Service` and `ALL` in [`google.rs`](../../src-tauri/src/google.rs), with the permissions and the APIs it needs, and to
   `Service` in [`state.ts`](../../src/google/state.ts). The sign-in and the first step of the setup then ask for them too.
2. Ask `account.serves(Service::…)` before using an account. One connected earlier did not allow the new part yet: offer to connect
   it again, with `add` and the part as `service`.
3. Tell it of changed accounts, in `google::Keeper::new` in [`lib.rs`](../../src-tauri/src/lib.rs).

### Syncing

- Every 5 minutes, when the tab is opened, after a change, and when the computer wakes. After a failure, every minute.
- Read are the events from 3 months ago to 12 months ahead. A day outside of that says so instead of looking empty.
- What was read last is kept in `google-calendar.json`, so that it shows at once at the start and without internet.
- When a sync fails, a row under the day says so and the events of Google cannot be changed until one works. Those of this computer
  always can.
- An event the user has declined is left out.

### Changing

- An event is only read when someone else organises it, when its calendar is only shared for reading, and when Google made
  it (a birthday).
- Of a repeating event, deleting and editing touch only the one that was picked. Making a repeating one is left for later.
- Guests get no e-mail about a change made here.

## Events of this computer

They are in `calendar.json`, in the island's folder, and need no account. Moving them to an account is left for later.

## The sentence

[`sentence.ts`](../../src/calendar/sentence.ts) reads it on the computer, in the language of the interface.

| Read | Examples |
|---|---|
| A day | "yarın", "cuma", "haftaya salı", "3 gün sonra", "25 Aralık"; "tomorrow", "next Friday", "in 3 days", "25 December" |
| A time | "14.00", "saat 9'da", "akşam 8", "9-10", "9.30 - 11", "14.00 2 saat"; "2pm", "at 9", "from 9 to 10", "2pm for 2 hours" |
| The whole day | "tüm gün"; "all day" |

- Without a day, it is the day selected in the month. Without a time, the event lasts all day. Without an end, it lasts an hour.
- An hour from 1 to 6 that says nothing of the time of day is taken as the afternoon; "03.00" is taken as written.
- When an event is edited, its name is only its name: "Cuma sunumu" does not move it to Friday. The chips change its time.
- A chip that is changed by hand wins over the sentence. The date and time chips are fields that understand the same
  words; a click on a day in the month sets the date too. A click on the reminder chip goes to the next choice.

## Choices

- **The calendar of a new event** is the last one used. The first time it is the main one of the first Google account, or this
  computer without one.
- **Join** knows Google Meet, Zoom and Microsoft Teams. The link is taken from the event's meeting, its place or its
  description, and only an address of these services is ever opened. The button shows from 10 minutes before until the end.
- **The same event in two accounts** has the same identity at Google and the same start. It shows once, with both colours.

## Actions

- Add an event from a sentence, and change its date, time, reminder and calendar.
- Edit an event, delete it, and undo the delete.
- Move an event to another day by dragging it.
- Join a meeting.
- Show or hide an account, and show or hide each of its calendars.
- Connect a Google account, reconnect a lost one, and remove one.
- Use the tab without an account, with the events kept on this computer.

## Events

One event, drawn on the Closed island page (`0:1`), in the Notification, calendar and weather group; see
[events.md](../systems/events.md).

| Event | When | Capsule | Time on screen | Trace |
|---|---|---|---|---|
| `event-soon` | At the event's own reminders: those set in Google, or 10 min before for one made here | A calendar icon, the title, "starts in 10 min", and Join when it has a meeting | 5 s | None |

- An event without a reminder is not told, and neither is one that lasts all day.
- It shows in quiet hours and during a focus round too: the user asked to be reminded.
- A reminder that came while the computer was off or asleep is told once it is back, if the event has not started yet.

## Settings

The Settings page (`146:1589`) lists Google under Accounts as one connection with its address, the
number of other accounts, and what it is used for: Calendar, Notes and Drive. The Settings page says
credentials are kept in Windows Credential Manager. The tab's own settings (calendars, accounts) are
inside the tab.

## Testing

- `calendar.rs`: dates and time zones, reading Google's calendars and events, meeting addresses, reminders, accounts that are
  gone. `google.rs`: the sign-in page, permissions, refusals. `google_refuses_a_made_up_client` asks the real service, by hand:
  `cargo test --lib google_refuses -- --ignored`.
- `calendar.test.ts`: the month, the day, the same event twice. `sentence.test.ts`: the sentences in both languages.
  `form.test.ts`: what the form saves.
- In a plain browser, set the state from the console, such as
  `dispatchEvent(new CustomEvent("calendar", { detail: { started: true } }))`, and `"google"` for the accounts.

## Known gaps

- A project in "Testing" loses its permission every seven days, and Google publishes one only with a public home page, privacy
  policy and terms; see [google.md](../user/google.md#connecting-again-every-seven-days).
- Events that last all day do not remind.
- An event cannot be moved to another calendar.
- The sizes `--size-calendar-*` have no variables in Figma yet.

## Open questions

None.
