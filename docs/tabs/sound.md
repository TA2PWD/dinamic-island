# Sound

Sound puts the output device, the microphone and the volume of every app on one screen. It also mutes
the microphone in every app at once, and lowers other sounds while a meeting uses the microphone.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Change the volume of the output device, the microphone and each app that plays sound.
- Mute one app, or the microphone in every app at once.
- Switch the output device or the microphone.
- Lower other sounds while a meeting uses the microphone, and bring them back after.
- Test the microphone before a meeting.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Sound, `118:1552`.
- **Tab icon:** a speaker with sound waves; it fills when selected. See the Tab icons page (`135:1670`),
  number 20.
- **Lead text:** the output device, the microphone and the volume of every app on one screen.
- **Colours:** the sliders are white. A muted app and a muted microphone turn grey. The microphone test
  draws its level in green.

## Screens

The top row says what is happening on the left, and has one button and Settings on the right.

### General

The output and the microphone on the left, the apps playing sound on the right. The mouse wheel also
changes a volume, and clicking an app's speaker mutes that app.

- The top row says how many apps play sound ("3 apps playing sound"), with Mute microphone.
- **Output card:** the device, a detail line ("Output, battery 80%"), a slider and the volume ("64%").
- **Microphone card:** the microphone, who uses it ("In use by Meeting"), a slider and the level.
- Clicking either card opens Device choice.
- **App rows:** the app's icon and name, a slider, the volume and a speaker button. A muted app is grey,
  with a crossed speaker. Hovering a row shows the slider's knob.

### Device choice

Opened by clicking the output card. On the microphone card, the same screen lists the microphones.

- The title is "Sound output", with a back button.
- One row per device with its icon, name and connection ("Bluetooth, battery 80%", "Built-in",
  "HDMI") and its volume. The device in use carries the tag "In use".
- Hovering another device shows Switch to this in place of its volume.
- Below the list: "Each device's volume is remembered separately. When headphones are plugged in, the
  island switches to them by itself."

### Microphone off

The microphone is muted in every app at once: even when an app shows it as on, no sound goes out. A
shortcut also turns it off and on.

- The top row says "Microphone off, in every app", with Turn microphone on.
- The microphone card turns grey, with a crossed microphone, "Not sending sound" and "Off" in place of
  the level.

### In a meeting

When an app starts using the microphone, the other sounds are lowered. When the meeting ends, they go
back to how they were.

- The top row says "Other sounds lowered, until the meeting ends", with Back to the old volume.
- The meeting app moves to the top of the list. The others are drawn lower (Music 70% to 20%, Chrome
  45% to 15%); a muted app stays muted.

### Other screens

| Screen | What shows |
|---|---|
| App detail | Opened by clicking an app's name. The app's volume slider; its Output (Default, Headphones, Speaker); and what it does In a meeting (Lower, Mute, Leave alone). Default and Lower are drawn selected |
| Microphone test | Before joining a meeting. The level as green bars while speaking, with Stop. "Your voice comes through well." and "Headset microphone. What you say is not recorded; only its level is measured." |
| Headphones disconnected | The speaker starts muted and music stops. The top row says "Headphones disconnected, switched to the speaker", with Turn sound on. The output card shows the speaker as "Output, built-in" with "Off"; the microphone card shows the built-in microphone, "Not in use" |
| No audio device | When no output device is connected. "No audio device found. It shows here when headphones or a speaker are connected." Button: Open Windows setting |
| Microphone access off | When the microphone test opens without permission. "Microphone access is off. Permission is needed only to measure the level." Buttons: Cancel and Open Windows setting |
| Settings | Shortcuts change in the Settings tab. See [Settings](#settings) |

## Parts

Components on the page:

| Component | States | Notes |
|---|---|---|
| `App Volume Row` | Normal, Hover, Muted | An app row: icon, name, volume, speaker button. The slider is placed over it on each screen |
| `Audio Device Card` | Normal, Hover, Microphone off | The output or microphone card: icon, name, detail line, volume and an arrow |

With them are the tab's icons: sound on, sound off, microphone, microphone off, headphones, speaker,
monitor and music.

## Data

| Data | Notes |
|---|---|
| Output devices: name, kind, connection, battery for Bluetooth, volume, which is in use | Each device's volume is remembered separately |
| Microphones: name, level, whether muted, which app uses it | |
| Apps playing sound: name, icon, volume, whether muted, output device | Apps playing no sound are listed only if the setting is on |
| Each app's choice for meetings: Lower, Mute or Leave alone | |
| The volumes before a meeting lowered them | For Back to the old volume |
| Whether the island has microphone permission | Only for the microphone test |

## Actions

- Change the volume of the output, the microphone or an app, with the slider or the mouse wheel.
- Mute or unmute an app.
- Mute or unmute the microphone in every app, from the island or with a shortcut.
- Switch the output device or the microphone.
- Choose an app's output device and what it does in a meeting.
- Bring back the volumes from before a meeting.
- Turn the speaker on after headphones disconnect.
- Test the microphone.
- Open the Windows sound or privacy setting.

## Events

The Closed island page (`0:1`) draws these sound and microphone events among the computer's events.
None is in the event catalogue yet; see [events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Volume changed | The volume changes | 1.5 s | Counted from the last change. Leaves no trace |
| Sound output changed | The output device changes | 3 s | Shows instead of "Bluetooth device connected" when Bluetooth headphones connect |
| Microphone on | An app turns the microphone on | 3 s | Stays on the side island until it is turned off |
| Microphone turned off | From the island or with the shortcut | 2 s | The side island closes too |

The side island is described in [island.md](../systems/island.md).

## Settings

Inside the tab, the Settings screen has four switches. The microphone shortcut is changed in the
[Settings tab](settings.md).

| Setting | Drawn as |
|---|---|
| Lower other sounds in a meeting | On |
| Start the speaker muted when headphones disconnect | On |
| Warn when the headphone volume passes 80% | Off |
| List apps that play no sound too | Off |

## Open questions

- How app volumes and mutes are read and changed through Windows, and how often the list is read.
- How the microphone is muted in every app at once, and what the shortcut is by default.
- Whether an app's output device can be changed; Windows offers no public way to do it.
- How a meeting is recognised: any app that uses the microphone, or a list of meeting apps.
- How much other sounds are lowered in a meeting, and what Back to the old volume does when the user
  changed a volume during the meeting.
- How music is stopped when headphones disconnect, and how this relates to the
  [Music tab](music.md).
- Where a Bluetooth device's battery comes from.
- What the mouse wheel changes, over which part, and in what steps; the Music tab also uses the wheel.
- Whether the island remembers each device's volume, or Windows already does.
- What the headphone volume warning looks like; no event is drawn for it.
- Which of the events above belong to this tab, and which to the island itself.
- The tab's folder name in `src/tabs/`.
