# System tray

The icon beside the clock of Windows, and the menu it opens. It is the way to the app when the island is hidden or no
longer answers. This document covers the menu, the states of the icon, and what each row does.

## Purpose

- Reach the app when the island cannot be used: refresh it, start it again, or quit.
- Turn the few things on and off that are wanted at once, without opening the Settings tab.
- Tell with the icon alone that something is waiting: an update, or an island that is stuck.

## Status

Drawn in Figma and approved by the user on 2026-12-28, the rows included. Not built. Today the icon has the menu of Windows with one item, Quit, made in `run()` in
[`lib.rs`](../../src-tauri/src/lib.rs); its text comes from [`texts.rs`](../../src-tauri/src/texts.rs). Everything below
describes the design; what is not decided is under [Open questions](#open-questions).

## Figma

The System tray page, `391:338`, in the Island group.

## The menu

A right click opens the menu above the icon, a left click opens the island. The arrow keys move in the menu, Enter
chooses, Esc closes. At the top are the app's name, its state and its version. The rows are in three groups:

| Row | What it does | While the island is stuck | Also in Settings |
|---|---|---|---|
| Open the island | Opens it and gives it the keyboard. Shows the shortcut | Off | The shortcut is changed there |
| Mute | For 30 minutes, 1 hour or until tomorrow, only important events show. It ends by itself, and what was missed waits in the list | Off | Quiet hours are separate |
| Hide the island | Neither the notch nor the thin line shows. The shortcut still opens the island. It is back when the app starts again | Works | No |
| Start when the computer starts | A switch | Works | General |
| Settings | Opens the island on the Settings tab | Off | |
| Check for updates | An update brings the notice with Update; without one, the row says that the app is up to date | Works | About |
| Refresh the island | Draws only the island's screen anew. Timers and settings are not touched; unfinished text is lost | Comes forward | No |
| Restart | Closes the app and opens it again, when refreshing is not enough | Works | No |
| Quit | Closes the app. Asks first when something would stop | Works | About |

Settings that are changed rarely are not here but in the [Settings tab](../tabs/settings.md).

## States

The rows never change places. What is needed appears above them, as a notice with its button.

| State | What changes |
|---|---|
| Stuck: the island's screen has not answered for 10 s | "Not responding" in the header, a notice with Refresh, and the rows that need the island are off |
| Update ready | A notice with the new version and Update |
| Muting | Pressing Mute opens the three lengths under it. Choosing one closes the menu |
| Muted | The header says so. The row becomes Unmute, with the time it ends. Pressing it ends it at once |
| Hidden | The switch is on, and the header says so |
| Quitting | Only when something would stop: a timer, a recording, an upload, or a permission Claude Code waits for. It says what, such as "12:40 left on the timer. It does not ring while the app is closed", with Cancel and Quit |
| Fallback | If the menu itself cannot be drawn, the plain menu of Windows opens, with Refresh, Restart and Quit |

## The icon

| State | Look | Tooltip |
|---|---|---|
| Normal | The notch with its orange dot | The app's name |
| Muted | A grey notch without the dot | Until when |
| Hidden | Only the outline of the notch | That the shortcut opens it |
| Update ready | A blue dot in the corner | The new version |
| Stuck | A red dot in the corner | That the island does not answer |

When several are true, the order is: stuck, update, hidden, muted. The icon is drawn for 16 px with a larger dot, because
the one of the app cannot be read at that size.

## Parts

| Component | States | Notes |
|---|---|---|
| `Tray Menu` | | The whole menu. Its notice and the lengths of Mute are hidden layers |
| `Tray Menu Row` | Default, Hover, Focus, Disabled | On the right a value, a switch or an arrow |
| `Tray Icon` | Normal, Muted, Hidden, Update, Stuck | |
| `Taskbar` | | A drawing of the taskbar for the page only, never for the app |

With them are the menu's icons, named `tepsi/`. The icon of Refresh is from the Tools page.

## Rules

- **The menu must work without the island's page.** It is there for the moment that page is stuck, so nothing in it may
  wait for the page. That is also why there is a fallback.
- **Quit asks only when something is lost.** Otherwise it closes at once.
- **Hiding never outlives the app.** Someone who forgot about it gets the island back by starting it again.
- **Update never starts by itself from here.** The user presses the button.

## Open questions

- **What draws the menu.** The menu of Windows cannot look like this. A second small window with its own page can, but it
  costs memory while it waits, or a moment when it opens. If the whole app is stuck, not only the page, neither menu opens.
- **How a stuck page is noticed.** Rust could ask the page now and then and wait for the answer. Whether 10 s is right,
  also after the computer has slept; see the empty island of 2026-12-24 in [tasks.md](../planning/tasks.md#foundation).
- **Refreshing by itself.** Whether the app refreshes a stuck page without being asked, and only shows the notice if that
  does not help.
- **When "until tomorrow" ends.** At a fixed hour, or at the end of the quiet hours.
- **Whether muting outlives a restart,** and how it meets a running focus round, which is quiet too; see
  [events.md](events.md#2-receiving-web).
- **What the shortcut does while the island is hidden:** opens it once and hides it again, or ends the hiding.
- **How the app is started with the computer.** The same switch is in the setup; see [installer.md](installer.md#screens).
- **Updates.** Where they come from is open in [settings.md](../tabs/settings.md#open-questions). Until then the row and
  the notice cannot work.
- **The hidden icon.** Windows 11 puts a new icon behind the arrow beside the clock, and the user has to drag it out.
  Whether the app tells them so.
- **Reporting a problem.** Whether the menu also gets a row that opens the issues on GitHub.
