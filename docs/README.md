# Documentation

This folder explains how Dinamic Island works and how it is planned. It is written for two readers:
developers working on the code, and AI agents working on it with them. Both follow the same rules.

This file explains how the documentation is organised and how to write it. For commands, see the
[project README](../README.md). For the rules agents follow everywhere, see [CLAUDE.md](../CLAUDE.md).

## Where things go

| Place | Holds |
|---|---|
| [`../README.md`](../README.md) | What the project is, how to install and run it, the commands |
| [`../CLAUDE.md`](../CLAUDE.md) | A short introduction and the general rules for agents |
| `docs/` | Everything else |

Inside `docs/`:

| Folder | Holds | Written for |
|---|---|---|
| [`planning/`](planning/) | Open work, what was done, and the decisions taken | Developers and agents |
| [`systems/`](systems/) | The foundation every tab relies on: window, input, island, events, settings, language, tab framework, shared UI, theme | Developers and agents |
| [`tabs/`](tabs/) | One document per tab | Developers and agents |
| [`design/`](design/) | How the Figma file is organised, and the design language | Developers, agents and designers |
| [`user/`](user/) | Installing and using the app | People using the app |

## Index

| Document | Covers |
|---|---|
| [`planning/tasks.md`](planning/tasks.md) | Open work and known gaps |
| [`planning/progress.md`](planning/progress.md) | What was done, newest first |
| [`planning/decisions.md`](planning/decisions.md) | Decisions and why they were taken |
| [`planning/performance.md`](planning/performance.md) | How fast the island answers, measured, newest first |
| [`systems/architecture.md`](systems/architecture.md) | The overall picture: the Rust side, the web side, and how they talk |
| [`systems/window.md`](systems/window.md) | The window: position, size, when it hides |
| [`systems/input.md`](systems/input.md) | Clicks, focus, keyboard and shortcuts |
| [`systems/island.md`](systems/island.md) | The states of the island and when it opens and closes |
| [`systems/events.md`](systems/events.md) | Events: where they come from, which one shows, missed events |
| [`systems/settings.md`](systems/settings.md) | The settings file and how it is read, written and backed up |
| [`systems/language.md`](systems/language.md) | The interface texts, one file per language, and how to add to them |
| [`systems/tab-framework.md`](systems/tab-framework.md) | How tabs are registered, drawn, kept and isolated |
| [`systems/ui.md`](systems/ui.md) | Shared components in code |
| [`systems/theme.md`](systems/theme.md) | The theme, fonts and icons in `src/assets/`, and how to add to them |
| [`systems/tray.md`](systems/tray.md) | The icon beside the clock and its menu |
| [`systems/installer.md`](systems/installer.md) | Installing, updating and removing the app: the setup that looks like the island |
| [`design/figma.md`](design/figma.md) | The Figma file: its pages and how to change it |
| [`design/design-language.md`](design/design-language.md) | Colours, type, icons, buttons, motion |
| [`tabs/home.md`](tabs/home.md) | The home tab |
| [`tabs/music.md`](tabs/music.md) | The music tab: player, lyrics, queue, playlists |
| [`tabs/calendar.md`](tabs/calendar.md) | The calendar tab: month, day, adding events, Google accounts |
| [`tabs/timer.md`](tabs/timer.md) | The timer tab: timer, focus rounds, stopwatch |
| [`tabs/notes.md`](tabs/notes.md) | The notes tab: timed notes, tags, files, where notes live |
| [`tabs/clipboard.md`](tabs/clipboard.md) | The clipboard tab: copy history, pinned copies, paste shortcut |
| [`tabs/search.md`](tabs/search.md) | The search tab: apps, files, answers and commands |
| [`tabs/shelf.md`](tabs/shelf.md) | The shelf tab: drop things on the island, drag them out later |
| [`tabs/weather.md`](tabs/weather.md) | The weather tab: one or two places, hours and 7 days, alerts |
| [`tabs/github.md`](tabs/github.md) | The GitHub tab: what is waiting, Actions, issues, PRs, repos on GitHub and on the computer |
| [`tabs/eas.md`](tabs/eas.md) | The EAS tab: builds, submissions, updates, workflows and build credit |
| [`tabs/ssh.md`](tabs/ssh.md) | The SSH tab: servers through ssh-control, sessions in Windows Terminal, scripts |
| [`tabs/tailscale.md`](tabs/tailscale.md) | The Tailscale tab: devices, exit node, Taildrop, Serve and Funnel |
| [`tabs/claude-code.md`](tabs/claude-code.md) | The Claude Code tab: sessions, permission requests, background work, history, usage |
| [`tabs/docker.md`](tabs/docker.md) | The Docker tab: containers, compose projects, images, volumes, cleaning up |
| [`tabs/devices.md`](tabs/devices.md) | The Devices tab: Android phones and emulators, installing APKs, the app and its errors |
| [`tabs/tools.md`](tabs/tools.md) | The Tools tab: JSON, JWT, timestamps, Base64 and URL, regex, generators, QR |
| [`tabs/slack.md`](tabs/slack.md) | The Slack tab: unread messages, mentions, channels, replies and status |
| [`tabs/google-drive.md`](tabs/google-drive.md) | The Google Drive tab: recent, shared and folders, uploads, sharing and access requests |
| [`tabs/downloads.md`](tabs/downloads.md) | The Downloads tab: running and finished downloads, moving, deleting, dragging out |
| [`tabs/system.md`](tabs/system.md) | The System tab: load, running apps and disk space |
| [`tabs/network.md`](tabs/network.md) | The Network tab: connection, DNS, DPI, open ports and the devices on the network |
| [`tabs/sound.md`](tabs/sound.md) | The Sound tab: output device, microphone, per-app volume, meetings |
| [`tabs/capture.md`](tabs/capture.md) | The Capture tab: screenshots, screen recording, text and colour from the screen |
| [`tabs/screen-time.md`](tabs/screen-time.md) | The Screen time tab: time per app, site and project, the week, daily limits |
| [`tabs/settings.md`](tabs/settings.md) | The Settings tab: tabs and folders, events, shortcuts, accounts, general |
| [`user/install.md`](user/install.md) | Installing the app |
| [`user/usage.md`](user/usage.md) | Using the island |
| [`user/settings.md`](user/settings.md) | Changing settings |
| [`user/spotify.md`](user/spotify.md) | Connecting Spotify, step by step |
| [`user/youtube-music.md`](user/youtube-music.md) | Signing in to YouTube Music, and what to expect of it |
| [`user/google.md`](user/google.md) | Connecting Google, step by step |

An empty file is not written yet. Do not guess its content: read the code, and ask.

## Adding a document

- Add a document only for something that exists or is planned, not for a possible future.
- Put it in the folder whose description fits; if none fits, ask before adding a folder.
- Name it in English, lower case, words joined with `-`: `tab-framework.md`.
- A tab's document is named after the tab's folder in `src/tabs/`: `src/tabs/home/` → `tabs/home.md`.
- Add it to the index above in the same change.

## Keeping documents true

- A document describes the code as it is now. Plans belong in `planning/`, and in a tab's document
  before the tab is built.
- When the code changes, update its document in the same change. A change is not finished while its
  document is wrong.
- When a document and the code disagree about behaviour, the code is right: fix the document, or ask
  if the code looks wrong. When they disagree about appearance, Figma is right.
- Write each fact in one place. Elsewhere, link to it.
- Do not copy values that live in code, such as colours, sizes or durations. Name the file and the
  constant that holds them. A copied value goes stale; a pointer does not.
- Link files, and name functions and constants. Do not link line numbers; they move.

## Writing

- **Language:** English only, with no Turkish words. Interface text is given by its meaning in English:
  the retry screen says that the tab could not be opened. Figma pages and frames are named in English,
  with the page's node id: the Closed island page (`0:1`); [design/figma.md](design/figma.md) lists them.
- **Sentences:** Short, active, present tense. One idea per sentence.
- **Start:** Begin with a heading and one or two sentences that say what the document covers.
- **Structure:** Headings, short paragraphs, lists and tables. Tables for anything that compares or
  maps one thing to another.
- **Code:** File names, functions, constants, commands and settings in backticks. Link a file the
  first time it appears: [`window.rs`](../src-tauri/src/window.rs).
- **Why:** When a rule exists because of a past bug or a non-obvious constraint, say why. Without the
  reason the next reader removes it.
- **Diagrams:** Mermaid, which GitHub renders, when a flow is easier to see than to read.
- **Sample data:** As a person's name `deniz`, as accounts `deniz@ornek.com` and `deniz@sirket.com`.
- **No secrets:** No tokens, personal paths or real account names.

## Document shapes

Each kind of document has a fixed order of sections. Leave out a section that has nothing to say.

### System (`systems/`)

1. **Purpose:** What this part does, in a few sentences.
2. **Files:** The files involved and what each one does.
3. **How it works:** The flow, from input to result.
4. **Rules:** What must always hold, and why.
5. **Shared with the other side:** What exists both in Rust and on the web side and must change together.
6. **Testing:** What the tests cover, and what can only be tried in the real app.
7. **Known gaps:** What is missing or differs from the design, linked to `planning/tasks.md`.

### Tab (`tabs/`)

1. **Purpose:** What the tab is for.
2. **Status:** Planned, in progress or done.
3. **Figma:** A link to the tab's page.
4. **Screens:** The scenes and other screens, and how the user moves between them.
5. **Parts:** The tab's own components and their states.
6. **Data:** Where the data comes from, how often it is read, and what happens when it is missing.
7. **Actions:** What the user can do from the tab, and what they approve.
8. **Events:** The capsules and notch traces the tab produces.
9. **Settings:** The tab's own settings.
10. **Background work:** Work that continues while the island is closed, and where it lives.
11. **Open questions:** Undecided points. Empty once the tab is done.

Before a tab is built, its document records only what the design has decided; everything else goes
under open questions, and is decided while the tab is built.

### Planning (`planning/`)

- **`tasks.md`:** Open work, grouped by area. Each item is one line with a checkbox. A finished item is
  removed from here and recorded in `progress.md`.
- **`progress.md`:** Newest first, one heading per date (`## 2026-12-23`), a short line for each thing done.
- **`decisions.md`:** One heading per decision, numbered and never reused (`## 001: Poll instead of webhooks`).
  Each has its date, the situation, the decision, and the reason; optionally what follows from it
  ("So") and where it is described ("See"). A decision is not edited later; a new
  one replaces it and says so.
- **`performance.md`:** Newest first, one heading per measurement (`## 2026-12-23: baseline`): what it was
  taken on, what the user feels, where the time goes, and the findings. Numbers come from
  `scripts/measure.py`; an older measurement is not edited.

### User (`user/`)

For people who use the app, not for people who change it. No code, file paths inside the repository,
or internals. Describe what the user sees and does.

## For agents

- Read this file and the document for the part you are working on before you change it.
- If the part has no document, or it is empty, say so; do not write one unasked.
- Update documents in the same change as the code, and say which ones you updated.
- Do not add, rename or remove documents or folders without the user.
- When you find a document that is wrong, fix it if the fix is clear; otherwise tell the user.
