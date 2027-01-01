# Settings

Settings holds the island's own choices: which tabs show and in what order, which events appear, the
shortcuts, the connected accounts, and where and when the island shows. Each tab's own settings stay
inside that tab.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions). How the settings are stored is in
[systems/settings.md](../systems/settings.md).

## Purpose

- Turn tabs on and off, put them in order, and group them into folders.
- Choose which events show on the island, and set quiet hours.
- Change the shortcuts.
- Connect, reconnect and disconnect accounts, and see which local tools the tabs found.
- Choose where and when the island shows, and how it moves.
- Back up, restore and reset the settings, update the app, and quit it.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet. Today the settings live in
`settings.json` and are edited by hand; see [systems/settings.md](../systems/settings.md).

## Figma

- **Page:** Settings, `146:1589`, in the Island group.
- **Tab icon:** sliders; their circles fill when selected. See the Tab icons page (`135:1670`), number
  26. It always sits at the right end of the tab bar.
- **Lead text:** tabs, events, shortcuts, accounts and the island's behaviour. Each tab's own settings
  stay inside that tab.
- **Colours:** a connected account and a found tool are green. An expired session and a taken shortcut
  are yellow. Disconnect is red on its confirm screen. A folder that a tile is dragged onto gets a blue
  outline.

## Screens

The top row has five chips: Tabs, Events, Shortcuts, Accounts and General. Each view has one more
button on the right.

### Tabs

Clicking a tile turns its tab on or off. The order here is the order in the tab bar, and dragging
changes it. Home and Settings always stay.

- The top row says how many tabs are on ("14 / 24 on").
- One tile per tab, with its icon and name. A tab that is off is dim. Hovering an on tile shows a ×.

**While sorting:** the place where the tile will land stays empty, and the tab bar above changes at the
same time.

**Folders:** when a tile is dropped right on top of another, the two become a folder. Dropped between
them, only the order changes.

- A folder is one tile in the list too, showing the icons of its tabs. Clicking it opens it; dragging it
  changes its order.
- Below the list: "To make a folder, drop a tile on top of another."

**Editing a folder:** the name is typed straight into the title. The × on a tab takes it out of the
folder; clicking a tile under "Tabs that can be added" adds it. Dissolve folder is on the right.

- "Holds at most 8 tabs. When one tab is left, the folder dissolves by itself."

### Events

Which events show on the island. A group is chosen on the left; the tabs' events are further down the
same list. Quiet hours is on the right of the top row.

- **On the left:** one row per group with its icon and how many are on: Notifications, calendar and
  weather ("All on"), Power ("All on"), Connection ("3 of 4 on"), Keyboard ("2 of 3 on").
- **On the right:** the chosen group's events, each with a note and a switch. For Keyboard: Caps Lock
  changed ("shows 1 s", on), Num Lock changed ("only when the key is pressed", off) and Keyboard
  language changed ("shows 1 s", on).

### Shortcuts

They work while the island is closed too. Clicking a row asks for the new keys. Reset to defaults is on
the right.

| Shortcut | Drawn as |
|---|---|
| Open the island | Ctrl Alt Space |
| Search | Ctrl Alt F |
| Clipboard | Ctrl Alt P |
| Mute and unmute the microphone | Ctrl Alt M |
| Start and stop recording | Ctrl Shift 6 |
| Capture a region | Ctrl Shift 1 |
| Capture a window | Ctrl Shift 2 |
| Capture the full screen | Ctrl Shift 3 |
| Take text from the screen | Ctrl Shift 4 |
| Take a colour from the screen | Ctrl Shift 5 |

### Accounts

The connected services. An expired one is written in yellow. Sign-ins are kept in Windows Credential
Manager. Local tools is on the right.

| Account | Drawn as |
|---|---|
| Google | `deniz@ornek.com` and one more account; Calendar, Notes and Drive; "Connected" |
| GitHub | `deniz`; repos, issues, PRs and Actions; hovered, showing Disconnect |
| Slack | `deniz@sirket.com`; "Session expired" in yellow, with Reconnect |
| Expo | Builds, submissions and updates; not connected, with Connect |

### General

Where and when the island shows. The list scrolls down. About is on the right.

| Setting | Choices | Drawn as |
|---|---|---|
| Start when the computer starts | "Opens quietly in the tray" | On |
| Screen to show on | Main screen, The one with the pointer | Main screen |
| On a maximised window | Thin line, Notch, Hidden. "Always hidden in full screen" | Thin line |
| Opening delay | None, 0.2 s, 0.5 s. "When the pointer comes over it" | None |
| Event sounds | "Reminders and timers always sound" | On |
| Hide in screen sharing | "The island does not show in the shared picture" | On |
| Reduce motion | "Fades instead of growing and shrinking" | Off |
| Show the date in the notch | "When off, only the time stays" | On |

### Other screens

| Screen | What shows |
|---|---|
| Changing a shortcut | The keys are written as they are pressed. The title is "Clipboard shortcut", with Cancel and Save. "Press the new shortcut", the keys (Ctrl Alt B), and "Current: Ctrl Alt P. Delete removes the shortcut, Esc cancels." |
| Shortcut taken | Says which job uses it, and nothing is taken without approval. "This shortcut is taken" and the keys (Ctrl Shift 4) in yellow. "Take text from the screen uses it. If you give it to Clipboard, that one is left without a shortcut." Buttons: Choose another and Give to Clipboard |
| A tab's events | The same values as the tab's own settings. "Slack events, 2 of 2 on", with Tab's settings. Message arrives ("DMs and groups only, 8 s", on), Mentioned ("your name or an announcement, 8 s", on), Sound alert (off). "Message content and focus options are in the Slack tab's settings." |
| Quiet hours | Only important events show. Every night, 22:00 – 08:00 (on); While focusing, "lifts when the timer ends" (on); In a meeting, "while the microphone or camera is on" (off). "Still shows: reminder, timer, Claude approval, battery below 10%, no internet." |
| Disconnecting | Says first what will stop. "GitHub, deniz", with Cancel and Disconnect. When disconnected: the GitHub tab stays empty and asks you to connect again; review, mention and Actions events stop; the sign-in is deleted from Windows Credential Manager. "Repos on the computer and your data on GitHub are not touched." |
| Local tools | The programs the tabs use. "5 / 6 found", with Scan again. One card per tool with the tab that uses it and its state: `docker` (Docker tab, running), `tailscale` (Tailscale tab, connected), `adb` (Devices tab, found), `ssh-control` (SSH tab, v0.7.0), `eas-cli` (EAS tab, found), `scrcpy` (for the phone screen, not installed) |
| About | Version, update and backup. "Knoll, version 0.1.0, up to date", with Check for updates. Install updates by themselves, "when the computer is idle" (on); Back up settings, "sign-ins are not written to the file", with Export and Import; Reset settings, "a backup is taken first, accounts stay connected", with Reset; Quit the app, "open it again from the Start menu", with Quit |

## Parts

Components on the page:

| Component | States | Notes |
|---|---|---|
| `Tab Tile` | On, Hover, Dragging, Off, Folder | Clicking turns the tab on or off. A folder tile shows its tabs' icons; a folder target has a blue outline |
| `Setting Row` | On, Off | A setting with a note and a switch |
| `Shortcut Row` | Normal, Hover | Clicking asks for new keys |
| `Event Group Row` | Normal, Selected | A group with its icon and how many of its events are on |
| `Account Row` | Connected, Hover, Needs reconnecting, Not connected | The service, the account, what it gives, and its state or button |

With them is one icon: info.

## Data

| Data | Notes |
|---|---|
| Which tabs are on, their order, and the folders with their names and tabs | Home and Settings always stay |
| Which events are on, by group and by tab | A tab's events share their value with the tab's own settings |
| Quiet hours: every night with its times, while focusing, in a meeting | Some events still show |
| The shortcuts | |
| Accounts: service, account names, state | Sign-ins are kept in Windows Credential Manager, never in the settings file |
| Local tools: name, the tab that uses it, state or version | Found by scanning |
| General: start with the computer, screen, on a maximised window, opening delay, event sounds, hide in screen sharing, reduce motion, show the date | |
| Version and update state; install updates by themselves | |

Some of these are already in `settings.json`; see [systems/settings.md](../systems/settings.md):

| In the design | In `settings.json` |
|---|---|
| Opening delay | `openDelayMs` |
| On a maximised window | `overMaximised` |
| Show the date in the notch | `showDate` |
| Quiet hours, every night | `quiet` |
| Which events are off, and which only go to the missed list | `eventsOff`, `eventsOnlyMissed` |
| Open the island shortcut | `shortcuts.open` |

## Actions

- Turn a tab on or off; drag it to a new place; drop it on another to make a folder.
- Rename a folder, add and remove its tabs, dissolve it.
- Turn events on or off, by group or by tab; open a tab's own settings.
- Set quiet hours.
- Change, remove or reset a shortcut; give a taken shortcut to another job after approval.
- Connect, reconnect or disconnect an account; disconnecting asks first.
- Scan for local tools again.
- Change the General settings.
- Check for updates; export, import or reset the settings; quit the app.

Starting with the computer, checking for updates and quitting are also in the menu of the [system tray](../systems/tray.md#the-menu).

## Events

The tab has no events of its own. The Events view turns the other events on and off; see
[events.md](../systems/events.md).

## Settings

This tab is where the island's settings are changed. It has no separate Settings screen.

## Open questions

- How the tab writes `settings.json`. A change to the file already takes effect at once, except for the shortcut;
  see [settings.md](../systems/settings.md#while-the-app-runs).
- The opening delay is drawn as None, but the default in `settings.rs` is 200 ms. Which is the default.
- What "14 / 24 on" counts: there are 24 tiles, and Home and Settings, which are always on, have none.
- What the × on a hovered tile does: turn the tab off, like clicking it.
- How folders show in the tab bar, and how they relate to the [Home tab](home.md).
- How a tab's events stay the same value in both places: some tabs have switches of their own, such as "Tell me when the work is done" in Claude Code.
- The Events list is drawn with a switch of two positions. Each event now has three ways (Show, Only missed, Off); draw the choice. Groups, ways and
  writing are there already, in `src/events/switches.ts`; see [events.md](../systems/events.md#7-turned-off-events).
- How shortcuts are registered and checked against other apps, not only against the island's own jobs.
- How each account is connected (sign-in in the browser, a token), and what "1 more account" for Google
  looks like.
- How Import works with the settings backup, and whether a reset can be undone from the backup it takes.
- Where updates come from, and how they are installed.
- How "Hide in screen sharing" keeps the island out of a shared screen, and whether it is the same as
  keeping it out of the Capture tab's screenshots.
- "Screen to show on" is drawn with two choices only. The user also wants to pick a certain monitor, or several at once; draw that, and
  decide what happens when the chosen monitor is unplugged. See
  [decision 057](../planning/decisions.md#057-the-island-is-on-the-main-monitor-until-the-settings-tab).
- How "Screen to show on: The one with the pointer" moves the window between screens; see
  [window.md](../systems/window.md).
- The tab's folder name in `src/tabs/`.
