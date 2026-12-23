# Home

Home is the open island's first tab. It shows the day at a glance: a large clock with the date and the
week on the left, the hourly weather and the playing song on the right. Its cards are shortcuts to the
tabs they come from.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Answer "what time is it, what is next, what is it like outside, what is playing" in one look.
- Lead to the tab behind each card with one click.

## Status

Designed in Figma, not built. The code has a placeholder, [`src/tabs/today/`](../../src/tabs/today/),
that shows only the time and the long date.

## Figma

- **Page:** Home, `23:703`.
- **Tab icon:** a house; it fills when selected. See the Tab icons page (`135:1670`), number 1.
- **Place in the bar:** always first, fixed on the left; see [tab-framework.md](../systems/tab-framework.md).

## Screens

### While a song plays

| Left | Right |
|---|---|
| `Big Clock`: the time, the date with the computer's battery, the "up next" row, and the week | The hourly weather card, and the music card with the playing song |

- The row between the date and the week shows what is next.
- The weather card shows the primary place chosen in the Weather tab, and sums up the weather in one
  sentence, such as when the rain starts.

### While no song plays

- The music card is replaced by the batteries card: the computer, the headphones and the mouse, each as
  a ring with its charge. A low one is drawn in the warning colour.
- When a timer is running, the "up next" row shows it.

### With a clock of 12 hours

When the `hour12` setting is on, the sign for the half of the day stands beside the time, small and in the
secondary colour: before it in Turkish, after it in English.

### What you missed

When the island opens with missed events, the missed list takes the content area: a header with a Clear
button, then one row per event with how long ago it came. This is the missed list of the event system;
see [events.md](../systems/events.md).

### With the pointer

| Interaction | Result |
|---|---|
| Hover a day in the week | That day's event shows in the "up next" row. A click opens the Calendar tab |
| Click the weather | The card lights up and the Weather tab opens |
| Click the progress bar | The song jumps to that point, and the time shows |
| Click the cover | The Music tab opens |
| A song playing | The progress bar takes the cover's dominant colour |

The rule behind them: each card is a shortcut to its tab.

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Big Clock` | Normal; the pointer on a day |
| `Big Clock 12h` | The clock of 12 hours in Turkish; in English |
| `Up Next` | An event; a timer; the hovered day's event; nothing |
| `Hourly Weather Card` | Normal; hovered |
| `Music Card` | Playing; the pointer on the cover; seeking |
| `Battery Card Wide` | The batteries, while no song plays |

Smaller cards are also drawn but not used in a scene yet: `Clock Card`, `Weather Card`,
`Next Event Card`, `Timer Card`, `Battery Card`, `Week Calendar Card`, `Month Calendar Card` and
`Music Card Vertical`. With them are the tab's icons: music controls, arrows, weather, and devices
(computer, headphones, mouse).

## Data

What each part shows, and the tab it comes from. Where the data is read is not decided.

| Shows | From |
|---|---|
| The time and date | The system clock |
| The computer's charge | The system |
| The next event, a day's events | Calendar |
| A running timer | Timer |
| The hourly weather and its sentence, for the primary place | Weather |
| The playing song, its cover and progress | Music |
| The headphones' and mouse's charge | Not decided |

## Actions

- Jump to a point in the playing song by clicking its progress bar.
- The music card's previous, pause and next buttons.
- Open the Calendar, Weather or Music tab from its card.

## Events

The tab produces no events of its own. It shows the missed list of every event.

## Open questions

- Where each card's data is read, and how often.
- Which tab or system part reads the headphones' and mouse's charge.
- What the small cards (`Clock Card`, `Weather Card` and the others) are for: a home page the user can
  arrange, or other tabs.
- Whether the home page can be changed by the user, and how.
- What shows when a source is missing: no calendar, no weather place, no battery.
- What a click on the clock, the "up next" row or the batteries does.
- The placeholder's folder is `today`; whether the tab's id becomes `home`.
- The "what you missed" scene has no description in Figma yet.
