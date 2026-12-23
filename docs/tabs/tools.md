# Tools

Tools is a set of small developer tools. The user pastes text, the tab recognises its type and picks the
right tool, and the result is copied with one click. Nothing leaves the computer.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Read a one-line JSON response, and find the error in broken JSON.
- See what is inside a JWT and when it expires.
- Turn a timestamp into a date, and back.
- Encode and decode Base64 and URL text.
- Try a regular expression against sample text.
- Make a UUID, a password or a secret key.
- Turn a link into a QR code to open it on the phone.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Tools, `125:1582`.
- **Tab icon:** brackets inside a square; the square fills when selected. See the Tab icons page
  (`135:1670`), number 21.
- **Lead text:** paste the text, let it recognise the type, copy the result. Nothing leaves the
  computer.
- **Colours:** the type label in the input is blue. An expired token and a JSON error are red; regex
  matches are green.

## Screens

Every tool view has the same top row: the input with the text and its type label on the right, and a
clear button. A row in a result card copies its value when clicked; hovering it shows a copy mark.

### Opening view

Pasting picks the tool by itself. The cards are for starting when there is no text at hand.

- The input says "Paste something, let it recognise the type", with a `Ctrl V` hint. Next to it is
  Settings.
- Seven cards, each with an icon, a name and a line: JSON (format, find the error), JWT (see inside and
  expiry), Timestamp (turn into a date), Base64 and URL (encode, decode), Regex (try a pattern), Generate
  (UUID, password, key), QR (open with the phone).

### JWT

The token's content and expiry are shown. A click on a row copies its value. The signature is not
checked, because that needs the secret key.

- At the top, the expiry in words (such as "Expired 12 min ago" in red) and "signature not checked".
  Button: Copy content.
- One row per claim: the user, the role, issued at and expires at, with how long ago.

### JSON

A one-line response becomes readable. Long content scrolls inside the card.

- The formatted JSON with line numbers.
- At the bottom, the number of fields and the size (such as "4 fields, 63 bytes").
- Buttons: Make one line and Copy.

### QR

Shown when a link is pasted. For a local address, it says that the phone must be on the same network.

- On the left, the QR code. On the right, "Scan with the phone's camera", the address (such as
  `http://192.168.1.20:5173`) and "Local address; the phone must be on the same network."
- Buttons: Save and Copy image.

### Generate

New values are ready when it opens. A click on a row copies it; Refresh changes them all.

- The top row: back, Generate and Refresh.
- One row each for UUID v4, UUID v7, a password and a secret key.
- At the bottom, the password length (16, 20 or 32) and the key format (Hex or Base64).

### Other screens

| Screen | What shows |
|---|---|
| Timestamp | It works out by itself whether the number is in seconds or milliseconds. The date in words and how far away it is (such as "in 15 h 51 min"), then rows for local time, UTC, seconds and milliseconds |
| Base64 and URL | Encoded text is decoded, and plain text is encoded. "Decoded", then rows for the text, Base64 and URL-encoded. Button: Copy |
| Regex | Matches are marked as the pattern is typed. The number of matches, and sample text with the matches in green. Button: Copy matches |
| Broken JSON | It says the line and the reason (such as "Comma missing at the end of line 3" in red), and marks the line. Button: Fix |
| Type not recognised | The user chooses what to do. "What should I do?", the type and length (such as "plain text, 13 characters"), and URL encode, Make QR and Convert to Base64. "If the type is wrong, click the label on the right to change it." |
| Settings | Text and keys are not written to disk. See [Settings](#settings) |

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Tool Input` | Empty; filled. It recognises the type by itself and writes it in the label |
| `Tool Card` | Normal; hover |
| `Result Row` | Normal; hover. A click copies the value |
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
| Forget the text when the tab closes | On |
| Do not write passwords and keys to the clipboard history | On |
| Take the clipboard's text when it opens | Off |
| Sort JSON fields by name | Off |

## Open questions

- Which types are recognised, in which order, and how a text that fits several is decided.
- Where the Regex sample text comes from, and whether the user can type their own.
- What Fix can fix in broken JSON, and whether it asks before changing the text.
- How a password and key are kept out of the clipboard history, and how this works with the
  [Clipboard tab](clipboard.md).
- Where Save puts the QR code.
- Whether the JWT claims shown are fixed, or every claim in the token is listed.
- Which characters a generated password uses.
- The tab's folder name in `src/tabs/`.
