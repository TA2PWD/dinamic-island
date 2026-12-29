# Timer

Timer has three modes: a timer, a focus timer with breaks, and a stopwatch. A large number shows the time
left, and a ruler under it shows how far the time has run. The layout never changes, in any mode or state.

This document is the plan of the tab, agreed with the user.

## Purpose

- Set a timer in one move: drag the ruler, turn the wheel, type a time, or click a saved duration.
- Run focus rounds with breaks between them.
- Keep up to three timers running at once.
- Time laps with the stopwatch.

## Status

Built. The parts:

| File | Role |
|---|---|
| [`src-tauri/src/timers.rs`](../../src-tauri/src/timers.rs) | Keeps the timers, the focus session, the stopwatch and the tab's choices; tells when a time is up. The rules are plain functions with tests |
| [`src/timers/`](../../src/timers/) | The timers on the web side, outside the tab because the notch and the capsule show them too: `state.ts` the types and what is read from them, `store.ts` `useTimers` and `act`, `text.ts` lengths in words and digits, `Live.tsx` the ring and the time left |
| [`src/tabs/timer/`](../../src/tabs/timer/) | The tab: `Setting`, `Running` and `StopwatchView` are its screens, `ruler.ts` the ruler's rules, with those of the typed time in [`src/timers/typed.ts`](../../src/timers/typed.ts), which the Search tab uses too; `view.ts` which timer is in the large number |
| [`src/assets/theme/ruler.ts`](../../src/assets/theme/ruler.ts), [`styles/tabs/timer.css`](../../src/assets/styles/tabs/timer.css) | The ruler's sizes and the tab's styles |

## Figma

- **Page:** Timer, `37:703`.
- **Tab icon:** a stopwatch; it fills when selected. See the Tab icons page (`135:1670`), number 4.
- **Colours:** work time uses `color/status/progress`; a break uses `color/status/success`. A paused timer
  turns grey.

## Screens

### Setting

The first view.

- On the left, the large number, such as `25:00`.
- On the right, the mode picker: Timer, Focus, Stopwatch.
- The ruler. Up to 60 minutes each line is one minute. After 60 minutes each line is 5 minutes, up to
  3 hours. The part up to the chosen time is coloured.
- The ruler always runs from end to end, here and while a timer runs. Before 0, after the longest time, and after the
  end of a timer of 5 minutes or less, it goes on in faint grey lines without numbers. The rounds have no such lines.
- Under the ruler, what the mode needs: the saved durations in Timer mode, what the ruler sets in Focus mode
  (see [Setting up focus](#setting-up-focus)).
- The saved durations are chips, each with an optional name, such as "Tea 3 min" or "45 min", with a plus
  button after them. There are at most five; when there are five, the plus hides.
- On the right, the sound button and Start.

### Setting up focus

In Focus mode four chips stand under the ruler, and the selected one says what the ruler and the large number
set. The values are remembered.

| Chip | The ruler | At first |
|---|---|---|
| Focus | Minutes, in the work colour. Selected when the mode is picked | 25 min |
| Break | Minutes, in the break colour; the number is green too | 5 min |
| Long break | The same as Break | 15 min |
| Rounds | One line per round, 1 to 8. The number reads "4 rounds" | 4 |

Start begins the first round, whichever chip is selected.

### Running

- The large number counts down in the work colour.
- Next to it, the other running timers as small chips (name and time left), and a dashed New chip that
  sets up another timer. Up to three timers run at once; the New chip hides when there are three.
- On the right: the mode's name, such as "Focus", and the time it ends, such as "ends at 20.22". In focus
  mode, a row of short bars shows the rounds: done, in progress, and still to come.
- On the ruler, the bright lines are the time left and the dim lines the time that has run.
- Buttons: +1 min, +5 min and +10 min on the left; sound, restart, stop and Pause on the right.

### When focus ends

- The number shows `00:00`. On the right: "Focus finished", and the question "Shall we take a break?".
- The break does not start by itself. The tab waits like this until the user answers.
- Buttons: +5 min focus, Skip break, and a break button with its length, such as "5 min break".
- After the last round the question is about the long break, and End takes the place of Skip break. When the
  long break is over the session is over; it shows as a timer whose time is up.

### Setting the time

All of these happen on the setting screen.

| Interaction | Result |
|---|---|
| Drag the ruler or turn the wheel | The time changes. It snaps lightly to multiples of 5 |
| Click the number and type | Accepts "90", "1 h 20 min" or "until 21.30". The right side shows when it will end and that Enter starts it. Past 3 hours it says so instead, and Enter does nothing |
| Click a saved duration | It starts at once |
| Click the plus | It asks for a name, and saves the ruler's time as a new duration chip |
| Right-click a saved duration | The chip turns into Delete. A click on it deletes the duration; a click anywhere else leaves it |
| Click the sound button | No sound plays when the time is up. The choice is remembered |

### Special states

| State | What shows |
|---|---|
| Break | The colour turns green. The right side says "Break" and the round that comes next, such as "Then round 4". Buttons: +1 min, +5 min, sound, End break, Pause |
| Break over | "Break finished" and "Round 4 ready". The new round also waits for a click. Buttons: +5 min break, End, Start round 4 |
| Paused | The colours turn grey, and Pause becomes Continue. The right side says "Paused" |
| Time is up | The number blinks, and a short sound plays if sound is on. The right side shows the timer's name and how long ago it ended, such as "Oven finished, 1 min ago". Buttons: +1, +5 and +10 min, sound, Again, OK |
| Several timers | Clicking a small chip swaps that timer with the one in the large number. One whose time ends after that comes to the front by itself |
| Stopwatch | The last three laps replace the ruler: the running lap in the work colour, then the two before it. Buttons: Lap, restart, Pause |

### With the setting screen or the stopwatch open

The timers that run show as small chips under the mode picker, and a click on one goes back to it. A running
stopwatch is a small chip too, without its time. Picking Focus while a session exists shows the session.
With three timers Start is off, but a timer whose time is up makes room for a new one. These chips are not in Figma.

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Timer Ruler` | Setting; long time; running; short time; paused; break; finished; setting a break; setting the rounds |
| `Timer Mode Tabs` | Timer, Focus or Stopwatch selected |
| `Duration Chip` | Normal; selected; selected for a break; about to be deleted |
| `Second Timer Chip` | One state |
| `New Timer Chip` | One state |
| `Timer Button` | Main; break; secondary. Main and break are both white: the number and the ruler carry the colour |
| `Timer Icon Button` | One state |

With them are the tab's icons: restart, stop, play, pause, sound, sound off, lap (a flag) and plus.

## Data

The tab keeps its own data; it reads nothing from outside.

| Data | Notes |
|---|---|
| The running timers: mode, name, length, end time, paused or not | Up to three |
| The focus setup: focus, break and long break lengths, and the number of rounds | Remembered |
| The focus session: which round, and whether it is work or a break | One session at a time |
| The saved durations: length and an optional name | At first: Tea 3, Pasta 8, 45 and 60 min |
| Sound on or off | Remembered |
| The stopwatch: when it started, paused or not, its laps | All laps are kept until it is reset; the last three are shown |

### Rules

- **Each timer has its own mode,** but only one of the three can be a focus session.
- **The stopwatch is apart.** There is one, it does not count towards the three, and it runs beside them.
- **Names.** A timer started from a saved duration takes its name. One set by hand is called "Timer".
- **The end time counts, not the ticks.** A timer keeps running while the computer sleeps and while the app is
  closed, and so does the stopwatch. One that ended meanwhile shows on return as finished, with how long
  ago, and plays no sound.
- **Restart in a focus session** starts only the round again. Stop ends the session.
- **Sound.** One short sound that comes with the app, played once. It cannot be changed.

Home shows a running timer in its "up next" row; see [home.md](home.md).

## Actions

- Start, pause, continue, restart and stop a timer.
- Add 1, 5 or 10 minutes to a running timer.
- Start a break, skip it, lengthen it, or end it. Start the next focus round.
- Save a duration with a name.
- Turn the sound off and on.
- Record a lap with the stopwatch.

## Events

Three events, drawn on the Closed island page (`0:1`), in the Timer and file group; see
[events.md](../systems/events.md).

| Event | Capsule | Time on screen | After |
|---|---|---|---|
| Timer set | A ring with the time left, and the mode with its length, such as "Focus, 25 min" | 4 s | The notch keeps a ring and the time left |
| Time is up | A bell, "Time is up", the timer's name and length, and a close button | At most 30 s; it goes at once when closed | Nothing stays |
| Break finished | The same event as time is up: "Break finished", "Round 4 ready", and a Start button. Not in Figma | At most 30 s | Nothing stays |
| Focus finished | A bell, "Focus finished", "Shall we take a break?", and two buttons: Skip and the break, such as "5 min break" | At most 30 s | If there is no answer, the question waits in the notch: "Break?" |

A press on one of these capsules opens the island at this tab. A button on it answers without opening the island.
When the timer is answered in the tab, its capsule goes too.

In full screen the sound still plays; the capsule does not show, and the event goes to the missed list. The
rank of the events and of the traces is in the "when an event arrives" rules on the Closed island page.

## Settings

The Settings page (`146:1589`) touches the timer in two places, both in quiet hours:

- "While focusing" is a quiet-hours choice: the island stays quiet during a focus round, and the quiet
  lifts when the timer ends. It is on by default: `quiet.whileFocusing` in
  [settings.md](../systems/settings.md).
- The timer is one of the events that still show during quiet hours.

The tab's own choices (sound, saved durations, the focus setup) stay inside the tab.

## Background work

The Rust side keeps the timers, the focus session and the stopwatch, because nothing inside a tab runs while the
island is closed; see [tab-framework.md](../systems/tab-framework.md). It writes them to
`timers.json` in the app's local data folder, so they are still there after the app is closed, and tells the web side
when a time is up. A file that cannot be read is set aside, as with the settings.

## Testing

- `timers.rs`: the actions, the limits, the focus session's steps, a time that ended while the app was closed.
- `src/timers/state.test.ts`, `src/tabs/timer/timer.test.ts`: the time left, the rounds, the laps, the texts, the
  ruler, the typed time, and which timer is in front.

In a plain browser the buttons do nothing; set a state from the console:

```js
dispatchEvent(new CustomEvent("timers", { detail: { sound: false } }))
```

## Open questions

None.
