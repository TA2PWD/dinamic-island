# Google Drive

Google Drive shows the user's recent files, files shared with them and their folders. A file dropped on
the island is uploaded to Drive. Sharing and access requests can be handled from the island.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Reach recent files without opening the browser.
- Upload a file by dropping it on the island.
- See what others shared, and answer access requests.
- Share a file, seeing who can do what before it is sent.
- Start a new document, sheet, presentation or form.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Google Drive, `132:11594`.
- **Tab icon:** the Drive line logo; it fills when selected. See the Tab icons page (`135:1670`),
  number 23.
- **Lead text:** recent files, shared files and folders. A file dropped on the island is uploaded.
- **Colours:** an upload in progress is blue; an access request is yellow; shared files are blue. In
  Storage, Drive is blue, Gmail purple and Photos orange.

## Screens

Every list view has the same top row. On the left are four chips: Recent, Shared (with a count), Starred
and Folders. On the right are Search, New and the account button with the user's initial.

In every list, hovering a row shows that row's buttons in place of its time.

### Recent

The files opened or changed most recently.

- One card per file, with a preview by type (a video with a play mark, a sheet, a document, a
  presentation), the name, who changed it and when, and the type.
- A file being uploaded shows "Uploading, 64%" in blue, a bar, and the size done (such as "84 / 132
  MB").
- Hovering a card shows Open, Copy link, Share and Download.

### Uploading

When a file is dragged onto the island, the folders used last appear. Dropping starts the upload; the
original file stays where it is.

- Three drop targets, each with its name and who it is shared with: My Drive (with the account),
  a folder shared with 2 people, and a folder only the user can see.

### Shared

Files others shared with the user. New files and pending access requests stay at the top.

- An access request shows a lock, the file and who wants to see it (such as "deniz@sirket.com wants to
  view"), with Deny and Allow.
- One row per shared file: the name, a New label when new, who shared it and what the user can do
  (view, comment or edit), and when.

### Folders

A click on a folder opens it. Dragging a card into a window downloads the file and drops it there.

- Folder cards with their name and number of items, then file cards with their type or size.

### Other screens

| Screen | What shows |
|---|---|
| Sharing | Who can do what is shown before sending. The top row has the file, Copy link and Share. A field for the person, the permission (Can view, Can comment or Can edit), and who has access: "Only the people you add. The link is not public." |
| New | A blank file opens in the browser. The top row says where it goes (such as My Drive). Cards: Document, Sheet, Presentation, Form, Folder (here), Upload file (choose from the computer) |
| Access request | Opened by Show on the capsule. "deniz@sirket.com wants to open this file", their message, the permission to give (Can view, Can comment or Can edit), and "2 people have access now. You can remove the permission later." Buttons: Deny and Allow |
| Storage | Opened by the account button. The space used and the share of the plan (such as "12.4 GB, 83% of 15 GB"), a bar split into Drive, Gmail and Photos, and the size of each. Button: Add account |
| Connecting | Sign-in happens in the browser; no password is typed. "Sign in with your Google account in the browser. When you allow it, the island connects by itself." The permissions asked for: files (full access), sharing (give permission), account (email, storage). "Google's permission also covers deleting, but the island has no delete button." Button: Open browser |
| Settings | Kept separately for each account. See [Settings](#settings) |

## Parts

The tab has no components of its own. Its Parts section holds only icons: sheet, presentation, form,
add person and new folder.

## Data

| Data | Notes |
|---|---|
| Google accounts | The same Google connection as the Calendar and Notes tabs; see the Settings page |
| Recent files: name, type, preview, who changed it and when | |
| Uploads: file, target folder, progress, size | The original file stays on the computer |
| Shared files: name, type, who shared it, the user's permission, new or not | |
| Access requests: file, who, their message | |
| Folders and their items: name, type, size, number of items | |
| Starred files | Its view is not drawn |
| The folders used last | For the drop targets |
| Storage: used, plan, split into Drive, Gmail and Photos | |

The [Notes tab](notes.md) also keeps its files in a "Dinamic Island" folder in Drive.

## Actions

- Open a file; copy its link; download it, or drag it into a window.
- Upload a file by dropping it on the island, or by choosing it from the computer.
- Share a file with a person and a permission.
- Allow or deny an access request, choosing the permission.
- Create a document, sheet, presentation, form or folder.
- Add an account; connect in the browser.

There is no delete button on the island.

## Events

Two events, drawn on the Closed island page (`0:1`). Neither is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Uploaded to Drive | An upload finishes | 5 s | The link button copies the link to the clipboard |
| Drive access request | Someone asks for access to a file | 8 s | If the user says Later, it waits in Shared |

## Settings

Inside the tab, the Settings screen has four switches, kept separately for each account:

| Setting | Drawn as |
|---|---|
| Tell me when an upload finishes | On |
| Tell me when an access request arrives | On |
| Tell me when something is shared with me | Off |
| Copy the link to the clipboard after uploading | Off |

## Open questions

- Which Google permissions are asked for. The design asks for full access to files, though the island
  never deletes; a narrower permission may be enough.
- How the permissions for files are asked for when an account is already connected for the calendar. The connection itself
  is shared: see [calendar.md](calendar.md#google).
- What Starred shows; its view is not drawn.
- How the island tells which account a dropped file goes to when there are several.
- How a file dragged out of a card is downloaded before it is dropped, and where it is kept meanwhile.
- How the drop targets relate to the [Shelf tab](shelf.md)'s drop targets when a file is dragged onto
  the island.
- How often Drive is read for new shares and access requests.
- The tab's folder name in `src/tabs/`.
