# Installer

The setup file does not open a window. It comes down from the top centre of the screen as an island, installs the app,
and hands its place over to the real island. This document covers the screens for installing, updating, repairing and
removing the app.

## Purpose

- Make the first thing a new user sees the island itself, so that installing it also shows how it works.
- Install with one click, without an administrator's permission.
- Leave nothing behind when it fails, and remove everything the app added when it goes.

## Status

Drawn in Figma, not built. `npm run app:build` still makes the standard installer of Tauri (NSIS, `bundle` in
[`tauri.conf.json`](../../src-tauri/tauri.conf.json)), with its usual windows. Everything below describes the design;
what is not decided is under [Open questions](#open-questions).

### The old name

The app was called Dinamic Island until 2026-12-29, which Windows takes for another app. So [`hooks.nsh`](../../src-tauri/windows/hooks.nsh) has the old
one's own uninstaller remove it, silently, before the new files are written: that closes the island and leaves its data, which the new app copies at
its first start ([settings.md](settings.md#the-move-from-dinamic-island)). When the old one cannot be removed, the installation goes on, and the new app asks to
close it. The new setup needs the same step.

## Figma

| Page | Id | Holds |
|---|---|---|
| Setup | `385:2331` | Installing, updating, repairing, what goes wrong, and the parts of both pages |
| Removal | `385:2332` | Removing the app |

Both are in the Setup group, after the Island group.

## Installing

### The flow

| Step | Shape | When |
|---|---|---|
| 1 | Thin line | The setup file is opened |
| 2 | Panel | The line grows into it. It waits for a choice |
| 3 | Notch | Installing, while the pointer is away |
| 4 | Capsule | Installed. Shows for 4 s |
| 5 | The island's own notch, with the time | The capsule shrinks into it, and the setup is over |

There is no last page with a Finish button. The capsule says "Hover over it to open it", and the island is already
there. Each shape grows out of the one before it, with the timings of the Closed island (`0:1`) and Open island
(`17:703`) pages; in code they are in [`motion.css`](../../src/assets/theme/motion.css).

### Screens

| Screen | What shows |
|---|---|
| Welcome | The app's icon, name and version; the language, Turkish or English; Close. "It settles at the top of your screen", one sentence about the island, and the icons of some tabs. "Needs no administrator permission, takes 8 MB". Buttons: Options and Install |
| Options | Four choices, all with a default, and Install. Going through this screen is not needed |
| Installing | The percentage, a progress bar and three steps: Files, Shortcuts, Island. Button: Cancel, which deletes what was written |

The options:

| Option | Default | Later in Settings |
|---|---|---|
| Where to install, with Change | `AppData\Local\Programs\Knoll` | No |
| Start when the computer starts | On | Yes, in General |
| Update by itself, when the computer is idle | On | Yes, in About |
| Put a shortcut on the desktop. The Start menu gets one either way | Off | No |

### Closed

| State | Shape | What shows |
|---|---|---|
| Installing | Notch | A ring, the percentage and "Installing". The panel opens again under the pointer |
| Installed | Capsule | "Knoll installed" and "Hover over it to open it" |
| Could not install | Capsule | The reason in two or three words, and Try again. Stays until it is answered |

### When something is already installed

The setup file looks for an installed version first. One of these takes the place of Welcome:

| Installed | What shows |
|---|---|
| An older version | Both versions and Update. Settings, accounts and notes stay. The options are not asked again. The island closes for a few seconds and opens again |
| The same version | Repair, which writes the files again and leaves the settings alone; Remove, which goes to the [removal](#removing) screen; Open the island |
| A newer version | Both versions, and that there is nothing to do. It does not go back to an older version, because the settings file belongs to the newer one |

### When it fails

The screen names the reason, what the user can do, and that the half-written files are deleted. It is drawn for a full
disk: how much is needed and how much is free, with Choose a place and Try again.

## Removing

It opens from the list of apps in Windows Settings, or from Remove in the setup file. The flow is the reverse of
installing: the notch with the time grows into the panel, shrinks to a notch while it works, tells the end in a
capsule, and leaves as a thin line through the top edge.

| Screen | What shows |
|---|---|
| Approval | Everything that goes, on one screen: the app and its shortcuts, also from start-up and the tray; the connection to Claude Code, where the settings file is backed up and only the island's own entries go. "Delete my data too", off. Buttons: Cancel and Remove |
| Deleting the data too | With the switch on, the row counts what is lost, such as 12 notes and 6 copies on the shelf. "Cannot be undone. The notes in Google stay", in yellow. The button becomes Remove and delete |
| Removing | The percentage, the bar and three steps: Island, Connections, Files. It cannot be stopped |
| Notes not in Google yet | Only when the data goes too. Send first, after which the removal goes on, or Delete anyway |
| Could not remove | Looked at before anything is deleted, so the app is never left half removed. "The folder is open in another program", with Cancel and Try again |

The last capsule says "Your settings and notes are still here", or "Your data is deleted too".

What each choice deletes:

| What | Where | Remove | Remove and delete |
|---|---|---|---|
| The app, its shortcuts, start-up and the entry in the list of apps | The chosen folder and Windows | Yes | Yes |
| The island's hooks and `statusLine` | The settings of Claude Code; see [claude-code.md](../tabs/claude-code.md#setup-and-undo) | Yes, after a backup | Yes, after a backup |
| Settings | `app_config_dir`; see [settings.md](settings.md#the-file) | No | Yes |
| Notes, shelf copies, clipboard, timers and what the tabs keep | `app_local_data_dir` | No | Yes |
| Sign-ins | Windows Credential Manager | No | Yes |
| What is left from before the new name, as a backup | The folders and sign-ins in [settings.md](settings.md#the-move-from-dinamic-island) | No | Yes |
| Notes in Google | The user's calendar and Drive | No | No |

## Parts

On the Setup page, used by both pages:

| Component | States | Notes |
|---|---|---|
| `Setup Panel` | | The open island without the tab bar. The content area is the same 608×224 |
| `Setup Island` | Installing, Installed, Could not install, Removing, Removed | The closed states, with the sizes of `Island` |
| `Setup Progress` | 40 %, 64 % | The width of its `Fill` layer is the percentage |
| `App Icon` | | From [`icon.svg`](../../icon.svg) |

The rest are the shared components of the Foundations page, and `Setting Row` of the Settings page.

## Rules

- **A panel that waits for an answer stays open** when the pointer leaves; a new user does not know yet that hovering
  opens it. Only the working panel shrinks to the notch.
- **Enter installs, Esc closes.** On the removal screen Enter does nothing, so the app cannot be removed by accident.
- **Data is never deleted by default.** The user turns that on, sees what is lost, and presses a button that says so.
- **Failing leaves nothing behind.** Installing deletes what it wrote; removing checks first, then deletes.
- **Files of others are backed up first,** such as the settings of Claude Code.
- **The language chosen at the start** is that of Windows, and the choice is kept as the island's `language` setting.

## Open questions

- **What draws it.** The user has put this choice off until the setup is written. NSIS cannot draw these screens; it only allows its own pages with other pictures and texts. Two ways:
  - The app's own `.exe` is also the setup file. Opened from outside its folder, it shows these screens and copies itself.
    It uses the same window, theme and texts, and there is one file to build. The copying, the shortcuts, the entry in
    the list of apps and the removal are then ours to write. This is the suggested way.
  - A small program draws the screens and runs the NSIS installer silently inside. Windows' side is ready-made, but there
    are two programs to build, and the percentage is only a guess.
- **The warning of Windows.** An unsigned file downloaded from the internet first gets the SmartScreen warning, before
  the island can show. It will not be signed ([decision 060](../planning/decisions.md#060-the-setup-file-is-not-signed)); the warning is still to be
  explained in [install.md](../user/install.md).
- **How long it takes.** Copying a few megabytes may be over before the percentage can be read. Whether the working state
  gets a shortest time, or is skipped.
- **The keyboard.** The island's window does not take the focus; see [input.md](input.md). How the setup gets Enter and Esc.
- **The taskbar.** Whether the setup shows there, so that it can be found again behind a full-screen app.
- **WebView2 missing.** Windows 11 comes with it, but it can be removed. What shows then, since the screens need it.
- **Another folder.** Which folders can be chosen, when the app asks for no administrator's permission.
- **Updates.** Whether an update that installs by itself uses these screens; where updates come from is open in
  [settings.md](../tabs/settings.md#open-questions).
- **Choosing tabs.** Whether the first start asks which tabs to show, so that a friend who does not write code does not
  get Docker and SSH.
