# Performance

How fast the island answers, measured on the real app. Newest first. Each measurement says what it was
taken on, so that the next one can be compared with it. How the measuring works is in
[architecture.md](../systems/architecture.md#measuring-speed). What was looked at and left as it is, with
the reasons, is in [decision 026](decisions.md#026-speed-work-that-is-not-done).

## How to read the numbers

- Every time is in milliseconds from the input: the pointer moved, or a key pressed.
- **First frame:** the next frame has begun after the frame that shows the change. It is about one
  refresh (7 ms at 144 Hz) later than that frame was drawn, so the screen shows the change a little
  before this time. See "The first frame" below.
- **Animation ended:** the island's last size transition has ended.
- Opening and closing wait on purpose: `openDelayMs` in the settings before opening, `CLOSE_DELAY_MS` in
  [`island.ts`](../../src/assets/theme/island.ts) before closing. Only what comes on top of them is delay.

## 2026-12-23: the rest of the speed work

**Taken on:** release builds, 1920×1200 at scale 1.0, plugged in and at 144 Hz unless a row says otherwise.
`before` is commit 4792179.

| What | Before | After |
|---|---|---|
| The pointer glides onto the island: seen after, median of 14 | 26.8 | 6.4 |
| The same, max | 36.1 | 12.6 |
| Start-up: first frame, median of 8 | 444.7 | 432.6 |
| `set_regions` at start-up | 3 | 1 |
| Rust's CPU while the pointer moves near the island, Mcycles/s | 5.3 | 12.9 |
| The same, the pointer resting near | 7.9 | 6.2 |
| The resolution changes: the window is placed again | Up to 2 s by design | 88, one try |

First frame after each input, median and max of 6 rounds, all on the `after` build but the first row:

| Shown as | Pointer onto it | Pointer away | Shortcut | Esc |
|---|---|---|---|---|
| Notch, `before` | 247.2 / 262.0 | 385.7 / 410.7 | 15.6 / 16.7 | 12.3 / 17.4 |
| Notch | 235.0 / 257.1 | 385.2 / 403.4 | 15.4 / 16.3 | 9.3 / 14.7 |
| Thin line, 60 Hz | 245.8 / 261.1 | 402.2 / 413.5 | 33.9 / 36.6 | 17.2 / 19.0 |
| Thin line, on battery with energy saver | 252.8 / 278.5 | 403.7 / 410.9 | 36.9 / 45.6 | 22.9 / 43.4 |

- **Notch or thin line** makes no difference that matters. The notch was measured with `overMaximised: notch`.
- **Frames.** The capsule's animation runs at the full refresh, as opening and closing do: 116 frames in 800 ms at
  144 Hz, 49 at 60 Hz. With energy saver the page draws 60 frames a second.
- **What is drawn again**, seen in the dev build: every change drew the whole island twice, with the tab bar and
  every tab icon. Now the pointer, a capsule and Esc draw the closed island only; the tab bar is drawn again
  only for itself.
- **Fonts.** The page waits for them together with the settings. Before, it drew first and changed its width when
  they came: two more `set_regions`.
- **AltGr+Space** reaches the app in 1.5 ms, a plain space in 1.6: no delay.
- **The bundle** is 308 KB, 90 KB gzipped. Before minifying: React DOM 524 KB, tab icons 70, our own code 33, small
  icons 13. The Geist Mono files load only once something uses them.
- **Idle CPU**, 6 stretches of 20 s for each build: Rust 1.1 ms per second before and 1.5 after, the WebView 2.3 in
  both. Single stretches went from 0 to 3.8 and from 0.8 to 6.9, so the builds cannot be told apart, and one
  short measurement proves nothing.
- **Plugging in the charger** stops the whole screen for 0.8 to 1.1 s, also when the island is not running, and
  the refresh rate stays at 144 Hz. The capsule's animation jumps when it falls into that. It starts at a
  different moment each time, so the capsule does not wait for it.
- Windows's older signs of energy saver (`SYSTEM_POWER_STATUS`, `EnergySaverStatus`) said off while it was on.
  `scripts/measure.py` reads the first of them, so its `battery_saver` cannot be trusted on Windows 11.

## 2026-12-23: the window waits for the first drawing

**Taken on:** two release builds, plugged in, 144 Hz, over a maximised window (the thin line). The builds
started in turns, 8 times each, after one start of each that is not counted. Medians, from launching the
process. `after` shows the window only once the web side has sent its first boxes (`set_regions`).

| Step | Before | After |
|---|---|---|
| The page's script runs | 417.2 | 392.1 |
| First frame | 456.6 | 426.5 |
| The window shows | 347.9 | 428.0 |

- The window shows 0.7 to 2.2 ms after the first frame, instead of 94 to 115 ms before it.
- The page draws its first frames while the window is still hidden.
- The page also starts about 25 ms sooner. The likely reason is that showing the window no longer competes
  with loading the page; this was not looked into.

## 2026-12-23: start-up

**Taken on:** release builds with a few extra marks, plugged in, 144 Hz, over a maximised window (the thin
line). The builds started in turns, 12 times each, after one start of each that is not counted. Medians, from
launching the process. In a shorter run of 8 starts the medians of one and the same build differed by about
25 ms, so differences of a few milliseconds here prove little.

Where the time goes:

| Step | Reached at | Took |
|---|---|---|
| Rust's `run` begins | 11 | 11 |
| The window and its WebView are made (`setup` begins) | 325 | 314 |
| `setup`: settings, tray icon, threads | 337 | 12 |
| The page's script runs | 405 | 68 |
| The settings and the status are read | 416 | 11 |
| First frame | 445 | 29 |

What changed: the page now asks for the status together with the settings, before its first drawing.

| | Before | After |
|---|---|---|
| First frame | 448.0 | 448.1 |
| First frame with the right shape | 475.6 | 448.1 |

- Before, the page drew the notch first, then shrank it to the thin line. Now the line is drawn at once.
- About 70 % of the start is WebView2 making itself ready, which the app does not control.

Tried and not kept:

| Try | First frame | Without it |
|---|---|---|
| Reading the settings on another thread while the WebView is made; the file takes 0.3 ms to read | 448.1 | 448.0 |
| Browser flags: no background networking, component updates, sync, extensions or first run | 448.5 | 448.1 |
| No tray icon at all | 434.8 | 445.0 |
| Following the windows only once the page begins to load | 438.3 | 445.0 |
| Both of these, and no computer signals | 426.9 | 445.0 |

The last three are the most that moving that work later could save: 18 ms together. The tray icon is the
only way to quit, so it does not wait for a page that may fail to load.

## 2026-12-23: the front window looked at by the loop

**Taken on:** two release builds, plugged in, 1920×1200 at scale 1.0, with
`python scripts/measure_windows.py --rounds 8 --seconds 5`: 3 runs of each in turns. `events` is the build
called `after` in the measurement below; `front` is [decision 020](decisions.md#020-the-loop-looks-at-the-front-window-itself).
The test window is now in front, as a window that goes full screen is.

| Change | `events`, median | `events`, max | `front`, median | `front`, max |
|---|---|---|---|---|
| Full screen: the island hides | 24.0 | 42.0 | 19.4 | 40.3 |
| Leaving it: the island shows | 28.9 | 39.6 | 18.1 | 40.2 |

The Rust process's CPU, in millions of cycles per second, the median of 3 runs:

| State | `events` | `front` |
|---|---|---|
| At rest | 6.43 | 6.75 |
| The pointer moving, 118 times a second | 22.07 | 5.93 |
| The pointer moving, about 650 times a second | 25.24 | 5.56 |

- Moving the pointer no longer costs anything that can be measured: 73 % less than with the events, and
  78 % less for the fast pointer.
- The delays are the same within the noise: both follow within one `POINTER_EVERY`. So is the CPU at rest,
  where single runs went from 6.2 to 7.0 in both builds.
- The script aimed at 1000 moves a second and reached about 650.
- The script reported the pointer as disturbed in every fast run of both builds. That was its own mistake,
  corrected after this measurement: it expected the pointer where the slower run had begun, not where it ended.
- Not measured: a window behind the front one that changes size. The loop sees it within `WINDOWS_EVERY`
  (about 2 s) by design.

## 2026-12-23: the window events

**Taken on:** two release builds of the same code, plugged in, 1920×1200 at scale 1.0, with
`python scripts/measure_windows.py` and its defaults: 3 runs of each build in turns, 12 rounds and 10 s of
each CPU state in a run. `before` has no window events ([decision 019](decisions.md#019-windows-tells-the-loop-when-windows-change))
and lists the windows every 8 rounds (0.32 s); the 8 is worked out from the numbers of the loop's review below.

A test window grows to the whole monitor and shrinks back, which sends only "location changed". From the
resize until the island is hidden or shown:

| Change | Before, median | Before, p90 | After, median | After, p90 | After, max |
|---|---|---|---|---|---|
| Full screen: the island hides | 138.8 | 280.9 | 26.4 | 36.1 | 38.7 |
| Leaving it: the island shows | 185.0 | 291.3 | 18.1 | 39.5 | 40.6 |

The Rust process's CPU, in millions of cycles per second, the median of 3 runs (the runs differ by 4 % at
the most). Windows's own count in milliseconds is too coarse for 10 s:

| State | Before | After |
|---|---|---|
| At rest | 8.65 | 6.19 |
| The pointer moving, about every 8 ms | 9.15 | 21.72 |

- The island follows a full-screen window within one `POINTER_EVERY` instead of up to 0.3 s.
- At rest the process uses 28 % less.
- While the pointer moves it uses 2.4 times as much: the pointer sends "location changed" at every move,
  and each one wakes the hook's thread, only to be dropped. From these numbers the events cost more CPU than
  they save once the pointer moves more than about 16 % of the time.
- Not measured: a mouse that reports more often (up to 1000 times a second), where this may cost more.

## 2026-12-23: the first frame

**Taken on:** the release build (20 rounds, plugged in), then the debug build with the Vite server for
quick tries (8 or 20 rounds each). New marks: when the frame that carries the change begins, when the
page has done its part of it, and the gaps between frames for 800 ms after each change and while
nothing moves.

After the shortcut and Esc, the first frame came about 15 ms after the new shape, and it looked like the
focus. It is not the focus: opening with the pointer, with no focus moving, shows the same.

| Input | New shape | Page's part done | First frame |
|---|---|---|---|
| Pointer onto the island | 235.8 | 239.1 | 252.8 |
| Pointer away | 380.6 | 383.9 | 397.6 |
| Shortcut | 3.5 | 7.5 | 22.9 |
| Esc | 3.2 | 6.1 | 21.9 |

- The frame that carries the change begins at once, and the page's own work in it (style, layout, paint)
  takes 3 to 4 ms.
- The rest comes after the page: the browser draws the frame and then begins the next one. Between the
  first two frames of a change there are 15 to 21 ms, two or three refreshes; after that the animation
  runs at the full 144 frames per second (a median gap of 7.0 ms, 114 frames in 800 ms).
- About one refresh of it is the measuring itself: "first frame" is the beginning of the next frame.
- What is left is the browser starting to draw again after resting: the first frame after a quiet time
  waits for the refreshes to come.

Tried and not kept, each with no change beyond the noise:

| Try | First gap, opening | Closing |
|---|---|---|
| As it is | 21.2 | 21.4 |
| No shadow (`filter: none`) | 21.2 | 21.3 |
| `will-change: opacity` on everything that fades | 21.4 | 15.1 (8 rounds) |

Not worth doing: keeping the browser drawing all the time would save about one refresh, but it would draw
144 frames a second while nothing moves.

## 2026-12-23: after the loop review, plugged in

**Taken on:** the release build after the loop review, plugged in, in the same conditions as the baseline:
the thin line, 144 Hz.

| Input | First frame, median | p90 | Baseline median | Baseline p90 |
|---|---|---|---|---|
| Shortcut | 21.1 | 28.6 | 44.8 | 57.6 |
| Esc | 21.7 | 31.2 | 50.4 | 64.2 |
| Pointer onto the island | 245.3 | 261.3 | 248.8 | 256.1 |
| Pointer away | 392.2 | 412.4 | 396.9 | 418.6 |
| Starting the app | 483.0 | 841.2 | 584.4 | 964.2 |

- The shortcut: the loop takes it at 1.4 ms, sends the status at 1.5 ms, and the shape is open at 3.2 ms
  (36.2 in the baseline). Esc: the shape is closed at 3.0 ms (38.4).
- The first frame still comes 15 to 18 ms after the new shape, while the page gains or loses the focus
  (11.5 and 11.4 ms). This is now the largest part of both.
- Idle CPU in the Rust process: 3.1 ms per second, against 4.7 in the baseline and 3.7 to 4.2 in the runs
  between. The WebView: 2.6 ms.
- Start-up's slowest start is again the first one after the build.

## 2026-12-23: after the loop review, on battery

**Taken on:** the release build after the loop review below, with the thin line at 144 Hz as before, but
**on battery**. `scripts/measure.py` records the power source from this measurement on; the ones below
did not, and were most likely taken plugged in.

On battery Windows slows the processor. Steps this change did not touch took about twice as long as in
the measurement before:

| Step | This time | Before |
|---|---|---|
| The shortcut's thread receives the key | 2.9 | 1.4 |
| The page receives Esc | 3.8 | 2.1 |
| Rust receives Esc's command | 8.8 | 4.7 |
| A web mark reaches Rust, median | 2.6 | 1.4 |

So the totals cannot be compared with the measurements below. What can be compared is inside the loop:
from taking the shortcut to sending the status took 0.2 ms (3.0 to 3.2) against 1.0 ms before (1.5 to
2.5), as the shortcut no longer lists every window first.

| Input | First frame, median | p90 |
|---|---|---|
| Shortcut | 18.8 | 39.1 |
| Esc | 14.4 | 36.0 |
| Pointer onto the island | 249.2 | 271.3 |
| Pointer away | 399.0 | 414.1 |
| Starting the app | 702.9 | 994.2 |

## 2026-12-23: the window loop, part by part

**Taken on:** the release build with a timer around each part of `window::follow`, added for this
measurement and removed after it. The app ran idle for 40 s; the numbers are from 250 turns (10 s).
About 295 windows were open, 16 of them visible.

| Part | Each time, median | p90 | Per second |
|---|---|---|---|
| `visible_windows`, every `WINDOWS_EVERY` turns | 336 µs | 388 µs | 1.07 ms |
| The pointer and the hit test | 7.9 µs | 47.8 µs | 0.38 ms |
| The main monitor through Tauri, every `WINDOWS_EVERY` turns | 104 µs | 125 µs | 0.32 ms |
| `GetForegroundWindow` | 2.0 µs | 2.5 µs | 0.05 ms |
| `GetAsyncKeyState` for the mouse buttons | 0.8 µs | 1.1 µs | 0.02 ms |
| Each lock (`status`, `settings`, `regions`) | 0.4 µs | 0.7 µs | 0.01 ms |
| **The whole turn** | 12.7 µs | 448 µs | 1.92 ms |

- `visible_windows` is more than half of the loop. Its time goes into walking past every window, not into
  the dearer checks: asking the compositor whether a window is cloaked and reading its class only for the
  windows that could matter left it at 364 µs, so that change was not kept.
- Reading the main monitor directly from Windows (`win32::primary_monitor`) takes 10.9 µs instead of
  104 µs, and no longer goes through the main thread.
- The locks and the small Windows calls cost nothing worth changing.

Changed after this measurement:

- `win32::primary_monitor` in place of Tauri's `primary_monitor`.
- The shortcut no longer lists every window before the status is sent: `as_wanted` runs at every turn on
  the last presence the windows gave. By the parts above this saves about 0.45 ms; it is not measured
  end to end yet.
- While the island is hidden, the pointer and the mouse buttons are not read.
- `trace::mark` writes its detail out only while tracing is on; before, the text was made even with
  tracing off.

## 2026-12-23: Esc closes on the web side

**Taken on:** the release build after the web side closes the island on Esc without waiting for the
Rust side's status, in the same conditions as the measurements below.

| Input | First frame, median | p90 | Before, median | Before, p90 |
|---|---|---|---|---|
| Esc | 18.3 | 25.9 | 23.6 | 38.0 |
| Shortcut | 21.2 | 25.9 | 13.9 | 24.6 |

- Esc: the shape is closed at 3.0 ms instead of 14.4. The status still arrives at 13.5 ms, but nothing
  waits for it now.
- The first frame now waits for the page itself: after both the shortcut and Esc it comes about 15 ms after
  the new shape, around the time the page gains or loses the focus (12.6 and 11.6 ms).
- The shortcut's code did not change; its first frame moved from 13.9 to 21.2 ms between runs, as the frame
  lands before or after the page handles the focus.

## 2026-12-23: the status before the focus

**Taken on:** the release build after the window loop sends `island://status` before it moves the focus,
in the same conditions as the measurements below.

| Input | First frame, median | p90 | Before, median | Before, p90 |
|---|---|---|---|---|
| Shortcut | 13.9 | 24.6 | 26.1 | 31.7 |
| Esc | 23.6 | 38.0 | 27.1 | 36.0 |

- Shortcut: the web side receives the status at 3.0 ms instead of 12.6, and the shape is open at 4.0 ms.
  The page gets the focus after it, at 12.6 ms; the selected tab has it at 7.0 ms.
- Esc did not change: the status still arrives at 12.8 ms, although it is now sent before the focus is
  given back (4.5 ms). Giving the focus back makes Windows send the island its activation messages, which
  the main thread and the page handle before the status; the page loses the focus at 9.6 ms. Esc's
  difference in the table is from run to run.

## 2026-12-23: the loop wakes on a channel

**Taken on:** the release build after [decision 018](decisions.md#018-the-window-loop-wakes-on-a-channel),
on the same computer and in the same conditions as the baseline below: the thin line, 144 Hz.

### What changed

| Input | First frame, median | p90 | Baseline median | Baseline p90 |
|---|---|---|---|---|
| Shortcut | 26.1 | 31.7 | 44.8 | 57.6 |
| Esc | 27.1 | 36.0 | 50.4 | 64.2 |
| Pointer onto the island | 246.5 | 260.3 | 248.8 | 256.1 |
| Pointer away | 394.4 | 416.9 | 396.9 | 418.6 |
| Starting the app | 523.3 | 768.3 | 584.4 | 964.2 |

- The window loop takes the shortcut at 1.4 ms instead of 22.6, and Esc's command at 3.8 ms instead of
  28.7.
- The pointer is seen within one `POINTER_EVERY`, as before: 19.3 ms on the median, 38.7 at the most.
  A first try with `recv_timeout` had made this worse, up to 59 ms; see the decision.
- Start-up did not change on purpose; its difference is from run to run.

### What is left

- Shortcut: the status reaches the web side about 10 ms after it is sent (12.6 against 2.4), while the
  window takes the focus. Esc shows the same, about 7 ms (11.7 against 4.2).
- From the new shape to its first frame takes about 12 ms.
- Idle CPU per second: 4.2 ms in Rust and 5.2 ms in the WebView. The WebView's share was 2.1 and 3.1 ms in
  two other runs of the same build: 30 s of idle is too short to compare.

## 2026-12-23: baseline

**Taken on:** the release build before any speed work, with `python scripts/measure.py` and its defaults:
5 starts, 30 s idle, 20 rounds. Main monitor 1920 px wide at scale 1.0, 144 Hz. `openDelayMs` was 200. A
maximised window was on the main monitor, so the closed island was the thin line, not the notch.

### What the user feels

| Input | First frame, median | p90 | Of which on purpose | Animation ended, median |
|---|---|---|---|---|
| Pointer onto the island | 249 | 256 | `openDelayMs` | 718 |
| Pointer away | 397 | 419 | `CLOSE_DELAY_MS` | 728 |
| Shortcut | 45 | 58 | Nothing | 525 |
| Esc | 50 | 64 | Nothing | 384 |
| Starting the app | 584 | 964 | Nothing | - |

Besides the waits on purpose, every input takes about 45 to 50 ms to show. Start-up's p90 is its slowest of
five starts: the first start after the build.

### Where the time goes

Pointer onto the island:

| Step | Median | p90 |
|---|---|---|
| Rust sees the pointer | 24.4 | 37.1 |
| Rust sends `island://status` | 24.4 | 37.3 |
| The web side receives it | 25.4 | 38.6 |
| The shape becomes `open` | 232.6 | 250.0 |
| First frame | 248.8 | 256.1 |

Shortcut:

| Step | Median | p90 |
|---|---|---|
| The shortcut's thread receives it | 1.3 | 2.0 |
| The window loop takes it | 22.6 | 36.8 |
| Rust asks Windows for the focus | 23.0 | 37.4 |
| Rust sends `island://status` | 23.1 | 37.5 |
| The page has the focus | 33.1 | 46.8 |
| The web side receives the status | 34.8 | 48.8 |
| The shape becomes `open` | 36.2 | 50.9 |
| The selected tab has the focus | 38.7 | 53.8 |
| First frame | 44.8 | 57.6 |
| Rust sees the keyboard on the island | 63.4 | 77.7 |

Esc:

| Step | Median | p90 |
|---|---|---|
| The page receives the key | 1.9 | 2.5 |
| Rust receives `take_keyboard` | 4.0 | 4.9 |
| The window loop takes it | 28.7 | 42.1 |
| Rust gives the focus back | 29.4 | 42.8 |
| The web side receives the status | 36.7 | 52.4 |
| The shape becomes closed | 38.4 | 53.8 |
| First frame | 50.4 | 64.2 |

Starting the app, from launching the process:

| Step | Median | Slowest |
|---|---|---|
| Rust's `run` begins | 50.8 | 267.5 |
| The window shows | 476.1 | 798.4 |
| The page's script runs | 544.8 | 924.3 |
| The settings are read | 555.7 | 934.8 |
| First render | 565.4 | 942.9 |
| First frame | 584.4 | 964.2 |

### Findings

- **Waiting for the loop.** Rust handles every input at the next turn of `follow` in `window.rs`, up to
  one `POINTER_EVERY` later: about 23 ms on the median, up to 42 ms. The shortcut arrives at 1.3 ms and
  Esc's command at 4 ms, but both then wait for the loop. This is the largest delay that is not on purpose.
- **Taking the focus costs about 12 ms.** After the shortcut, `island://status` reaches the web side
  about 12 ms after it is sent; after a pointer move it takes about 1 ms. `set_focusable` and
  `set_focus` go through the main thread before it.
- **The web side is fast.** From the status to the new shape takes 1 to 2 ms; after `openDelayMs` it takes
  about 7 ms more than the delay, as its timer runs late. The frame follows 8 to 16 ms later. A mark from the web side reaches Rust in 1.4 ms on the median, 9.9 ms at the most.
- **Rust sees the keyboard on the island a loop turn late** (63 ms). Nobody sees this: the web side opens
  as soon as the keyboard is asked for.
- **Start-up.** About 425 ms pass between Rust's `run` beginning and the window showing, most of it
  making the WebView. The window shows about 110 ms before the page draws its first frame.
- **Idle cost, island closed.** CPU per second: 4.7 ms in the Rust process (0.5 % of one core) and
  2.1 ms in the WebView. The Rust loops wake at every `POINTER_EVERY` and `KEYS_EVERY`, and list every
  window at every `WINDOWS_EVERY`.
- **Memory.** Rust process: 26.6 MB working set, 5.4 MB private. WebView: 6 processes, 371.9 MB working
  set (pages they share are counted in each), 159.1 MB private.
