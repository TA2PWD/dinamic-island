# Timer

Timer has three modes: a timer, a focus timer with breaks, and a stopwatch. A large number shows the time
left, and a ruler under it shows how far the time has run. The layout never changes, in any mode or state.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Set a timer in one move: drag the ruler, turn the wheel, type a time, or click a saved duration.
- Run focus rounds with breaks between them.
- Keep up to three timers running at once.
- Time laps with the stopwatch.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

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
- Under the ruler, the saved durations as chips, each with an optional name, such as "Tea 3 min" or
  "45 min". A plus button after them.
- On the right, the sound button and Start.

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

### Setting the time

All of these happen on the setting screen.

| Interaction | Result |
|---|---|
| Drag the ruler or turn the wheel | The time changes. It snaps lightly to multiples of 5 |
| Click the number and type | Accepts "90", "1 h 20 min" or "until 21.30". The right side shows when it will end and that Enter starts it |
| Click a saved duration | It starts at once |
| Click the plus | It asks for a name, and saves the ruler's time as a new duration chip |
| Click the sound button | No sound plays when the time is up. The choice is remembered |

### Special states

| State | What shows |
|---|---|
| Break | The colour turns green. The right side says "Break" and the round that comes next, such as "Then round 4". Buttons: +1 min, +5 min, sound, End break, Pause |
| Break over | "Break finished" and "Round 4 ready". The new round also waits for a click. Buttons: +5 min break, End, Start round 4 |
| Paused | The colours turn grey, and Pause becomes Continue. The right side says "Paused" |
| Time is up | The number blinks, and a short sound plays if sound is on. The right side shows the timer's name and how long ago it ended, such as "Oven finished, 1 min ago". Buttons: +1, +5 and +10 min, sound, Again, OK |
| Several timers | Clicking a small chip swaps that timer with the one in the large number |
| Stopwatch | The last three laps replace the ruler: the running lap in the work colour, then the two before it. Buttons: Lap, restart, Pause |

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Timer Ruler` | Setting; long time; running; short time; paused; break; finished |
| `Timer Mode Tabs` | Timer, Focus or Stopwatch selected |
| `Duration Chip` | Normal; selected |
| `Second Timer Chip` | One state |
| `New Timer Chip` | One state |
| `Timer Button` | Main; break; secondary |
| `Timer Icon Button` | One state |

With them are the tab's icons: restart, stop, play, pause, sound, sound off, lap (a flag) and plus.

## Data

The tab keeps its own data; it reads nothing from outside.

| Data | Notes |
|---|---|
| The running timers: mode, name, length, end time, paused or not | Up to three |
| The focus rounds: which round, how many in all, the break's length | |
| The saved durations: length and an optional name | Added from the plus button |
| Sound on or off | Remembered |
| The stopwatch's laps | The last three are shown |

Home shows a running timer in its "up next" row; see [home.md](home.md).

## Actions

- Start, pause, continue, restart and stop a timer.
- Add 1, 5 or 10 minutes to a running timer.
- Start a break, skip it, lengthen it, or end it. Start the next focus round.
- Save a duration with a name.
- Turn the sound off and on.
- Record a lap with the stopwatch.

## Events

Three events, drawn on the Closed island page (`0:1`), in the Timer and file group. None is in the event
catalogue yet; see [events.md](../systems/events.md).

| Event | Capsule | Time on screen | After |
|---|---|---|---|
| Timer set | A ring with the time left, and the mode with its length, such as "Focus, 25 min" | 4 s | The notch keeps a ring and the time left |
| Time is up | A bell, "Time is up", the timer's name and length, and a close button | At most 30 s; it goes at once when closed | Nothing stays |
| Focus finished | A bell, "Focus finished", "Shall we take a break?", and two buttons: Skip and the break, such as "5 min break" | At most 30 s | If there is no answer, the question waits in the notch: "Break?" |

## Settings

The Settings page (`146:1589`) touches the timer in two places, both in quiet hours:

- "While focusing" is a quiet-hours choice: the island stays quiet during a focus round, and the quiet
  lifts when the timer ends.
- The timer is one of the events that still show during quiet hours.

The tab's own choices (sound, saved durations) stay inside the tab.

## Open questions

- How many focus rounds there are, and how long the focus time, the short break and any long break are.
  Where these are changed.
- Whether timers keep running when the app is closed or the computer sleeps, and what shows after.
- What sound plays, and whether it can be changed.
- Whether a saved duration can be removed or renamed, and how many fit in the row.
- Whether each running timer has its own mode, such as one focus and two plain timers.
- What the restart button does in focus mode: the round or the whole session.
- Whether the stopwatch can run beside timers, and whether its laps are kept.
- `Timer Button`'s description says main is orange and break is green, but the main and break variants are
  drawn white.
- The tab's folder name in `src/tabs/`.
