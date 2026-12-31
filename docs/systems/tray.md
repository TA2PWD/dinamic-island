# System tray

The icon beside the clock of Windows, and the menu it opens. It is the way to the app when the island is hidden or no
longer answers. This document covers the menu, the states of the icon, and what each row does.

## Purpose

- Reach the app when the island cannot be used: refresh it, start it again, or quit.
- Turn the few things on and off that are wanted at once, without opening the Settings tab.
- Tell with the icon alone that something is waiting: an update, or an island that is stuck.

## Status

Drawn in Figma and approved by the user on 2026-12-28. The menu, the icon and the motion are built, and the user has tried them in
the installed app. The question before quitting is built too, with the motion
the user chose.

| Part | State |
|---|---|
| Muting, hiding, starting with the computer, refreshing, restarting | Built; see [How it works](#how-it-works) |
| Noticing that the island is stuck, and starting again when WebView2 has ended | Built |
| The menu in its own window, and the plain one for when it cannot be drawn | Built, and tried by the user |
| The icon in its states, the tooltip, the left click | Built; see [To try by hand](#to-try-by-hand) |
| The motion | Built as the user chose it; see [Motion](#motion). Seen and approved by the user in the installed app |
| Asking before quitting | Built, with its motion; not seen by the user yet. See [Before the app closes](#before-the-app-closes) |
| The row Settings | Waits for the Settings tab, which does not exist yet |
| The row, the notice and the blue dot of an update | Wait for releases (issue #9) |

## Files

| File | Role |
|---|---|
| [`src-tauri/src/tray.rs`](../../src-tauri/src/tray.rs) | The icon, what the rows do, `Watch`, the rules for a page that is stuck, and the plain menu |
| [`src-tauri/src/menu.rs`](../../src-tauri/src/menu.rs) | The window of the menu: making, opening and closing it |
| [`src-tauri/src/losses.rs`](../../src-tauri/src/losses.rs) | What stops when the app closes, and so whether the menu asks |
| [`src-tauri/src/geometry.rs`](../../src-tauri/src/geometry.rs) | `menu_at`: where the menu stands; `behind_menu`: what is behind it |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `end_page`, `follow_engine`; `monitor_at` and `picture_of_screen`; `starts_with_windows`, `start_with_windows` and `allow_start` |
| [`src-tauri/src/visibility.rs`](../../src-tauri/src/visibility.rs) | `as_wanted`: an island hidden from the tray |
| [`menu.html`](../../menu.html), [`src/menu/`](../../src/menu/) | The page of the menu: `Menu.tsx`, its `Notch.tsx`, `move.ts` for the keys, `losses.ts` for the lines of the question, and `store.ts` for what Rust tells |
| [`src/assets/styles/menu.css`](../../src/assets/styles/menu.css) | How it looks |
| [`src-tauri/icons/tray/`](../../src-tauri/icons/tray/) | The icon in its states, as SVG and in every size; drawn by [`scripts/draw-icons.mjs`](../../scripts/draw-icons.mjs) |
| [`src/i18n/`](../../src/i18n/) | The texts, under `tray` |

## Figma

The System tray page, `391:338`, in the Island group. The timings of its motion are in the section `Hareketler`, `458:3096`.

## The menu

A right click opens the menu above the icon, a left click opens the island. The arrow keys move in the menu, Enter
chooses, Esc closes. At its top hangs the notch of the island in small, which shows how the island is now. The rows are in three groups:

| Row | What it does | While the island is stuck | Also in Settings |
|---|---|---|---|
| Open the island | Opens it and gives it the keyboard. Shows the shortcut | Off | The shortcut is changed there |
| Mute | For 30 minutes, 1 hour or until tomorrow, only important events show. It ends by itself, and what was missed waits in the list | Off | Quiet hours are separate |
| Hide the island | Neither the notch nor the thin line shows. The shortcut still opens the island. It is back when the app starts again | Works | No |
| Start when the computer starts | A switch | Works | General |
| Settings | Opens the island on the Settings tab | Off | |
| Check for updates | An update brings the notice with Update; without one, the row says that the app is up to date | Works | About |
| Refresh the island | Draws only the island's screen anew. Timers and settings are not touched; unfinished text is lost | Comes forward | No |
| Restart | Closes the app and opens it again, when refreshing is not enough. Asks first when a command or a clone would stop | Works | No |
| Quit | Closes the app, and turns off the do-not-disturb of Windows if a focus round had it on. Asks first when something would stop, or no longer ring | Works | About |

Settings that are changed rarely are not here but in the [Settings tab](../tabs/settings.md).

## States

The rows never change places. What is needed appears above them, as a notice with its button.

| State | What changes |
|---|---|
| Normal | The time and the date in the notch, as in the closed island |
| Stuck: the island's screen does not answer, and refreshing it by itself did not help | A red dot and "Not responding" in the notch, a notice with Restart, and the rows that need the island are off |
| Update ready | A notice with the new version and Update |
| Muting | Pressing Mute opens the three lengths under it, and the menu grows upwards. Choosing one closes the menu |
| Muted | A moon and the time it ends in the notch. The row becomes Unmute, with the time it ends. Pressing it ends it at once |
| Hidden | The switch is on, only a dashed outline of the notch is left, and the menu is glass: what is behind it shows through, blurred |
| Asking | The menu becomes the question: the notch asks "Quit?" or "Restart?", what is lost stands in place of the rows, and under it are Cancel and Quit or Restart. Only when something is lost; see [Before the app closes](#before-the-app-closes) |
| Fallback | If the menu itself cannot be drawn, the plain menu of Windows opens, with Refresh, Restart and Quit |

## The icon

| State | Look | Tooltip |
|---|---|---|
| Normal | The K of the logo: a light stem and the orange hill | The app's name |
| Muted | The K in grey | Until when |
| Hidden | The K in grey, its hill only a thin line | That the shortcut opens it |
| Update ready | A blue dot in the corner | The new version |
| Stuck | A red dot in the corner | That the island does not answer |

When several are true, the order is: stuck, update, hidden, muted. The K is drawn anew for 16 px, because
the one of the app is not sharp at that size.

## Parts

| Component | States | Notes |
|---|---|---|
| `Tray Menu` | Normal, Muted, Hidden, Stuck, Update, Question | The whole menu: a grey area with the notch and the rows. The lengths of Mute are a hidden layer |
| `Tray Notch` | Normal, Muted, Hidden, Stuck, Question | The notch at its top |
| `Tray Menu Row` | Default, Hover, Focus, Disabled | On the right a value, a switch or an arrow |
| `Tray Icon` | Normal, Muted, Hidden, Update, Stuck | |
| `Taskbar` | | A drawing of the taskbar for the page only, never for the app |

With them are the menu's icons, named `tepsi/`. The icon of Refresh is from the Tools page.

## Motion

Chosen by the user on 2026-12-28, each from a few options. The timings are `--motion-menu-*` in [`motion.css`](../../src/assets/theme/motion.css).

| When | What moves |
|---|---|
| Opening | The menu grows out of the icon from 92 % with a slight spring, in 250 ms, and fades in over the first 120 ms |
| Closing | It shrinks back towards the icon and fades, in 150 ms. What was chosen is done at once and does not wait for it |
| The lengths of Mute | The menu grows softly by them, in 220 ms, while the arrow of the row turns down. The three buttons come from left to right, 40 ms apart. Closing, they fade within 80 ms |
| Asking before it closes the app | The rows fade within 90 ms while the menu shrinks softly to the height of the question, in 250 ms; its end at the icon stays where it is. In the notch the time gives way to the question. The lines come from top to bottom and then the answers, 40 ms apart, from 80 ms on |
| Hiding the island | The solid notch and the dark ground fade where they are, and the dashes and the glass appear, in 250 ms. The notch grows as wide as what it says; the old text is gone before the new one comes. Turned off, the same backwards |
| Rows and buttons | Hover and press as on the island |

With the reduced motion of Windows, nothing moves.

## Rules

- **The menu must work without the island's page.** It is there for the moment that page is stuck, so nothing in it may
  wait for the page. That is also why there is a fallback.
- **Quit and Restart ask only when something is lost.** Otherwise they close at once. The plain menu of Windows cannot ask: it is there for when things have gone wrong already.
- **Hiding never outlives the app.** Someone who forgot about it gets the island back by starting it again.
- **Update never starts by itself from here.** The user presses the button.

## How it works

Two threads: `tray::follow` keeps the icon, the tooltip and what the menu shows as things are, and watches the island's page. It wakes when something
changed, and every 5 s. `menu::follow` opens and closes the menu, so that a page being refreshed does not hold it up.

### The menu's window

| Step | What happens |
|---|---|
| Right click | The place is worked out by `menu_at`: 12 px above the icon and above the taskbar, 12 px from the sides of the screen, or under the icon when there is no room above |
| | A small picture of that part of the screen is taken, for the glass |
| The first time | The window is made. It is the size of the tallest menu with its shadow, transparent, and never changes size; the menu grows inside it |
| `island://menu` | Tells the page the number of this opening. The page draws the menu and answers with `menu_drawn` |
| Then | The window shows and takes the keyboard, and only now is the page told the phase `open`, at which the menu grows. Until then nothing is seen, so nothing flickers |
| No answer | After 0.7 s, or 5 s the first time, the window is thrown away and the plain menu of Windows opens. The next right click makes a new one |
| Closing | At Esc, a press beside it, a row, or when typing goes elsewhere. Typing goes back at once to the window that had it. The page is told the phase `closing` and lets the menu shrink; the window hides after 200 ms (`LEAVING`), once nothing is drawn any more: a window shows its last picture for a moment when it opens again. A right click meanwhile opens it anew without that wait |

The phases are `drawing`, `open` and `closing` (`Shown` in `menu.rs`). With them goes `from`, how far from the menu's left side the icon is: the point it grows out of.
A menu that is closing no longer changes what it says.

A switch does not close the menu, so that what it became is seen. A row reaches Rust by its name (`act_on_tray`), the names being those of `ACTIONS`.

**The glass.** Windows cannot blur what is behind a rounded part of a window, only behind all of it. So the app looks at the screen itself as the menu
opens: at an eighth of its size, too coarse to read anything in. The page blurs it further, and draws it under the dark ground from the start, so that hiding
only has to let the ground fade. It is only in memory, and only while the menu is open.

**Measured on 2026-12-28**, in a debug build at 100 %:

| | |
|---|---|
| The first right click until the menu shows | 154 to 208 ms |
| Every one after it | 12 to 22 ms, also while the island's page hangs. With the motion mostly 15 to 60 ms, once 107 ms |
| The frames while it opens and closes | One every 6 ms on a screen of 165 Hz, none longer than 8 ms |
| Memory of the window while it waits | About 50 MB, from the first right click on; nothing before it |

### The icon's pictures

Windows shows the icon at 16 px times the scale of the screen, and blurs one of another size. So each state is drawn in six sizes, for 100 to 300 %. After a
change in Figma, export the state as SVG into `src-tauri/icons/tray/` and run the script. It draws the icon of the app as well, from [`icon.svg`](../../icon.svg); up to 24 px that one is the normal tray icon.

### Muting and hiding

Both are kept in `tray::Keeper`, in memory only. The window loop asks for them at every turn, so muting ends on time by itself. `muted` goes to the
web side in `Status`, where it makes the events `quiet` ([events.md](events.md)). Hiding is one more reason for the presence `Hidden`
([window.md](window.md)). The end of muting is a time of the clock on the wall, so that it ends at the very minute the menu tells.

### Before the app closes

Rust decides whether to ask, so it works while the island's page hangs. When Quit or Restart is pressed, `losses::of` looks at what is going on; with nothing
lost the app closes at once. Otherwise the menu's state gets `asking`, and the page draws the question. Its answer has a name of its own (`quitAnyway`,
`restartAnyway`), so that a second press of Quit can never count as a yes.

| What goes on | Quit | Restart | What its line says |
|---|---|---|---|
| A timer or a round of focus that runs, not one that is paused | Asks | Does not ask: the app is back at once, and the timer with it | "will not ring", and the time left |
| A command started in the GitHub tab | Asks | Asks | "stops" |
| A repo being cloned | Asks | Asks | "cloning stops" |
| A permission Claude Code waits for | Asks | Does not ask | "goes to the terminal", where Claude Code asks it instead |

- Each kind is one line: by its name when there is one, by how many there are otherwise. So the question is never taller than the menu.
- It tells how things were when the row was pressed, and does not change under the pointer. Only the time left goes on.
- Cancel has the keyboard first. Cancel, Esc and a press beside it close the menu. The arrows and Tab go between the two answers.
- A yes within the first 0.4 s is not taken: the answers stand where the second press of a double click on Quit falls.
- Not asked about: reminders and events of the calendar, as there nearly always are some; music, which is heard to stop. Recording and
  uploading join the list with their tabs.

### A stuck page

Every 5 s the page is asked whether `.island` is drawn. `Watch` decides what the silence means:

| What happens | Verdict |
|---|---|
| No answer for 10 s, or for 30 s at the start of the app | The page is refreshed |
| No answer for another 10 s | Stuck: the tooltip says so, and the rows that need the island are off |
| It answers again | No longer stuck |
| It answered for a minute after a refresh | The next silence is met with a refresh again |
| More than 12 s between two looks | The computer slept: the count begins anew |

**Refreshing ends the page's own process first.** Measured on 2026-12-28: a page that hangs in an endless loop does not come back when it is only
loaded again, not within 12 s, because the new page waits for the same process. With its process ended it was back in about 0.7 s, three times out of three, and
so was one that had crashed. `win32::end_page` finds the process by the address of the page: the hidden player of YouTube Music has a process of its own
and plays on.

In a development build the page is not watched, as it is often away.

**What it does not notice:** a page that answers but whose drawing is lost. Refresh the island helps there. The end of the graphics
process alone does not do that: ended once and five times in a row on 2026-12-31, the island was drawn again each time.

### When WebView2 itself ends

All pages of the island share one main process of WebView2. When it ends, the windows stay where they are with nothing in them, and no
page can be loaded into them any more: refreshing fails. `win32::follow_engine` is told of it by WebView2, and the app starts itself again
([decision 066](../planning/decisions.md#066-the-app-starts-itself-again-when-webview2-ends)).

| What is going on | What happens |
|---|---|
| Nothing would be cut off | The app starts again at once |
| A command runs or a repo is being cloned | It is waited for, looked at every 5 s. Until then the icon says that the island is stuck |
| It ended within a minute after the app had started itself again | The app does not try again, and the icon says that the island is stuck |

- Refresh, in the menu, starts the app again here, once nothing would be cut off.
- Timers come back with the app. Muting and hiding end, and the hidden player of YouTube Music stops.
- The mark that the app started itself is an environment variable, `KNOLL_STARTED_BY_ITSELF`, taken away again as it is read.
- Not in a development build.

### Starting with the computer

The setting `startWithWindows` ([settings.md](settings.md)) is on by default. `keep_start` brings Windows in line with it, at the start of the app and
when the setting changes: a value named like the app under `Software\Microsoft\Windows\CurrentVersion\Run` of the user. The installer of Tauri
removes that value with the app. Only an installed copy does this, one with `uninstall.exe` beside it.

Windows has a switch of its own, in its settings and in the Task Manager. Turned off there, it stays off, and the menu shows it as off. Only pressing the row
turns it on again.

## Decided

With the user, on 2026-12-28:

| Question | Decision |
|---|---|
| What draws the menu | A second small window with its own page. It is made at the first right click and then waits hidden, so that who never opens the menu pays nothing. If it cannot be made or does not answer, the plain menu of Windows opens |
| A stuck page | The app refreshes it once by itself. Only if that does not help do the red dot and the notice show |
| When "until tomorrow" ends | At the end of the quiet hours (`quiet.to`), whether or not they are on; by default 08:00 |
| Muting and a restart | Muting ends when the app closes. It is not kept on the disk |
| The shortcut while the island is hidden | Opens the island once; closed, it is hidden again. Only the menu or a restart ends the hiding |
| Start when the computer starts | On by default, already before the new setup exists |
| Updates | The row, the notice and the blue dot are left out until there are releases (issue #9) |
| The notice when it is stuck | Its button starts the app again: refreshing was tried already and did not help |
| The version | Not in the menu while there is no update row |
| The header | No name and no logo. The user drew the notch in the grey area that holds the rows, and wanted the faded colour of the hidden state kept |
| Asking before quitting | The menu becomes the question, instead of opening it under the row as the lengths of Mute do: alone it is read at once |
| Restart | Asks only about commands and clones. A timer is back with the app |
| The lengths of Mute | Open under the row, as drawn. The menu grows upwards by them |
| The muted icon | As drawn: grey, without the orange |
| The hidden icon | Told only in [usage.md](../user/usage.md), when that document is written |

What follows from these, or was chosen while planning:

- **Starting with the computer** is a setting, on by default. Who turns it off, here or in Windows, is never overruled. A development build does not
  touch it.
- **The 10 s** count only while the computer is awake, and begin anew when it wakes.
- **Muting beside the quiet hours and a focus round:** it is quiet while any of them lasts.
- **"Until tomorrow"** is never shorter than the hour above it: chosen just before the quiet hours end, it lasts until the next day's.
- **Reporting a problem** gets no row: it is not in the approved design.

## To try by hand

The user tried the menu in the installed app on 2026-12-28, its motion and starting with the computer included. Left:

- The question before quitting and restarting.
- The menu from the icon among the hidden ones, and with the taskbar at another scale than 100 %.
- The icon beside the clock in each state, at another scale than 100 %.
