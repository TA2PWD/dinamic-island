# Devices

Devices shows the Android phones and emulators connected to this computer. It installs APKs on them,
controls the app under development, and shows its errors. It works with the Android tools on the
computer and needs no account.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- See which phones and emulators are connected, and start or stop an emulator.
- Install a finished EAS build or a downloaded APK on a phone with one click.
- Restart, stop, clear or remove the app under development, and reach its developer menu.
- See the app's errors and warnings without opening a terminal.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Devices, `97:6579`.
- **Tab icon:** a phone; it fills when selected. See the Tab icons page (`135:1670`), number 14.
- **Lead text:** Android phones and emulators. The tab works with the Android tools on the computer, and
  needs no account.
- **Colours:** a connected phone is green, a starting emulator is purple, and a device waiting for
  permission is yellow. An error is red and a warning is yellow.

## Screens

Every view has the same top row: four chips, Devices, Install, App and Errors. In Devices there is also
Add wireless device on the right.

The other views work with the selected device.

In every list, hovering a row shows that row's buttons in place of its time.

### Devices

Phones connected by USB or Wi-Fi, and the installed emulators.

- One card per device, with a drawing of a phone or a tablet, its name, and its state.
- A connected phone shows its battery inside the drawing, its Android version and how it is connected
  (such as "Android 16, USB"), and Install APK.
- A starting emulator shows a spinner and Stop.
- A device waiting for permission shows a warning and "Waiting for permission" in yellow, and How?.
- An emulator that is off shows a play mark and Open.

### Install

Finished APKs from EAS and APKs in the Downloads folder. AAB files are not listed, because they cannot
be installed on a phone.

- One row per APK: the app and its version and build number, an EAS or Downloads label, and its state
  (such as "preview, finished 4 min ago", or the size).
- An APK being installed shows the phone and a percentage.
- One that failed shows the reason in short (such as "A newer version is on the phone") and "not
  installed".
- Hovering a row shows QR and Install on phone. QR comes from the [EAS tab](eas.md).

### App

The last installed app is selected. Clear data and Remove work only on a second press, so that they do
not happen by mistake.

- On the left, the app on the selected device: its name, its version and whether it is open (such as
  "1.3.2 (41), open"). Buttons: Restart, Stop, Clear data and Remove.
- On the right, Development: Connect to Metro, Reload, Open menu and Open link, and a switch for dark
  mode on the phone.

### Errors

Only the errors and warnings of the selected app, newest first. A click opens the detail.

- One row per entry: the message, the app, and where it happened (such as "Home.tsx:42, could not read
  undefined").
- Errors are red, warnings are yellow and marked "warning", and other lines (such as "App started") are
  grey.
- Hovering a row shows Copy and Detail.

### Other screens

| Screen | What shows |
|---|---|
| Error detail | Opened by the capsule or a row; Copy takes all of it. The top row has the error, the app and the time. The message in plain words, where it happened (such as `src/screens/Home.tsx:42`), and the step before it (such as `src/navigation/Root.tsx:15`) |
| Adding a wireless device | Wireless debugging is turned on on the phone, and it is paired once. Choices: the device, and the method (with a code or with a QR code). A field for the 6-digit code shown on the phone. Button: Pair |
| Not installed | The reason is said in plain words. The top row has the app, "not installed" and the time. The package (version and device) and the reason, such as "The version on the phone is signed with another key. If you remove it and install, the app's data on the phone is deleted." Button: Remove and install |
| Android tools | Shown at the first open, and when a tool is not found. "Android SDK found", then each tool: `adb` ready, `emulator` ready with the number of emulators, `scrcpy` missing ("needed to show the phone's screen live") with how to install it (`winget install Genymobile.scrcpy`). "Device information does not leave your computer." Button: Check again |
| No device | When no phone or emulator is on. "No device connected. Plug in a phone by USB or start an emulator." Button: Start emulator |
| Settings | Notifications and conveniences. See [Settings](#settings) |

## Parts

The tab has no components of its own. Its Parts section holds only icons: emulator, wireless, screen,
warning and package. The phone and QR icons come from the EAS tab, install from the GitHub tab, and copy
from the Clipboard tab.

## Data

| Data | Notes |
|---|---|
| Devices: name, phone or tablet, Android version, connection (USB or Wi-Fi), battery, state | From `adb` |
| Emulators: name, running, starting or off | From `emulator` |
| APKs: app, version, build number, source (EAS or Downloads), size, when it finished | From the EAS tab and the Downloads folder |
| Installs: device, progress, result, the reason when it failed | |
| The app under development on the selected device: name, version, open or not | The last installed one is selected |
| The app's errors and warnings: message, file and line, the step before, time | Newest first |
| Which Android tools are found, and the number of emulators | |
| Paired wireless devices | |

Device information does not leave the computer.

## Actions

- Start and stop an emulator; pair a wireless device.
- Install an APK on a phone; show its QR code; remove and install when the signatures differ.
- Restart, stop, clear the data of, or remove the app. Clear data and Remove work only on a second
  press.
- Connect to Metro, reload, open the developer menu, open a link, switch dark mode on the phone.
- Copy an error and open its detail.
- Check again for the Android tools.

## Events

Three events, drawn on the Closed island page (`0:1`). None is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Device connected | A device connects by USB or Wi-Fi | 3 s | Leaves no trace |
| App installed | An APK install finishes | 5 s | Open starts the app on the phone |
| App crashed | The app crashes on a connected phone or emulator | 8 s | Detail opens the error |

## Settings

Inside the tab, the Settings screen has four switches:

| Setting | Drawn as |
|---|---|
| Tell me when the app crashes | On |
| Offer to install when an EAS build finishes | On |
| Copy screenshots to the clipboard | On |
| Tell me when a device connects | Off |

## Open questions

- Where the Android SDK is looked for, and what the tab shows when it is missing entirely.
- How the full command is shown before an action that changes the phone (install, remove and install,
  clear data, remove), as the project rules ask.
- Whether Remove and install, which deletes the app's data, needs more than one press, as Clear data and
  Remove do.
- What How? shows for a device waiting for permission.
- How a phone's screen is shown live with `scrcpy`, and where a screenshot is taken; neither is drawn,
  though a setting copies screenshots to the clipboard.
- How errors are read: `adb logcat`, Metro, or both, and how they are tied to one app.
- How the step before an error is worked out.
- How "Offer to install when an EAS build finishes" relates to the EAS tab's Install when done.
- Whether iOS devices are ever in scope; only Android is drawn.
- The tab's folder name in `src/tabs/`.
