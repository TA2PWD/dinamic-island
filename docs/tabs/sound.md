# Sound

Sound puts the output device, the microphone and the volume of every app on one screen. It also mutes
the microphone in every app at once, and lowers other sounds while a meeting uses the microphone.

The plan was agreed with the user on 2026-12-29.

## Purpose

- Change the volume of the output device, the microphone and each app that plays sound.
- Mute one app, or the microphone in every app at once.
- Switch the output device or the microphone.
- Lower other sounds while a meeting uses the microphone, and bring them back after.
- Test the microphone before a meeting.

## Status

Built, with its [motion](#motion). Everything drawn is built, apart from the capsule of a changed volume ([Events](#events)).

| File | What it does |
|---|---|
| [`src-tauri/src/sound.rs`](../../src-tauri/src/sound.rs) | Names the devices and the apps, decides about meetings and what is told, keeps the choices in `sound.json` |
| `Audio` in [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | Reads and changes the devices and the mixer of Windows, and listens to the microphone |
| [`src/sound/`](../../src/sound/) | The same as the web side reads it, with its rules and texts |
| [`src/tabs/sound/`](../../src/tabs/sound/) | The screens; `moves.ts` takes one to the next, `turn.ts` and `Volume.tsx` let a number run along with its slider |
| [`src/assets/styles/tabs/sound.css`](../../src/assets/styles/tabs/sound.css) | Their styles |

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
changes a volume, by 5 % a notch, and clicking an app's speaker mutes that app. An app stays in the list for 10 s after it fell silent, so that it
does not jump between two songs.

- The top row says how many apps play sound ("3 apps playing sound"), with Mute microphone.
- **Output card:** the device, a detail line ("Output, battery 80%"), a slider and the volume ("64%").
- **Microphone card:** the microphone, who uses it ("In use by Meeting"), a slider and the level.
- Clicking either card opens Device choice.
- **App rows:** the app's icon and name, a slider, the volume and a speaker button. A muted app is grey,
  with a crossed speaker. Hovering a row shows the slider's knob.

### Device choice

Opened by clicking the output card. On the microphone card, the same screen lists the microphones, and Test
microphone at the top opens the microphone test.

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

When an app has used the microphone for 5 s, the other sounds are lowered to a third. When the meeting ends, they go
back to how they were, except those the user changed meanwhile. An app that is no meeting is taken out in its details
([decision 064](../planning/decisions.md#064-whatever-uses-the-microphone-for-five-seconds-is-a-meeting)).

- The top row says "Other sounds lowered, until the meeting ends", with Back to the old volume.
- The meeting app moves to the top of the list. The others are drawn lower (Music 70% to 20%, Chrome
  45% to 15%); a muted app stays muted.

### Other screens

| Screen | What shows |
|---|---|
| App detail | Opened by clicking an app's name. The app's volume slider; its Output (Default, Headphones, Speaker); and what it does In a meeting (Lower, Mute, Leave alone). Default and Lower are drawn selected. For a muted app the slider is grey, with "Off" in place of the volume. For an app that uses the microphone the last row is "With the microphone": Meeting or Not a meeting |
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

How it is read and changed:

- **Volumes of apps** are those of the mixer of Windows, Spotify's too
  ([decision 063](../planning/decisions.md#063-the-sound-tab-turns-every-app-in-the-mixer-of-windows)).
- **Switching a device**, for everything or for one app, uses interfaces Windows does not document. When they do not answer, the button opens the sound
  settings of Windows ([decision 062](../planning/decisions.md#062-sound-devices-are-switched-through-interfaces-windows-does-not-document)).
- **The volume of each device** is remembered by Windows itself.
- **Turning the microphone off** mutes every microphone that is connected, not only the one in use. Those that were muted before stay muted when it is turned on.
- **The battery** of a Bluetooth device comes from where the Home tab reads it ([home.md](home.md#the-devices-batteries)).
- **Music stops** when headphones disconnect through the media controls of Windows, as in the [Music tab](music.md).

## Actions

- Change the volume of the output, the microphone or an app, with the slider or the mouse wheel. The wheel turns the volume over a slider; over the rest of
  the list it scrolls the list.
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
See [events.md](../systems/events.md) for their rules.

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Volume changed | Never: Windows shows its own at the volume keys, and there would be two | | Drawn, not built |
| Sound output changed (`sound-output`) | The output device changes | 3 s | Shows instead of "Bluetooth device connected" when Bluetooth headphones connect |
| Microphone on (`microphone-on`) | An app turns the microphone on | 3 s | Stays on the side island until it is turned off |
| Microphone turned off (`microphone-off`) | From the island or with the shortcut | 2 s | The side island closes too |
| Headphones are loud (`headphones-loud`) | Their volume passes 80 %, while its setting is on; again only after it was at 75 % or less | 6 s | "85%", "Headphones are loud" and Turn down to 80% |

The side island shows a red microphone while an app uses it, and a press on it opens this tab. It is described in
[island.md](../systems/island.md#the-side-island).

## Settings

Inside the tab, the Settings screen has four switches. The microphone shortcut is `Ctrl+Alt+M`
from the start, kept in `settings.json`; it is changed there until the [Settings tab](settings.md) exists.

| Setting | Drawn as |
|---|---|
| Lower other sounds in a meeting | On |
| Start the speaker muted when headphones disconnect | On |
| Warn when the headphone volume passes 80% | Off |
| List apps that play no sound too | Off |

## Motion

Chosen by the user on 2026-12-30 and, for the rest of the tab, on 2027-01-02, and drawn first: the sixteen scenes and their timings are in the "Geçişler"
section of the Sound page (`538:1348`), those of the side island on the Closed island page (`10:202`).

Between the screens:

- **A device card opens into its list.** Its ground widens over the list in 380 ms and fades, the name flies into the row of the device in use, and the rows
  come one after the other, 45 ms apart. Back, the ground of the list draws together into the card.
- **The row of an app grows into its details** in 380 ms: the name flies to the title, the slider glides to its place and becomes longer with its number
  beside it, and the options come one after the other, 40 ms apart. Back, it all goes the other way, and the ground of the row fades last.
- **Settings and the microphone test** slide in from the right, 16 px, and back.
- **No audio device** and **Microphone access off** come by themselves, so they do not slide: what was there fades out before they fade in.

On a screen:

- **In a meeting** the app that talks glides over the others to the top in 420 ms, and the others make room. The sliders and their numbers go down
  together in 600 ms, a little later. After the meeting it goes the other way round. In Figma both happen at once; in the app the row moves as soon as the
  microphone is used, and the volumes go down after the 5 s.
- **Muting an app** fades the waves of its icon and draws the two lines of the cross one after the other, while the row turns grey in 240 ms.
  **Turning the microphone off** draws the line across its icon, and the card turns grey. Turning them on takes the lines away again.
- **The wave of the microphone test** enters at the right and flows to the left without a break, 36 levels or about two seconds of it, and fades at both ends.
  The levels do not come evenly: `flowed` in `state.ts` keeps the pace.
- **Texts that change**, in the top row, on the microphone card and under the wave, fade out in 90 ms before the new ones fade in.
- **A volume the user turns** follows the hand at once. One that **changes elsewhere**, such as with the volume keys, flows to its new level in 240 ms, and the
  number counts along.
- **Another device in use:** in the list the tag "In use" glides to its row in 300 ms, and the two icons change colour. On its card the icon and the name fade
  out and the new ones in, and the slider flows to the volume of the new device.
- **Devices and apps that come and go** fade, and the others glide to their places; the note under the devices goes along. In "3 apps playing sound" only the
  number moves.
- **A choice in the details of an app:** the ground behind the chosen button glides to the other one in 220 ms.
- **Under the pointer** the ground of a card or a row fades in, the knob of a slider grows, and Switch to this grows in place of the volume.
- **What changed while the tab was hidden** does not move when it is shown.

With reduced motion everything is at its end at once, and the wave moves a whole level at a time. The curves are in `motion.css` (`--motion-sound-*`), the times that the code needs in
`island.ts` (`WORDS`, `TURN`, `SOUND`). The icons that are crossed out are `sound-switch` and `microphone-switch`.

## Tried

On 2026-12-29, in a copy of the app with data of its own, on a computer with a speaker, a monitor and a built-in microphone. The sounds were
silence from programs started for the trial:

- The volume of an app and muting it; giving it another device and taking it back. An app that plays through the current interfaces of Windows moves at
  once; one that uses the old `PlaySound` moves when it starts the next time.
- A program that records: its capsule, the other sound going from 90 % to 30 % after 5 s, and back to 90 % when it ended.
- Turning the microphone off and on, and the level in the microphone test.
- Every screen, both languages, the wheel and dragging, in a browser with made-up data; on 2026-12-30 the motion too, frame by frame, and on 2027-01-02 the rest of
  it, also broken off half way, with a volume turned by hand, with the tab hidden and with reduced motion.

The ignored test `the_sound_of_an_app_and_the_devices` in `win32.rs` asks the real devices the same things and puts everything back:
`cargo test --lib the_sound_of_an_app -- --ignored`.

On 2026-12-30 the user tried the installed app, and all of it worked: the side island coming and going, also beside the thin line; other sounds
lowered in a real meeting, and back after; `Ctrl+Alt+M`; the microphone test; headphones plugged in and out, with the music that stops and
the speaker that starts muted.

### To try

- The motion of 2027-01-02 in the installed app, with the volume keys and real devices.
- Switching the output for everything to another device, and back.
- Bluetooth headphones with their battery, and the warning of loud headphones.
- A computer whose microphone is forbidden to desktop apps.
- Windows can lower other sounds during a call by itself (Communications, in its sound settings). Whether the two add up is to be tried.
