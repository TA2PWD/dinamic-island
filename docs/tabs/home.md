# Home

Home is the open island's first tab. It shows the day at a glance: a large clock with the date and the
week on the left, the hourly weather and the playing song on the right. Its cards are shortcuts to the
tabs they come from.

## Purpose

- Answer "what time is it, what is next, what is it like outside, what is playing" in one look.
- Lead to the tab behind each card with one click.

## Status

Built. The parts:

| File | Role |
|---|---|
| [`src/tabs/home/`](../../src/tabs/home/) | The tab: `HomePanel` places the parts; `BigClock`, `WeatherCard`, `MusicCard` and `BatteryCard` draw them; `card.ts` decides what the lower card shows |
| [`src-tauri/src/batteries.rs`](../../src-tauri/src/batteries.rs) | The computer's battery and those of the connected Bluetooth devices. The rules are plain functions with tests |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `battery`, `bluetooth_entries` |
| [`src/batteries/`](../../src/batteries/) | The batteries on the web side: `state.ts` which rings show, `store.ts` `useBatteries` |
| [`src/tabs/open.ts`](../../src/tabs/open.ts) | `useOpenTab`, with which a card leads to its tab |
| [`styles/tabs/home.css`](../../src/assets/styles/tabs/home.css) | The tab's styles |

## Figma

- **Page:** Home, `23:703`.
- **Tab icon:** a house; it fills when selected. See the Tab icons page (`135:1670`), number 1.
- **Place in the bar:** always first, fixed on the left; see [tab-framework.md](../systems/tab-framework.md).

## Screens

### While a song plays

| Left | Right |
|---|---|
| `Big Clock`: the time, the date with the computer's battery, the "up next" row, and the week | The hourly weather card, and the music card with the playing song |

- The row between the date and the week shows what is next: the running timer that ends first, as a ring, its time left and
  its name, or without a timer the next event of today and how long until it. A click opens the Timer or the Calendar tab.
  Without either the row is empty and keeps its height.
- The week runs from Monday to Sunday. Today is a filled circle, and the weekend is in the secondary colour. A dot under a day
  means it has events, in the colour of the first one; today has none.
- The weather card shows the temperature now and the next four hours. Without a forecast it says why in a few words.
- The weather card shows the primary place chosen in the Weather tab, and sums up the weather in one
  sentence, such as when the rain starts.

- The music card shows a video in a browser too, as the Music tab does.

### While no song plays

- A paused song stays for 5 minutes, as in the notch, so that it can go on. Then the batteries card takes its place.
- The batteries card has at most three rings: the computer and two connected devices, headphones first, then a mouse, then
  others. A single ring stands in the middle.
- A charge of 20 % or less is drawn in the warning colour, but not that of a computer on its charger.
- Without any battery, such as on a desktop computer, the last song stays, marked "Last played". Without a song either, the
  card says that nothing is playing.

### With a clock of 12 hours

When the `hour12` setting is on, the sign for the half of the day stands beside the time, small and in the
secondary colour: before it in Turkish, after it in English.

### What you missed

When the island opens with missed events, the missed list takes the content area: a header with a Clear
button, then one row per event with how long ago it came. This is the missed list of the event system;
see [events.md](../systems/events.md). A click on a row opens the tab its event is about; a row of the computer itself, such as
a low battery, leads nowhere.

### With the pointer

| Interaction | Result |
|---|---|
| Hover a day in the week | That day's event slides into the "up next" row in 220 ms, a later day from the right and an earlier one from the left, and the one before slides out the other way. A click opens the Calendar tab at that day |
| Click the weather | The card lights up and the Weather tab opens |
| Point at the progress bar | It thickens, and the time shows. A click or a drag jumps to that point |
| Click the cover | The Music tab opens |
| A song playing | The progress bar takes the cover's dominant colour |

The rule behind them: each card is a shortcut to its tab. The clock and the batteries have none, so a click on them does
nothing.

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

Smaller cards are also drawn, for a home page the user can arrange. That is left for later; the layout is fixed now. They are `Clock Card`, `Weather Card`,
`Next Event Card`, `Timer Card`, `Battery Card`, `Week Calendar Card`, `Month Calendar Card` and
`Music Card Vertical`. With them are the tab's icons: music controls, arrows, weather, and devices
(computer, headphones, mouse).

## Data

What each part shows, and where it comes from.

| Shows | From |
|---|---|
| The time and date | The system clock |
| The computer's charge | Windows, which tells of every change |
| The next event, a day's events | Calendar |
| A running timer | Timer |
| The hourly weather and its sentence, for the primary place | Weather |
| The playing song, its cover and progress | Music |
| The headphones' and mouse's charge | Windows, for Bluetooth devices that tell it |

### The devices' batteries

- Windows keeps the charge of a Bluetooth device in its device properties, where its own settings read it. They are read on
  the computer, in about 35 ms, when the tab is shown and once a minute while it can be seen.
- A device has several entries: the charge can be on one and the connection on another. They are put together by the
  container Windows gives them.
- Windows keeps the last charge of a device that is gone, so only connected ones are shown.
- A mouse with a USB receiver of its own does not tell Windows its charge, and is not shown.

### The colour of the progress bar

`tintOf` in [`state.ts`](../../src/music/state.ts) picks the colour that stands out most in a small copy of the cover. A
little of a vivid colour counts more than much of a dark one, and a dark one is made lighter. For a grey cover, or without
one, the bar has the accent colour of the music.

## Actions

- Jump to a point in the playing song by clicking its progress bar.
- The music card's previous, pause and next buttons.
- Open the Weather or Music tab from its card, the Timer or Calendar tab from the "up next" row, and the Calendar tab from a
  day in the week.

## Events

The tab produces no events of its own. It shows the missed list of every event.

## Testing

- `batteries.rs`: putting a device's entries together, devices that are gone, the order. `the_real_devices` reads the ones of
  this computer, by hand: `cargo test --lib the_real_devices -- --ignored --nocapture`.
- `home.test.ts`: the rings, and what the lower card shows. `clock.test.ts`: the week. `music.test.ts`: the colour of the bar.
- In a plain browser, set the batteries from the console:
  `dispatchEvent(new CustomEvent("batteries", { detail: { computer: { percent: 87, pluggedIn: false } } }))`

## Known gaps

- A device that is neither headphones nor a mouse has the Bluetooth icon; there is no other in Figma.
- The sizes `--size-home-*` have no variables in Figma yet.
- The "what you missed" scene has no description in Figma yet.

## Open questions

None.
