# Calendar

Calendar shows the month on the left and the selected day on the right. The month never moves; the right
side switches between the day's events, an event's details, the add form, and the Google accounts.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- See today's events and the rest of the month in one look.
- Join an upcoming meeting with one click.
- Add an event by typing one sentence.
- Bring the events of several Google accounts, and of this computer, together in one list.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Calendar, `33:703`.
- **Tab icon:** a calendar; it fills when selected. See the Tab icons page (`135:1670`), number 3.
- **Colours:** each calendar has its own colour, shown as dots in the month and as the line beside an
  event. The time left before an upcoming event uses `color/accent/notification`. In the add form, the
  date and time the app understood are shown in `color/status/info`.

## Screens

Every scene keeps the month on the left. Only the right side changes.

### Month

- The header shows the month and year, with arrows to the previous and next month.
- Weeks start on Monday. Days of the next and previous months are dimmed, and weekend days are in the
  secondary text colour.
- Today is a filled circle. Another selected day has a grey circle.
- A small dot under a day means it has events. The dot takes the calendar's colour.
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
  before"). Clicking a chip changes it by hand.
- A row of calendars, each with its colour dot; one is selected.
- Cancel and Add buttons.
- The day the event will go to is selected in the month.

### Accounts

Opens from the account letters.

- A header with a back arrow, "Accounts", and when the accounts were last synced, such as "synced 2 min
  ago".
- One row per Google account: a letter, the account's name and address, a switch that shows or hides its
  events, and an arrow. Clicking the row opens that account's calendars.
- A row for this computer: events that belong to no account, with its own switch.
- A last row to add a Google account. It says that it opens in the browser.

### With the pointer

| Interaction | Result |
|---|---|
| Click an event | Its details open: the title, the date and time, the calendar and its account, and when it reminds. Buttons: Delete, Edit and Join |
| Delete an event | A row says the event was deleted, with an Undo button. It can be undone for a few seconds |
| Drag an event onto a day in the month | The event moves to that day. Its time stays the same |
| Start typing on an empty day | The add form opens |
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
| Waiting for approval | Until permission is given in the browser: a spinner, a line asking the user to choose the account on Google's page, and that the tab opens by itself when it is done. A Cancel button |
| Connection lost | A warning dot shows only on the lost account's letter. A warning row names the account, with a Reconnect button |
| An account's calendars | The account with a Remove button, then each calendar with its colour and a switch. Calendars are turned on and off one by one |
| Removing an account | It asks first. The question says the events stay in Google and only stop showing on this computer. Cancel and Remove buttons |

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Month Calendar` | Today; another day selected; another month |
| `Calendar Side` | Day; empty day; many events; deleted; connection lost; details; not connected; waiting for approval; calendars; accounts; remove account; same event |
| `Event Row` | Normal; upcoming; past |
| `Event Form` | One state |

With them are the tab's icons: plus, and computer (for the events of this computer).

## Data

What the tab shows. Where it is read is not decided.

| Shows | Notes |
|---|---|
| Events: title, start and end, all day or not, calendar, account | From each Google account that is turned on, and from this computer |
| Calendars: name, colour, on or off | Per account |
| Accounts: name, address, on or off, connection state | |
| A meeting link | For the Join button |
| The reminder time | For the details and the add form |
| When the accounts were last synced | Shown in the accounts view |

Home uses this tab's data for its "up next" row and its week; see [home.md](home.md). The Notes tab can
also show its timed notes here, when the user turns that on; see [notes.md](notes.md).

## Actions

- Add an event from a sentence, and change its date, time, reminder and calendar.
- Edit an event, delete it, and undo the delete.
- Move an event to another day by dragging it.
- Join a meeting.
- Show or hide an account, and show or hide each of its calendars.
- Connect a Google account, reconnect a lost one, and remove one.
- Use the tab without an account, with the events kept on this computer.

## Events

One event, drawn on the Closed island page (`0:1`), in the Notification, calendar and weather group. It is
not in the event catalogue yet; see [events.md](../systems/events.md).

| Event | When | Capsule | Time on screen | Trace |
|---|---|---|---|---|
| Meeting coming up | 10 min before a meeting | A calendar icon, the meeting's title, and "starts in 10 min" | 5 s | None |

## Settings

The Settings page (`146:1589`) lists Google under Accounts as one connection with its address, the
number of other accounts, and what it is used for: Calendar, Notes and Drive. The Settings page says
credentials are kept in Windows Credential Manager. The tab's own settings (calendars, accounts) are
inside the tab.

## Open questions

- How Google is read: the Calendar API, and how often. How the sign-in returns to the app without an
  endpoint open to the outside.
- Whether one Google connection is shared by Calendar, Notes and Drive, as the Settings page suggests, and
  where that shared connection lives in the code.
- Where the events of this computer are stored, and whether they can be moved to an account later.
- How the sentence is read for its date and time, and in which languages.
- Which calendar a new event goes to by default.
- Where the meeting link comes from, and which meeting services the Join button supports.
- What an event's click does: the Event Row's description in Figma says it edits the event; the scene says
  it opens the details.
- How a duplicate event across two accounts is recognised.
- Whether a deleted event of a Google account is deleted in Google at once, or only after the undo time.
- What the tab shows when the sync fails while no account is lost, such as with no internet.
- The reminder: whether the island raises its own reminder or uses Google's.
- The tab's folder name in `src/tabs/`.
