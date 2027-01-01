# Island

The island is what the user sees: a notch at the top of the screen that turns into a capsule when an
event arrives and opens into a panel under the pointer. This document covers its shapes, when it
opens and closes, and how it is drawn and animated. Which event shows is in [events.md](events.md);
the tabs inside the open island are in [tab-framework.md](tab-framework.md).

## Purpose

- Show the time and date in a small notch that does not get in the way.
- Turn into a capsule for an event, then go back to the notch.
- Open when the pointer rests on it or the shortcut is pressed, and close when it is no longer wanted.
- Move between these shapes with one continuous animation.

## Files

| File | Role |
|---|---|
| [`src/island/shape.ts`](../../src/island/shape.ts) | Shapes, their sizes (`SIZES`), `shapeFor`, `sizeOf`, `regionsFor`, `CLOSE_DELAY_MS` |
| [`src/island/useIsland.ts`](../../src/island/useIsland.ts) | Decides whether the island is open and which shape it has |
| [`src/island/Island.tsx`](../../src/island/Island.tsx) | Draws the island: the notch, the capsule and the open island in one element |
| [`src/island/SideIsland.tsx`](../../src/island/SideIsland.tsx) | The side island, and how it comes and goes |
| [`src/island/OpenIsland.tsx`](../../src/island/OpenIsland.tsx) | The open island's tab bar and content |
| [`src/island/useWidth.ts`](../../src/island/useWidth.ts) | Measures the notch and the capsule as their text changes |
| [`src/island/useNow.ts`](../../src/island/useNow.ts) | The time, renewed every minute |
| [`src/island/clock.ts`](../../src/island/clock.ts) | The time and date as the notch shows them |
| [`src/assets/styles/island.css`](../../src/assets/styles/island.css) | The island's drawing, shoulders and animations |
| [`src/assets/theme/island.ts`](../../src/assets/theme/island.ts) | The island's sizes, and how long it waits to close and to open from a capsule with buttons; see [theme.md](theme.md) |

## How it works

### Shapes

| Shape | What it is | When |
|---|---|---|
| `idle` | The notch: the time, and the date or an event's trace | Closed, as usual |
| `slim` | A thin line | Closed, over a maximised window; see [window.md](window.md) |
| `capsule` | A pill hanging a little below the top edge, with one event | An event is showing |
| `open` | The panel with the tab bar and the selected tab | Open |

`shapeFor` picks one: `open` wins over `capsule`, and `capsule` wins over `idle` and `slim`, so an event
comes out of the thin line too. When the presence is hidden, Rust hides the whole window and no shape is
drawn.

The sizes are in `SIZES`. `open` and `slim` have fixed sizes. `idle` and `capsule` are as wide as their
content: `useWidth` measures it, and `SIZES` gives only the width used before the first measurement.
A new width is drawn in the same frame in which the text changed, so the island never sets out for the old one.

### The side island

The side island is a separate small part beside the island. It shows a red microphone while an app uses it
(`isListening` in `src/sound/state.ts`); see [sound.md](../tabs/sound.md). `sideOf` gives its box, and it takes the shape of the island beside it:

| The island | The side island |
|---|---|
| `idle` | A second small notch, 30 px away |
| `capsule` | A circle, 8 px away |
| `slim` | A short red line |
| `open` | A small notch, 8 px from the panel |

It is not there while the microphone is off in every app, nor beside the capsule that tells that the microphone went on, which has the same icon.
A press on it opens the island at the Sound tab. Resting on it opens nothing, but keeps an island open that the pointer opened.

### Opening and closing

`useIsland` decides. The island is open when it is not hidden and either:

- **it has the keyboard:** the shortcut, or a press on a text field; see [input.md](input.md), or
- **the pointer opened it:** the pointer rested on it or on a capsule beside its buttons, or pressed a capsule.

The pointer opens and closes it with a timer:

1. While the pointer is on the island, after `openDelayMs` (a setting) the island opens.
2. When the pointer leaves, after `CLOSE_DELAY_MS` it closes. Coming back before that keeps it open.
3. A capsule opens the same way, at the tab its event is about (`tabOf`). One with buttons (`hasButtons` in
   `describe.ts`) waits at least `PAST_BUTTONS_MS`, because the pointer may be on its way to one; while it is on the
   buttons, it only holds the capsule (`onButtons` in `useIsland.ts`). A press beside the buttons opens it at once. A button that answers the event puts the capsule away and keeps the island closed under the
   resting pointer (`onAnswer` in `useIsland.ts`).

The keyboard overrides the pointer:

- While the island has the keyboard, the pointer's timer does nothing; leaving does not close it.
- Giving the keyboard back (Esc) closes the island at once, even with the pointer resting on it. It then
  stays closed until the pointer has left and come back.
- On Esc the web side closes the island itself (`releasing` in `useIsland.ts`), without waiting for the
  Rust side's status: giving the focus back delays that status by about 8 ms. `releasing` ends when the
  status says the keyboard is gone, or when a text field takes it again.

### Drawing

`Island.tsx` draws the island as one element, `.island`, and `SideIsland.tsx` the side island behind it (`.side-island`), both in `.islands`. Its size comes from `sizeOf` as the CSS variables `--w`,
`--h` and `--r`, and whose shape is `data-shape`. Inside it are three layers, always present:

| Layer | Content | Shows when |
|---|---|---|
| `.closed` | The time, then the date or an event's trace | `idle` |
| `.capsule` | The current event; see [events.md](events.md) | `capsule` |
| `.open` | `OpenIsland`: the tab bar and the selected tab | `open` |

Only the outer element changes size; the layers fade in and out. `.open` is always laid out at its full
size, so nothing inside moves while the island grows. It is `inert` while closed, so it cannot be reached
with the keyboard. The last capsule stays drawn while it fades out.

The notch shows:

- the time (`clockTime`), as `20:09`, or `8:09 pm` when the `hour12` setting is on,
- the date (`clockDay`), as the short weekday, the day and the short month, when the `showDate`
  setting is on; the weekday comes first, which Turkish formatting alone would not do,
- in place of the date, the trace of an event, such as the battery's charge or a timer's ring; see [events.md](events.md). Without a trace,
  a pulse icon with the processor and the memory in percent, if the System tab's setting is on, or else the weather's icon and the temperature, if the
  Weather tab's is. The music's trace has the cover in place of
  the icon, and after the time the bars or the pause icon; the bars move only while the notch itself is on show.

`useNow` renews the time just after each minute begins.

### Animation

The animations are in `src/assets/styles/island.css`; their durations and curves are the `--motion-*` variables in
[`motion.css`](../../src/assets/theme/motion.css). The design language behind them is in
[design-language.md](../design/design-language.md).

- **Size and position:** The outer element animates its width, height and top. Each shape has its own
  timing (`--grow`): opening and the capsule use the spring (`--motion-grow-open`, `--motion-grow-capsule`), which
  overshoots slightly; closing uses a quicker curve without overshoot.
- **Content:** Each layer fades in after the island has mostly grown, and fades out quickly as it shrinks.
- **Shoulders:** `::before` and `::after` draw the curves where the island meets the top edge. They fade
  out for `slim` and `capsule`.
- **Edge light:** Every shape has the thin edge light (`--elevation-island-edge`); the open island and the
  capsule add a shadow. Both are on `.islands`, so they go around the island and the side island together, and no line is between
  the two while they are one.
- **The side island** (`--motion-side-*`) splits off like a drop: it comes out from behind the right end of the island with the spring, and the neck
  between them (`.neck`) gets thinner until it breaks. Its icon and shoulders come after. It waits 300 ms first, until the capsule that told of the microphone has
  become the notch again. Going, the neck grows back and pulls it in. It was chosen by the user and is drawn on the Closed island page.
- **Reduced motion:** With `prefers-reduced-motion`, every animation and transition is off.

## Rules

- **One element changes size.** The window never does; see [window.md](window.md). Every change of
  shape is one continuous animation of the same element.
- **Every shape fits in the window.** The largest shape, its shoulders and the side island must fit in
  `FRAME_CSS`. A test checks this.
- **Esc always closes.** Giving the keyboard back closes the island even under a resting pointer;
  otherwise Esc would seem to do nothing.
- **A capsule with buttons waits for a press.** Hovering it holds it instead of opening the island, so that its
  buttons can be used. One without buttons opens the island like the notch does.
- **The open island stays mounted.** Closing does not remove the tabs, so half-written text survives.
  See [tab-framework.md](tab-framework.md).

## Shared with the other side

| What | Rust | Web |
|---|---|---|
| Presence | `Presence` in `visibility.rs` | `Presence` in `shape.ts` |
| Parts and boxes | `Part`, `Region` in `geometry.rs` | `Part`, `Region`, `regionsFor` in `shape.ts` |
| Window size | `FRAME_CSS` in `geometry.rs` | Every shape in `SIZES` must fit inside it |

## Testing

- `shape.test.ts`: which shape shows closed, over a maximised window, and with a capsule; the side
  island's box and its gap; every shape fits in the window.
- `clock.test.ts`: the notch reads the time and date as in the design.

`npm run dev` shows every shape except `slim`, because a plain browser has no maximised windows. Opening,
closing and events can be tried there; see [input.md](input.md) and [events.md](events.md).

## Known gaps

- The side island does not show the camera: nothing tells yet when it is on. `shape.ts` has the sizes for the camera and the microphone together.
- A side island that is called back while it goes in starts from behind the island again.
