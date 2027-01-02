# Events

An event is something the user should know about now: the connection dropped, the battery is low,
Caps Lock went on. The closed island shows it as a capsule for a few seconds, and some events leave a
trace in the notch. This document follows an event from where it is noticed to what the user sees,
and explains which event shows when several arrive at once.

The rules match the Closed island page in Figma (`0:1`), whose top row gives the priority order.
When they disagree about what the user sees, Figma is right; see [figma.md](../design/figma.md).

## Purpose

- Notice what happens to the computer, and tell only what changed.
- Show one event at a time, the most important first, without losing the others.
- Do not tell what the user already sees: in the window in front, or in the tab on show.
- Keep quiet when the user asked for it, and keep what they missed for later.
- Leave a lasting fact, such as being offline, visible in the notch.

## Files

| File | Role |
|---|---|
| [`src-tauri/src/signals.rs`](../../src-tauri/src/signals.rs) | Reads the computer's state and turns changes into events (`events`, `follow`) |
| [`src-tauri/src/in_front.rs`](../../src-tauri/src/in_front.rs) | What the user looks at: an event of the window in front is not told, and one that was told is taken back |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `battery`, `follow_power`, `Network`, `lock_keys`, `front` |
| [`src/events/catalogue.ts`](../../src/events/catalogue.ts) | Every kind of event and its rules (`RULES`), `rank`, `isImportant`, and the group each is listed in (`GROUP_OF`) |
| [`src/events/switches.ts`](../../src/events/switches.ts) | The ways an event can go (`waysOf`, `wayOf`, `turnEvent`), for the Settings tab |
| [`src/events/queue.ts`](../../src/events/queue.ts) | Which event shows, which waits, which is missed; the notch's trace. Pure |
| [`src/events/useEvents.ts`](../../src/events/useEvents.ts) | Receives events, runs the queue with the time, keeps the timer |
| [`src/events/describe.ts`](../../src/events/describe.ts) | Icon, colour and text of each event and trace; the texts are in [`src/i18n/`](../../src/i18n/) |
| [`src/events/Capsule.tsx`](../../src/events/Capsule.tsx) | The capsule's content |
| [`src/events/MissedPanel.tsx`](../../src/events/MissedPanel.tsx) | The missed list in the open island |
| [`src/assets/styles/events.css`](../../src/assets/styles/events.css) | The capsule's and the missed list's styles |

## How it works

### 1. Noticing (Rust)

`signals::follow` runs on its own thread and rests until `News` comes through its channel:

- `Power`: Windows tells that the charger was plugged in or out, or that the charge changed
  (`win32::follow_power`).
- `Network`: Windows tells that the connection changed (`win32::Network`).
- `Keys`: Caps Lock or Num Lock changed. Windows does not tell of these, so `follow_keys` looks at them every
  `KEYS_EVERY`, on a thread of its own.
- `Announce`: the web side has begun to listen.

It then reads what the news is about, and `events(before, now)` compares it with the last readings and returns
what changed. See [decision 024](../planning/decisions.md#024-windows-tells-of-the-battery-and-the-connection):

| Event | Payload | When |
|---|---|---|
| `offline` | | The connection drops |
| `online` | | The connection comes back |
| `battery-low` | `percent` | On battery, the charge falls to the low limit (20 %), or to `CRITICAL_BATTERY`; or the charger is pulled out below one of them |
| `battery-level` | `percent` | On battery and critical, the charge changes. No capsule: it only updates the number in the notch |
| `charging` | `percent` | The charger is plugged in |
| `caps-lock`, `num-lock` | `on` | The key is pressed |

The timers have a source of their own, `timers.rs`, which sends these on the same `island://event`:

| Event | Payload | When |
|---|---|---|
| `timer-set` | `id`, `timer` | A timer, a round or a break starts |
| `time-up` | `id`, `timer`, `late` | A timer or a break ends |
| `focus-over` | `id`, `timer`, `late` | A focus round ends, and its break waits for an answer |
| `break-began`, `round-began` | `id`, `timer` | A focus round or a break ends, and what comes after it has started by itself. In place of `focus-over` and `time-up` |
| `last-minute` | `id`, `timer` | A minute is left, when the user chose to be told |

`late` is how long ago it ended, in milliseconds, when the computer slept or the app was closed then; else 0.

So does the weather, `weather.rs`, for the primary place; see [weather.md](../tabs/weather.md#events):

| Event | Payload | When |
|---|---|---|
| `rain` | `place`, `offset`, `snow`, `start`, `end` | Rain or snow starts within 3 hours |
| `strong-wind` | `place`, `offset`, `at`, `speed` | Strong wind is expected within 12 hours |
| `frost` | `place`, `offset`, `at`, `temperature`, `fahrenheit` | Frost is expected within 12 hours |

The computer's load, `system.rs`; see [system.md](../tabs/system.md#events). `app` tells two apps apart:

| Event | Payload | When |
|---|---|---|
| `memory-full` | `percent`, `most`, `bytes` | The memory was above 90 % for a minute. `most`: the app that uses the most, with its `bytes` |
| `disk-full` | `drive`, `free`, `freeable` | Less than 20 GB is free, at most once a day |
| `app-hung` | `app`, `name`, `seconds` | An app has not responded for 30 s |
| `app-back` | `app`, `name` | One the user waited for responds again |

The sound, `sound.rs`; see [sound.md](../tabs/sound.md#events):

| Event | Payload | When |
|---|---|---|
| `sound-output` | `name`, `device`, `percent` | Sound goes to another device. `device` is its kind; `percent` is `null` while it is muted |
| `microphone-on` | `app` | An app begins to use the microphone, and none did before |
| `microphone-off` | | The user turned the microphone off in every app |
| `headphones-loud` | `device`, `percent` | The volume of the headphones passes 80 %, while the setting for it is on |

The calendar, `calendar.rs`; see [calendar.md](../tabs/calendar.md#events):

| Event | Payload | When |
|---|---|---|
| `event-soon` | `key`, `title`, `start`, `minutes`, `join` | A reminder of an event has come, and the event has not started yet |

The notes, `notes.rs`; see [notes.md](../tabs/notes.md#events):

| Event | Payload | When |
|---|---|---|
| `note-due` | `note`, `title`, `at` | A note's time has come, or its snooze is over |

The shelf, `shelf.rs`; see [shelf.md](../tabs/shelf.md#events):

| Event | Payload | When |
|---|---|---|
| `shelved` | `count`, `bytes` | Something was put on the shelf and is all there |

Claude Code, `claude.rs`; see [claude-code.md](../tabs/claude-code.md#events):

| Event | Payload | When |
|---|---|---|
| `claude-permission` | `request`, `project`, `folder`, `tool`, `file`, `text`, `whole` | A session waits for a permission |
| `claude-asks` | `session`, `project`, `about` | A session waits for an answer that the island does not give: to a question, a plan, or a permission while the switch is off |
| `claude-done` | `session`, `project`, `files` | A session has ended its turn, and no subagent of it still works. `files`: so many were changed |
| `claude-stopped` | `item`, `project`, `name`, `code` | A background command failed |
| `claude-full` | `resets` | A usage limit is reached |
| `claude-renewed` | | That limit's time has come round |

GitHub, `github.rs`; see [github.md](../tabs/github.md#events). `thing` tells two of a kind apart:

| Event | Payload | When |
|---|---|---|
| `github-broken` | `thing`, `run`, `name`, `repo`, `branch` | A run broke in a chosen repo; only the user's own while only those are listed |
| `github-passed` | `thing`, `name`, `repo`, `took` | A run that the user started passed |
| `github-review`, `github-merged` | `thing`, `repo`, `number`, `title` | A review is asked of the user; the user's pull request was merged |
| `github-mention` | `thing`, `repo`, `number`, `who` | Someone mentions the user |
| `github-issue` | `thing`, `repo`, `number`, `title`, `mine` | An issue is assigned to the user (`mine`), or is new while all are told |
| `github-command` | `command`, `name`, `project`, `code` | A command of a repo on the computer ended by an error, `repos.rs`. `code` is `null` when it gave none |

Tailscale, `tailscale.rs`; see [tailscale.md](../tabs/tailscale.md#events):

| Event | Payload | When |
|---|---|---|
| `tailscale-lost` | | The connection dropped by itself, while the computer is online |
| `tailscale-exit-down` | `device` | The exit node in use does not answer |
| `tailscale-files` | `arrival`, `name`, `count`, `bytes` | Files came with Taildrop. `arrival` and `name` are those of the last one |
| `tailscale-key` | `device`, `tailnet`, `expires` | The key of this computer ends soon; once a day |

And the music, `music.rs`; see [music.md](../tabs/music.md#events):

| Event | Payload | When |
|---|---|---|
| `music-started` | `title`, `artist` | A song starts, another one comes, or a paused one goes on, and it lasts 0.7 s |
| `music-paused` | `title` | The playing song is paused, and it lasts 0.7 s |

Each event goes to the web side as `island://event`, as JSON with a `kind` in kebab case:
`{"kind":"battery-low","percent":9}`.

News is dropped until the web side calls `announce`, which it does once it listens. `announce` makes the
thread read everything, with no previous readings. At the start, only trouble is told: being offline, and a
low battery. A lock key that is already on is not news.

Two readings are forgiving on purpose:

- A battery reading that fails now and then keeps the last charge; it does not count as the battery being
  taken out.
- When Windows gives no answer about the connection, the island counts as online, so nobody is alarmed
  for nothing.

#### The window in front

What happens in the window that typing goes to is not told: the user sees it there. `in_front::Keeper::tell` compares the event
with that window (`win32::front`) before it sends it:

| Event | It is in front when |
|---|---|
| The music's | The player's own app is in front; or its browser is, and the title of the window has the title of the song, so another tab does not count |
| `github-passed`, `github-broken` | The title of the window has the repo and the commit, as GitHub writes it: `deniz/web@f93b589` |
| GitHub's others, except `github-command` | The title has the number and the repo: `#12 · deniz/web` |
| Claude Code's, except the limit's | The window of the session is in front, while "Only tell me when the terminal is in the background" is on |

- **Taken back:** what was told is remembered for 30 minutes. While there is anything, the window in front is compared every 300 ms; once the
  user is there, `island://seen` takes the event away by its number (`told`): its capsule, its place in the queue, and its row in the missed list.
- **A permission** goes on waiting, so it is told each time the user leaves the session's window without an answer, and taken back each time they
  return (`is_away` in `claude.rs`). It sounds only the first time. Opening the island itself does not count as leaving.
- **Always told:** `microphone-on`, even when the app that uses it is in front, because it is about privacy. The computer's, the timers', the notes',
  the calendar's and the weather's events happen in no window.

See [decision 068](../planning/decisions.md#068-what-the-user-already-sees-is-not-told).

### 2. Receiving (web)

`useEvents` listens to `island://event` and feeds each event, with the current time, to the queue in
`queue.ts`. Everything the queue decides is a pure function of its state, the event and the time.

`useIsland` gives the queue a mode:

| Mode | When | Capsules |
|---|---|---|
| `show` | Usually | Appear |
| `quiet` | In quiet hours and during a focus round (the `quiet` setting), and while muted from the [tray](tray.md) | Only important events appear |
| `open` | The island is open | Wait until it closes |
| `hidden` | The island is hidden (full screen) | Go to the missed list |

### 3. The rules of each kind

`RULES` in `catalogue.ts` gives each kind its duration and these properties:

| Kind | Instant | Kept when missed | Ends | Rank |
|---|---|---|---|---|
| `offline` | | Yes | | 0 |
| `tailscale-lost` | | Yes | | 0.5 |
| `tailscale-exit-down` | | Yes | | 0.7 |
| `battery-low` | | Yes | | 1 if critical, else 4 |
| `timer-set`, `break-began`, `round-began`, `last-minute` | | | | 2 |
| `time-up`, `focus-over` | | Yes | | 2 |
| `claude-permission` | | | | 1.5 |
| `note-due` | | Yes | | 2 |
| `event-soon` | | Yes | | 3 |
| `tailscale-files` | | Yes | | 3.2 |
| `claude-asks`, `claude-done`, `claude-stopped`, `github-command` | | Yes | | 3.4 |
| `tailscale-key` | | Yes | | 3.5 |
| `claude-full` | | Yes | | 3.6 |
| `claude-renewed` | | Yes | `claude-full` | 3.6 |
| `disk-full` | | Yes | | 3.8 |
| `app-hung` | | | | 4.8 |
| `app-back` | | | `app-hung` | 4.8 |
| `memory-full` | | | | 4.9 |
| `strong-wind`, `frost` | | Yes | | 5 |
| `github-broken`, `github-review`, `github-mention`, `github-issue`, `github-passed`, `github-merged` | | Yes | | 5.5 |
| `online` | | | `offline` | 6 |
| `charging` | Yes | | `battery-low` | 7 |
| `caps-lock`, `num-lock` | Yes | | | 7 |
| `sound-output`, `microphone-on` | Yes | | | 7 |
| `microphone-off` | Yes | | `microphone-on` | 7 |
| `headphones-loud` | | | | 7 |
| `rain` | | Yes | | 7 |
| `shelved` | | | | 7 |
| `music-started` | | | `music-paused` | 7 |
| `music-paused` | | | `music-started` | 7 |
| `missed` | | | | 7 |

- **Instant:** The answer to something the user just did, or the microphone going on. It shows at once, covers whatever is on show,
  and is never queued or covered itself. While the island is open it is dropped.
- **Kept:** When it cannot be shown, it goes to the missed list. Others are simply dropped.
- **Passing** (`music-started`, `music-paused`, `last-minute`): Tells only of now, so while the island is open it is dropped instead of waiting.
- **Lasting** (`claude-permission`, whose time is `Infinity`): Stays until it is answered. It waits as long as it has to, behind the open or the hidden
  island too, and is never missed.
- **Asks** (`time-up`, `focus-over`, `note-due`, `event-soon`, `claude-permission`, `claude-asks`): Waits for the user, so it is told even when its tab is on show.
- **Joined** (`claude-done`, `claude-stopped` and GitHub's): Several of a kind are one capsule; see [Several of a kind](#several-of-a-kind).
- **Ends:** Arriving removes that kind from the screen and the queue: coming back online takes away a
  waiting `offline` capsule.
- **Rank:** Lower goes first. Equal ranks go in order of arrival.
- **Important** (`isImportant`): `offline`, `tailscale-lost`, `tailscale-exit-down`, the timers' events, `note-due`, `event-soon`, `claude-permission`, `claude-asks`, and `battery-low` at or below `CRITICAL_BATTERY`. Only these
  show in quiet hours.

### 4. Which one shows

When an event arrives (`receive`):

1. The kind it ends, and any older event of the same thing, are removed: one of its own kind and, for a timer, a note or
   something on GitHub, a command or an app, of the same one.
2. If the island is hidden, or it is quiet hours and the event is not important, the event goes to the
   missed list if it is kept.
3. If the island is open, the event waits; an instant or a passing one is dropped, and so is one whose tab is on show, unless it asks.
4. If nothing is on show, it shows. If the capsule on show is of the same kind and joined, it tells of both. Otherwise it covers the current capsule when it is instant, or when
   it has a lower rank and the current one is not instant. The covered capsule goes back to the queue,
   unless it was instant. Otherwise the new event waits.

When a capsule's time is up (`tick`), the waiting event with the lowest rank shows next. An event that
has waited longer than `MAX_WAIT_MS` goes to the missed list instead.

While the pointer rests on a capsule, its time stops. When the pointer leaves, it stays at least
`AFTER_HOVER_MS` more (`release`). A press on the capsule opens the island, and so does resting on it beside
its buttons; see [island.md](island.md#opening-and-closing). A button that answers the event puts the capsule away at once (`answer`);
those of a timer, a note and a request of Claude Code leave by themselves once Rust says that they were answered.

#### Several of a kind

Several joined events of one kind are one capsule: "3 runs broke", with the names of their repos or projects. Those that wait come
together when their turn comes, and one that arrives while the capsule is on show is added and starts its time again. Such a capsule has no
buttons, because what can be done differs from one to the next; it opens the list they are in. In the queue and in the missed list they stay
single (`more` in `Current`), so each can be taken back or missed by itself.

When the timers change (`settle`), a timer's event that is no longer so leaves the screen and the queue: its timer was
answered in the tab, paused or stopped. So does a note's or a request's, once it is answered.

When the mode changes (`changeMode`):

| New mode | What happens |
|---|---|
| `open` | The capsule on show is dropped: opening the island from it means it was seen |
| `hidden` | The capsule on show is dropped, and the waiting events go to the missed list |
| `quiet` | Waiting events that are not important go to the missed list |
| `show`, coming from `hidden` or `quiet` | If anything was missed, a `missed` capsule tells how many |

### 5. Traces in the notch

Some events change a lasting fact that stays visible after the capsule is gone. The notch has room for
one trace (`traceOf`), in this order:

1. Offline: from `offline` until `online`.
2. The charge, while it is critical: from `battery-low` at or below `CRITICAL_BATTERY`, updated by
   `battery-level`, until `charging`.
3. The question after a focus round, until it is answered.
4. The number of notes whose reminder has no answer.
5. The running timer that ends first: a ring and the time left. It is drawn again only when its text changes, once a
   minute, and every second in the last minute.
6. The run on GitHub that started last, while it goes: its time and its name, in place of the clock. `github-running` in `eventsOff` turns it off. It goes before Claude Code because it is over in minutes.
7. The number of sessions of Claude Code that run. It stands in place of the clock. `claude-running` in `eventsOff` turns it off.
8. The number of missed events, until the list is cleared.
9. The music (`musicTrace` in `src/music/state.ts`): a small cover, and moving bars while it plays or a pause icon for
   5 minutes after a pause.

The timers' two, the notes', Claude Code's, GitHub's and the music's are read from those themselves, not from events, so they are right after a restart too.

Without a trace, the processor and the memory can stand in the same place, if the System tab's setting is on, or else the temperature, if the
Weather tab's is.

The trace takes the date's place in the notch; see [island.md](island.md).

### 6. The missed list

The missed list keeps at most `MAX_MISSED` events, the oldest dropped first. One that comes again replaces the older one. Each time the island opens
with anything in it, the list shows first, newest on top, with how long ago each came. It stays until the user
picks a tab, and its Clear button empties it. A click on a row opens the tab its event is about (`tabOf`). The list lives in memory; it is gone when the app quits.
Its design is the "Kaçırdıkların" scene on the Open island page in Figma (`17:703`).

### 7. Turned-off events

Every event goes one of three ways, chosen by its kind:

| Way | In `settings.json` | What happens |
|---|---|---|
| Show | In neither list | As described above |
| Only missed | `eventsOnlyMissed` | No capsule; it goes straight to the missed list. Its trace stays. Only for kinds that are kept (`waysOf`) |
| Off | `eventsOff` | It neither shows nor leaves a trace |

What a turned-off event ends still ends: a turned-off `online` still removes a waiting `offline` capsule and
the offline trace. The sound of Claude Code is silent for a kind that does not show.

`GROUP_OF` gives every kind its group, under the computer or under its tab, together with the two traces that have no event
(`claude-running`, `github-running`). The types make sure that none is left out. `turnEvent` writes a choice to the settings file. The screen for it
comes with the [Settings tab](../tabs/settings.md#events); until then the lists are edited by hand. See
[decision 069](../planning/decisions.md#069-each-event-shows-goes-to-the-missed-list-or-is-off).

### 8. Drawing

`describe` gives each event an icon, a tone, a title and a detail line in the chosen language; for `offline`, the
title says there is no internet and the detail that the connection was lost. A `missed` capsule also has
a Show button. A press anywhere on the capsule opens the island, at the tab the event is about (`tabOf`); the Show button
only says so. Claude Code's, GitHub's and the system's open what they are about inside the tab, too (`wanted.ts` in `src/claude/`, `src/github/` and `src/system/`). A button with an action of its own (such as `act`, `onNotes`, `onGithub`, `onSystem`, `onSound` or `later` in `CapsuleButton`) does it and leaves the island closed. `describeTrace` and
`describeMissed` do the same for the notch and the missed list.

## Adding an event

1. In `catalogue.ts`, add the kind to `IslandEvent`, its rules to `RULES`, its group to `GROUP_OF`, and its place to `rank` if it
   is not the default.
2. In `describe.ts`, add its icon and text; the text itself goes into every file in `src/i18n/`.
3. Send it as `island://event` from Rust, with the same name in kebab case. If it happens in a window, send it with `in_front::Keeper::tell`.
4. Add tests for its rules in `queue.test.ts`, and for how Rust notices it.
5. Check the Closed island page in Figma (`0:1`): the event, its duration and its place in the priority row.

## Rules

- **The queue is pure.** `queue.ts` takes the time as an argument and calls nothing outside, so every
  rule has a test.
- **Tell changes, not states.** Rust sends an event only when a reading changes. At the start, only trouble.
- **One capsule at a time.** Nothing is shown twice: an event replaces an older one of the same thing.
- **An instant event is never in the way.** It answers what the user just did, so it shows at once and is
  never queued; it is not worth keeping for later.
- **Nothing important is lost.** Kept events that cannot be shown go to the missed list and are told when
  the island is back.

## Shared with the other side

| What | Rust | Web |
|---|---|---|
| Event names and payloads | `Event` in `signals.rs` | `Incoming` in `catalogue.ts` |
| Critical battery limit | `CRITICAL_BATTERY` in `signals.rs` | `CRITICAL_BATTERY` in `catalogue.ts` |
| Timers | `Timer` in `timers.rs` | `Timer` in `src/timers/state.ts` |
| The calendar's event | `Told` in `calendar.rs` | `IslandEvent` in `catalogue.ts` |
| The weather's events | `Event` in `weather.rs` | `IslandEvent` in `catalogue.ts` |
| The system's events | `Event` in `system.rs` | `IslandEvent` in `catalogue.ts` |
| The sound's events | `Event` in `sound.rs` | `IslandEvent` in `catalogue.ts` |
| The music's events | `Event` in `music.rs` | `IslandEvent` in `catalogue.ts` |
| Claude Code's events | `Event` in `claude.rs` | `IslandEvent` in `catalogue.ts` |
| GitHub's events | `Event` in `github.rs` | `IslandEvent` in `catalogue.ts` |
| Turned-off events | `events_off`, `events_only_missed` in `settings.rs` | `eventsOff`, `eventsOnlyMissed` in `settings.ts` |
| The way of an event | `Way` in `settings.rs` | `Way` in `switches.ts` |

The low limit (20 %) is in `Battery::alarm` in Rust, and in `src/batteries/state.ts` for the rings of the home page.

## Testing

- `signals.rs`: at the start only trouble is told; the battery is told at the low and critical limits
  only; plugging in and out; a computer without a battery; the connection and the lock keys; the JSON names.
- `in_front.rs`: the title of a page, names that only begin alike, and what is taken back. `music.rs`, `github.rs` and `claude.rs` test their own windows.
- `switches.test.ts`: every event has a group that exists, and the ways each can go.
- `queue.test.ts`: several of a kind, what is taken back, the tab on show, only missed, duration, rank, covering, instant events, replacing, traces, `ends`, the hidden and
  quiet modes, waiting while open and being missed, turned-off events, the pointer holding a capsule, an answered capsule, the timers' events and traces, and Claude Code's requests and trace.
- `src/github/state.test.ts`: GitHub's events, what their capsules open, and its trace.
- `weather.test.ts`: what the capsules of the weather say.
- `src/system/state.test.ts`: what the capsules of the system say and open.
- `src/sound/state.test.ts`: what the capsules of the sound say and open, and what the button of the loud headphones does.
- `timers.test.ts`: what the capsule of a timer says, and what its buttons do.
- `describe.test.ts`: which capsules have buttons, and what one of several says.

In a plain browser (`npm run dev`), send an event from the console:

```js
dispatchEvent(new CustomEvent("island", { detail: { kind: "offline" } }))
```

## Known gaps

- Only the computer's, the timers', the calendar's, the notes', the shelf's, the weather's, the system's, the sound's, the music's, Claude Code's and GitHub's events exist. Others come with their tabs.
- The missed list is lost when the app quits.
- Only the window that typing goes to counts as looked at. A video on a second monitor is told while the user types elsewhere.
- An app from the Store whose window belongs to another program (`ApplicationFrameHost.exe`) is not known to be in front, so its music is told.
- In VS Code the whole window counts as the session's: a permission is not told while the window is in front, even if the panel of Claude Code is closed.
- The sounds of the timers and the notes do not follow `eventsOff`.
- After a long wait behind the open island, a missed event gets no `missed` capsule when the island
  closes; it shows only in the notch's trace and the missed list.
