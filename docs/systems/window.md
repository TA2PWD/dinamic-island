# Window

The island lives in one window that hangs from the middle of the top edge of the main monitor. This
document covers where that window sits, how big it is, and when it shows, hides or turns the island
into a thin line. Clicks, focus and the keyboard are in [input.md](input.md).

## Purpose

- Keep the window at the top centre of the main monitor, at the right size for the display scale.
- Keep it above other windows without taking focus.
- Hide the island over full-screen apps, and turn it into a thin line over maximised windows, so it
  never covers what the user is looking at.

## Files

| File | Role |
|---|---|
| [`src-tauri/tauri.conf.json`](../../src-tauri/tauri.conf.json) | How the window is created: size, transparency, no frame, always on top |
| [`src-tauri/src/geometry.rs`](../../src-tauri/src/geometry.rs) | `FRAME_CSS`, the window's size; `top_centre`, where it sits; `Rect` |
| [`src-tauri/src/visibility.rs`](../../src-tauri/src/visibility.rs) | `presence_on` and `as_wanted`: normal, thin line or hidden |
| [`src-tauri/src/on_top.rs`](../../src-tauri/src/on_top.rs) | `covered` and `Climb`: when the island goes back on top |
| [`src-tauri/src/window.rs`](../../src-tauri/src/window.rs) | `follow`, the loop that applies the rules; `place` |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `primary_monitor`, the main monitor and its scale; `visible_windows`, the windows someone can see; `follow_windows`, Windows's events about them; `outline`, one window's size and frame; `keep_on_top` |
| [`src/island/shape.ts`](../../src/island/shape.ts) | `Presence` on the web side, and the `slim` shape it draws |

## How it works

### The window

`tauri.conf.json` creates one window, labelled `island`, that is:

| Property | Why |
|---|---|
| `width: 840`, `height: 340` | Room for the open island, its shadow and the side island |
| `transparent: true`, `decorations: false`, `shadow: false` | Only the island drawn inside it shows |
| `resizable: false` | Its size never changes |
| `alwaysOnTop: true`, `skipTaskbar: true` | Above other windows, and not in the taskbar |
| `focusable: false`, `focus: false` | Clicking it leaves the keyboard where it was; see [input.md](input.md) |
| `visible: false` | Shown only once it is placed and the web side has drawn |

### Placing it

The loop in `window::follow` looks at the screen and the windows when Windows tells of a change, and
otherwise every `WINDOWS_EVERY` (2 s), for what no event tells:

- A thread of its own, `win32::follow_windows`, listens with `SetWinEventHook` for a window of another
  app coming to the front, appearing, going, being minimised or restored, or being cloaked. It only raises
  `Island.windows_changed`; the loop takes it up at its next round.
- The same thread has a hidden window (`listen_for_display`), as Windows tells only windows that the resolution,
  the main monitor or the scale changed. It raises the same flag.
- At every round the loop reads the front window's area, and whether it is maximised and framed
  (`win32::outline`). A change in any of them, such as going full screen, makes it look at the windows.
- The hook does not listen for "location changed", the event of a window changing size: the pointer sends it
  at every move. So a window behind the front one that changes size is noticed only at the next look.
- While windows change quickly, for example one being dragged, the loop looks no more often than every
  `WINDOWS_SOONEST` (`look_at_windows`).

Then `win32::primary_monitor` reads the main monitor's area and scale. It asks Windows directly: Tauri's
`primary_monitor` goes to the main thread and back, which took ten times as long. When either has
changed since the last placement, `place` moves and sizes the window with `top_centre`:

- The width and height are `FRAME_CSS` times the scale, rounded to whole pixels.
- It is centred horizontally on the monitor and touches its top edge.
- If Windows refuses, for example while the display is still changing, it is tried again next round.
- Windows moves windows by itself when a monitor comes or goes, or another one becomes the main one: they go along
  with their old monitor, also after the island was placed. So every round compares where the window is with where it
  was placed (`moved_away`), and places it again when they differ. Without that the island was drawn on one monitor
  and waited for the pointer on another, so it could be seen but not opened.

All of this is in physical pixels. `FRAME_CSS` and the boxes from the web side are in CSS pixels and
are multiplied by the scale.

### Showing, hiding and the thin line

In the same round, `presence_on` looks at the windows on the monitor and gives one of three presences.
Listing every window takes about 0.35 ms, most of it walking past the hundreds of windows Windows keeps,
so it happens only when the loop looks at the windows:

| Presence | When | The island |
|---|---|---|
| `Hidden` | The front window fills the whole monitor: a game, a video, a slideshow, a browser in full screen | The window is hidden |
| `Slim` | A maximised window's centre is on the monitor | A thin line (`slim` in `shape.ts`), so it does not cover that window's title bar |
| `Normal` | Otherwise | As usual |

The front window is the one with the focus. When that is not among the windows on this monitor (it is on
another monitor, or it is the desktop or the taskbar), the top one on the monitor stands in for it. While
the island has the keyboard, the window it came from still counts as the front one. A full-screen window
behind the front one changes nothing; see
[decision 021](../planning/decisions.md#021-only-the-front-window-hides-the-island).

`Hidden` wins over `Slim`. Then, at every round, `as_wanted` applies what the user wants to the last
presence the windows gave:

- The `overMaximised` setting turns `Slim` into `Normal` (`notch`) or `Hidden` (`hidden`); `line` keeps it.
  See [settings.md](settings.md).
- While the island has the keyboard (opened with the shortcut), `Hidden` becomes `Normal`, so the
  shortcut works over a full-screen app too.
- Hidden from the menu of the [tray](tray.md), it is `Hidden` whatever the windows are, and the shortcut still shows it.

The window shows when it is placed, the web side has drawn once and the presence is not `Hidden`. The first
`set_regions` tells that the island is drawn (`Island.drawn`) and wakes the loop; an ask for the keyboard
that comes before it waits for it. When it becomes visible,
`keep_on_top` puts it above other always-on-top windows again, without taking focus. The presence
reaches the web side in `Status` (`island://status`); see [architecture.md](architecture.md).

Because `as_wanted` runs at every round, the island appears over a full-screen app as soon as it is asked
for the keyboard, and hides again as soon as it gives it back, without listing the windows again.

While the window is hidden, the loop does not read the pointer.

### Staying on top

At each look at the windows, `visible_windows` also tells which of them are above the island. If one is over
any part of the island's window (`covered`), `keep_on_top` puts the island back above it, without taking focus.

Another app may keep putting itself on top. So `Climb` makes the island wait after going up: 0.25 s at first,
and twice as long each time it has to go up again soon after, up to a minute. After a calm while it is quick
again. See [decision 022](../planning/decisions.md#022-the-island-goes-back-on-top-but-does-not-fight-for-it).

### Which windows count

`visible_windows` lists every window except the island, and leaves out:

- hidden and minimised windows,
- cloaked windows, which Store apps keep and Windows counts as visible but does not draw,
- tool windows and windows that never take focus,
- the desktop and the taskbar (`SHELL_CLASSES`).

For each window it keeps its area, whether it is maximised, and whether it is framed (has a title bar
or a sizing border).

## Rules

- **The window never changes size.** Opening and closing the island is a CSS animation inside it. The
  only resizing is to follow the display scale.
- **Filling the monitor is not the same as being maximised.** A window fills the monitor when it covers
  it and is not a framed maximised window:
  - With the taskbar set to hide itself, a maximised window covers the whole monitor but keeps its
    frame. It is only maximised: the island becomes a thin line, not hidden.
  - A browser that goes from maximised to full screen is still maximised for Windows; only its frame
    is gone. That frame is what tells the two apart.
- **A maximised window is on the monitor where its centre is.** Windows puts its sizing border a few
  pixels off the screen, so its area is slightly larger than the monitor.
- **Windows on another monitor do not count.**
- **Only the front window hides the island.** An always-on-top window above a full-screen one does not
  bring the island back while the full-screen one has the focus.
- **Show and hide through Tauri.** Tauri keeps its own record of whether the window shows and applies it
  again whenever anything else changes; hiding it behind Tauri's back does not last.

## Shared with the other side

| What | Rust | Web |
|---|---|---|
| Window size | `FRAME_CSS` in `geometry.rs`, `width` and `height` in `tauri.conf.json` | The island's sizes in `src/assets/theme/island.ts` (`SIZES` in `shape.ts`) must fit inside it |
| Presence | `Presence` in `visibility.rs` | `Presence` in `shape.ts` |
| Over maximised windows | `OverMaximised` in `settings.rs` | `overMaximised` in `settings.ts` |

To change the window size, change `FRAME_CSS` and `tauri.conf.json` together, and check that the
largest shape (from `src/assets/theme/island.ts`), its shadow and the side island still fit.

## Testing

The rules have tests in the files that hold them:

- `geometry.rs`: the window hangs from the middle of the top edge, grows with the scale, follows a
  monitor with negative coordinates; nothing outside the window counts as the island.
- `on_top.rs`: which windows cover the island, and that it does not fight an app that keeps going on top.
- `window.rs`: a window that Windows moved to another monitor, or left at the size of another scale, is noticed.
- `visibility.rs`: every case in the table above, the taskbar that hides itself, the browser gone full
  screen, windows on another monitor, a full-screen window behind another, the `overMaximised` setting, and the shortcut over a full screen.

Only the real app (`npm run app:dev`) can show:

- a change of display scale or resolution while it runs,
- a monitor plugged in or out, and another one made the main one, while it runs,
- a game, a video or a browser going full screen (`F11`) from maximised,
- the taskbar set to hide itself,
- other always-on-top windows.

## Known gaps

- Only the main monitor, for now: which monitor it is on, or whether it is on several, will be a choice in the Settings
  tab; see [decision 057](../planning/decisions.md#057-the-island-is-on-the-main-monitor-until-the-settings-tab).
- While another monitor has the focus, an always-on-top window above a full-screen one on the main monitor
  counts as the front one, and the island shows.
- No event tells that a window already open became always-on-top, or put itself on top without taking the
  focus: the island goes back above it only at the next look, up to about 2 s later.
