# Tools

Tools is a set of small developer tools. The user pastes text, the tab recognises its type and picks the
right tool, and the result is copied with one click. Nothing leaves the computer.

This document records the design and what was settled with the user on 2026-12-30. What is left is under
[Open questions](#open-questions).

## Purpose

- Read a one-line JSON response, and find the error in broken JSON.
- See what is inside a JWT and when it expires.
- Turn a timestamp into a date, and back.
- Encode and decode Base64 and URL text.
- Try a regular expression against sample text.
- Make a UUID, a password or a secret key.
- Turn a link into a QR code to open it on the phone.

## Status

Built, with its [motion](#motion). Everything drawn is built.

| File | What it does |
|---|---|
| [`src/tabs/tools/read.ts`](../../src/tabs/tools/read.ts) | Recognises the type, and reads tokens, times, encoded texts and links |
| [`src/tabs/tools/json.ts`](../../src/tabs/tools/json.ts) | Reads JSON that may be broken, says what is wrong, mends it and writes it |
| [`src/tabs/tools/pattern.ts`](../../src/tabs/tools/pattern.ts), [`pattern.worker.ts`](../../src/tabs/tools/pattern.worker.ts) | Regular expressions, and the worker that looks for the matches |
| [`src/tabs/tools/generate.ts`](../../src/tabs/tools/generate.ts) | Ids, passwords and keys |
| [`src/tabs/tools/`](../../src/tabs/tools/) | The screens: `ToolsPanel.tsx` decides which one is seen |
| [`useStage.ts`](../../src/tabs/tools/useStage.ts), [`Roll.tsx`](../../src/tabs/tools/Roll.tsx), [`Scramble.tsx`](../../src/tabs/tools/Scramble.tsx), [`rings.ts`](../../src/tabs/tools/rings.ts), [`useFold.ts`](../../src/tabs/tools/useFold.ts), [`useMarks.ts`](../../src/tabs/tools/useMarks.ts) | The [motion](#motion): from one screen to the next, a word that changes, a value that is made, the QR code in rings, the lines of JSON that fold, and the matches that take their colour |
| [`src/tools/store.ts`](../../src/tools/store.ts) | The choices, and what only the Rust side can do |
| [`src-tauri/src/tools.rs`](../../src-tauri/src/tools.rs) | Keeps the choices in `tools.json`, makes the QR codes and their pictures, finds the address of the computer |
| [`src/assets/styles/tabs/tools.css`](../../src/assets/styles/tabs/tools.css) | The styles |

## Figma

- **Page:** Tools, `125:1582`.
- **Tab icon:** brackets inside a square; the square fills when selected. See the Tab icons page
  (`135:1670`), number 21.
- **Lead text:** paste the text, let it recognise the type, copy the result. Nothing leaves the
  computer.
- **Colours:** the type label in the input is blue. An expired token and a JSON error are red; regex
  matches are turquoise (`accent/note`).

## Screens

Every tool view has the same top row: the input with the text and its type label on the right, and a
clear button. A row in a result card copies its value when clicked; hovering it shows a copy mark. The row, or the
button that copies, says "Copied" for 1.5 seconds.

### Recognising the type

The first type that fits is taken, in this order. The label on the right of the input shows it, and a click on the label opens the list of all
types, to pick another.

| Order | Type | Fits when |
|---|---|---|
| 1 | JWT | Three parts with dots between them, and the first one is a JWT header |
| 2 | JSON | It starts with `{` or `[` |
| 3 | Link | It is an `http(s)` address |
| 4 | Timestamp | It is a number in seconds or milliseconds, or a written date |
| 5 | URL-encoded text | It has codes such as `%40` |
| 6 | Base64 | It decodes to readable text |
| 7 | Text | Everything else |

Regex is never guessed; it is picked from its card or from the list.

### Opening view

Pasting picks the tool by itself. The cards are for starting when there is no text at hand.

- The input says "Paste something, let it recognise the type", with a `Ctrl V` hint. Next to it is
  Settings.
- A click on the hint pastes too: when the pointer opened the island, the keyboard is still in the user's app. With no text on the
  clipboard, the input says so.
- Seven cards, each with an icon, a name and a line: JSON (format, find the error), JWT (see inside and
  expiry), Timestamp (turn into a date), Base64 and URL (encode, decode), Regex (try a pattern), Generate
  (UUID, password, key), QR (open with the phone).

### JWT

The token's content and expiry are shown. A click on a row copies its value. The signature is not
checked, because that needs the secret key.

- At the top, the expiry in words (such as "Expired 12 min ago" in red) and "signature not checked".
  Button: Copy content.
- One row per claim, every claim of the token: the known ones first, such as the user, the role, issued at and expires at, with how long ago. The
  rest follow under their own names. The rows scroll inside the card.

### JSON

A one-line response becomes readable. Long content scrolls inside the card.

- The formatted JSON with line numbers.
- At the bottom, the number of fields and the size (such as "4 fields, 63 bytes").
- Buttons: Make one line and Copy.

### QR

Shown when a link is pasted. For a local address, it says that the phone must be on the same network.

- On the left, the QR code. On the right, "Scan with the phone's camera", the address (such as
  `http://192.168.1.20:5173`) and "Local address; the phone must be on the same network."
- Buttons: Save and Copy image. Save puts a PNG in the Downloads folder, and then becomes Show in folder.
- A phone cannot open `localhost`, so the address of this computer on the network takes its place, and the card says so.
- A text over 500 bytes gets no code: it would be too dense for a phone to read from the screen.

### Generate

New values are ready when it opens. A click on a row copies it; Refresh changes them all.

- The top row: back, Generate and Refresh.
- One row each for UUID v4, UUID v7, a password and a secret key.
- The password has letters, digits and `!#%&*+-=?@`, without the look-alikes `0`, `O`, `1`, `l` and `I`.
- The secret key has 256 bits. When it does not fit in its row it ends in "…", and all of it is copied.
- At the bottom, the password length (16, 20 or 32) and the key format (Hex or Base64).

### Other screens

| Screen | What shows |
|---|---|
| Timestamp | It works out by itself whether the number is in seconds or milliseconds. The date in words and how far away it is (such as "in 15 h 51 min"), then rows for local time, UTC, seconds and milliseconds |
| Base64 and URL | Encoded text is decoded, and plain text is encoded. "Decoded", then rows for the text, Base64 and URL-encoded. Button: Copy |
| Regex | Matches are marked as the pattern is typed. The number of matches, and sample text with the matches in green. The sample can be changed; it starts with a ready one and is not written to disk. Button: Copy matches, dim when there is no match |
| Broken pattern | Why the pattern is broken, in red, and the sample without marks |
| Broken JSON | It says the line and the reason (such as "Comma missing at the end of line 3" in red), and marks the line. Button: Fix. It mends missing and extra commas, single quotes, names without quotes, brackets left open and comments, without asking, as only the text on the island changes |
| JSON that cannot be fixed | The line and the reason, such as a missing value, without Fix |
| Opened from a card | Its name, what it does, and Paste from clipboard. What comes is read as that type. Timestamp starts with the time now, and Regex with its sample |
| Choosing the type | The eight types in two columns under the label, the chosen one marked |
| Type not recognised | The user chooses what to do. "What should I do?", the type and length (such as "plain text, 13 characters"), and URL encode, Make QR and Convert to Base64. "If the type is wrong, click the label on the right to change it." |
| Settings | Text and keys are not written to disk. See [Settings](#settings) |

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Tool Input` | Empty; filled. It recognises the type by itself and writes it in the label |
| `Tool Card` | Normal; hover |
| `Result Row` | Normal; hover; copied. A click copies the value |
| `QR Code Local` | A sample for `http://192.168.1.20:5173` |

With them are the tab's icons: JSON, time, convert, regex, identity, refresh, save and compress.

## Data

| Data | Notes |
|---|---|
| The pasted text and its recognised type | Not written to disk |
| The result of each tool | Worked out on the computer |
| Generated values: UUID v4, UUID v7, password, secret key | New ones each time the view opens or Refresh is pressed |
| The chosen password length and key format | |

Nothing leaves the computer, and the text and keys are not written to disk.

## Actions

- Paste text; change its type from the label; clear it.
- Copy a result row, the whole content, or the matches.
- Format JSON, make it one line, fix a simple error.
- Generate new values; choose the password length and key format.
- Save a QR code or copy its image.

## Events

None. The tab does not show anything on the closed island.

## Settings

Inside the tab, the Settings screen has four switches. Text and keys are not written to disk.

| Setting | Drawn as |
|---|---|
| Forget the text 1 minute after closing | On |
| Do not write passwords and keys to the clipboard history | On |
| Take the clipboard's text when it opens | Off |
| Sort JSON fields by name | Off |

- The minute is there because the island also closes when the pointer slips off it.
- The clipboard history is the one of Windows (`Win+V`). The [Clipboard tab](clipboard.md) keeps nothing that the island itself copies.

## How it works

- **Where the text is.** Only in the memory of the tab. It is forgotten 1 minute after the tab went out of sight, by closing the island or by choosing another
  tab. What was generated, and the sample of a pattern, go with it.
- **What the type counts for.** A type from a card also counts for the next text, until ×. One from the list counts only for the text it was chosen for.
- **Numbers in JSON** are kept as they were written, so a long id loses no digits. The bytes at the bottom are those of the pasted text.
- **Mending** changes only what has one meaning. A missing value, an unknown word such as `True` or an unclosed text is told, and there is no Fix.
- **Long texts.** Of JSON only the lines that are seen are drawn. A text over 1,000,000 characters is refused, and the input says so.
- **Timestamps** are recognised between 2001 and 2100. When the type is chosen by hand, every number is read: below 10^11 it is in seconds, then in milliseconds,
  microseconds and nanoseconds.
- **Patterns** are typed as they are, or as `/pattern/flags`. All matches are looked for. The search is stopped after half a second, because some patterns never end.
- **Passwords and keys** are copied with the marks `ExcludeClipboardContentFromMonitorProcessing`, `CanIncludeInClipboardHistory` and
  `CanUploadToCloudClipboard`, which Windows and other clipboard histories follow.
- **Taking the clipboard's text when the tab opens** leaves out what is marked as secret and what the island itself copied, and takes the same text once.
- **The address of the computer** is the one Windows would send from. No packet is sent to find it.
- **The QR code** has error correction M, and its picture a rim of 4 squares. The file is `QR.png`, then `QR (2).png`; no file is replaced.

## Motion

Chosen by the user on 2026-12-30 and 2027-01-01: fifteen scenes with their timings, in the "Geçişler" section of the page (`569:1424`). The first six were drawn after they were
built, the others before.

- **A pressed card** grows into the card of its tool in 420 ms, and its content comes after it. Clear and Back shrink it into its card again in 300 ms.
- **A pasted text** rolls the word at the end of the field from `Ctrl V` to the type, whose width follows, and the parts of the result come from the top, one every
  35 ms, twelve at most. While the text is typed, the parts come only when the tool changes.
- **Copying** draws the tick and rolls the word in.
- **Mending JSON** shows the line that was wrong in red, turns it green and lets it fade, in 1.3 s together.
- **Refresh** in Generate scrambles the signs, which settle from the left in 520 ms, and turns the icon once. A copy during that time takes the finished value.
- **The QR code** comes from the middle outwards in twelve rings.
- **The settings** slide in and out as in the other tabs.
- **The list of types** grows out of the label, from its top right corner, in 280 ms, and goes back there in 120 ms.
- **Make one line** folds the lines that are seen into the place of the one line, in 260 ms; Split into lines takes them out of it again. The icon and the word of the button change with it.
- **While a pattern is typed**, what comes into a match takes its colour softly and what falls out of it loses it, in 220 ms. Of the number of matches only the digits that change roll.
  While the sample is typed in, its matches keep their colour. When more than 300 places change at once, they change without moving.
- **The time now** rolls only the digits that change, every second.
- **The password length and the key format** have one ground each, which glides to what is chosen. Only the value it is about is made anew.
- **Saving a QR code** grows a tick in the button, which glides to the width of its new words. After 900 ms the tick becomes a folder.
- **A remark in the field**, such as that the clipboard has no text, comes from below while the hint goes up, and goes the same way after 2.5 s.
- **The button in the corner** changes between × and the settings icon: one shrinks and fades, the other grows.
- **JSON that breaks or becomes right** while it is typed fades its title and its buttons.
- **Under the pointer** the buttons, cards, rows and types light up softly in 120 ms, and the copy mark of a row fades in.

A screen that leaves is a copy that nothing can press, and is gone when its movement ends. What changes while the tab is hidden does not move once it shows.
With reduced motion nothing moves. The curves are in `motion.css` (`--motion-tools-*`), the times that the code needs in `island.ts` (`TOOLS`);
`--motion-tools-mended` and `TOOLS.mendedMs` must stay equal.

## Testing

- [`tools.test.ts`](../../src/tabs/tools/tools.test.ts): what each text is recognised as, JSON and its flaws, tokens, times, codes, ids, passwords and patterns,
  and for the motion the mended lines, the scrambled signs, the rings of a code, and which parts of the sample come into a match or fall out of it.
- `tools.rs`: the squares and the picture of a code, its longest text, and the name of a saved file.
- In a plain browser (`npm run dev`) the tab works without its QR codes, which are a placeholder there. The choices:
  `dispatchEvent(new CustomEvent("tools", { detail: { sort: true } }))`.

### Tried

On 2026-12-30, in a copy of the app with data of its own, with a real mouse and keyboard moved by a script:

- A press on `Ctrl V` while another window has the keyboard: the text comes, and the keyboard stays with that window. `Ctrl+V` right after the shortcut of the island.
- The QR code on the screen, the copied picture and the saved file, each read by a small reader written for the trial, which shares no code with the app.
- Save, a second file with the first still there (`QR (2).png`), and Show in folder with the file chosen.
- A `localhost` address: the code has the address of the Wi-Fi, not that of WSL, and a server of the computer answers there.
- A copied password and key have the marks that keep them out of the clipboard history and the cloud; an id has none, and with the setting off the password has none.

What was added to the motion on 2027-01-01 was looked at in a browser only, slowed ten times and compared with Figma; also pressing fast, changing the tab, scrolled JSON and reduced
motion. Not tried in the installed app yet.

While the program that wrote on the clipboard last hangs, copying waits for it: Windows asks that program first.

### To try

- Reading a QR code with a phone, and opening a `localhost` address on it.
- The motion that was added on 2027-01-01, in the installed app.
- The list of `Win+V` itself: the clipboard history was off on that computer.
- A computer with a VPN that is connected.

## Known gaps

- With a VPN on, the address of the computer may be the VPN's, which a phone cannot reach.
- A pattern shows at most 5,000 matches.

### Not in Figma

- A text that is not what was chosen, such as Text read as a JWT: "Cannot be read as JWT" in red.
- Timestamp and Regex opened from their cards: their own screens with the time now or the sample, and Paste from clipboard at the top right.
- JSON on one line, where the first button becomes Split into lines; the other reasons for broken JSON and broken patterns.
- "The text is too long for the island", "Not copied", "It could not be saved", and a computer without a network.

## Open questions

None.
