# Claude Code

Claude Code shows the user's Claude Code sessions in the terminal and in VS Code, side by side. A
session that asks for permission can be answered from the island, one time only. The tab also shows
background work, recent sessions and how much of the usage limit is used.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- See which sessions are running, which are waiting for permission, and which are done.
- Allow or deny a permission request from the island, with the full command in view.
- Follow subagents and background commands.
- Resume a recent session where it was.
- Keep an eye on the usage limit and on each session's context.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Claude Code, `82:1139`.
- **Tab icon:** thin rays; the Claude logo when selected. See the Tab icons page (`135:1670`),
  number 12.
- **Lead text:** the tab reads from Claude Code's hooks, so no API key is needed. Terminal and VS Code
  sessions show together.
- **Colours:** a running session is purple; a session waiting for permission is yellow, with a yellow
  border; a finished session is green; a broken background command is red. A bar turns yellow as it
  fills.

## Screens

Every view has the same top row: four chips, Sessions, Background, History and Usage. In Sessions there
is also New session on the right.

In every list, hovering a row shows that row's buttons in place of its time.

### Sessions

Sessions waiting for permission come first, then running, finished and idle ones.

- One row per session: the project, a label for where it is open (Terminal or VS Code), and what it is
  doing (such as "Edit, src/cli/mod.rs" or "Done, 3 files changed").
- A session waiting for permission is drawn large, with a yellow border: "Wants to run a command", the
  full command and its folder, and Deny and Allow.
- A click brings that terminal tab or VS Code window to the front.

### Waiting for permission

The tool and the full command are shown. Allow and Deny apply to this one time only.

- The project and the time ("dinamic-island asks for permission, Terminal, 14.32").
- The tool (such as Bash), the full command, and the folder.
- "Always allow is only in the terminal." Buttons: Deny and Allow.

### Background

Subagents and background commands. When one finishes or stops, it shows on the island.

- One row per item: its name, a Subagent or Command label, the project and its state (such as "12 files
  read", "port 5173", "report ready" or "exit 101").
- Hovering a running command shows Output.

### History

Recent sessions. Resume opens the session where it was, with `claude --resume`.

- One row per session: the project, Terminal or VS Code, the session's title, and when.
- Hovering a row shows Copy and Resume.

### Usage

The usage limit and how full each session's context is. The limit is shown only as far as Claude Code
reports it.

- On the left, the usage limit: the percentage of the 5-hour window, a bar, when it resets, and the
  weekly percentage with its own bar.
- On the right, the context of each session, with a percentage and a bar.

### Other screens

| Screen | What shows |
|---|---|
| Session detail | The model, the folder, the context and the last tools used. The top row has the project, where it is open, and Go to VS Code (or the terminal). On the left: the state (such as "running, 4 min"), the model, the folder, the context and the subagents running. On the right, the last tools with their targets (such as Edit, Read, Bash, Grep) |
| New session | The project is chosen from the local repos in the [GitHub tab](github.md). Choices: the project and where (Windows Terminal or VS Code). An optional first message: "If left empty, only `claude` opens." Button: Start |
| When the work is done | A click on the capsule shows the last message and the changed files. The top row has the project, "done, 2 min ago" and Go to terminal |
| Setup | The island adds the hooks itself, after taking a backup. "The island will add these hooks to `~/.claude/settings.json`": `SessionStart`, `SessionEnd`, `Notification`, `PermissionRequest`, `Stop`, `SubagentStop`, `PreToolUse`, `PostToolUse`. "The file is backed up first. Existing hooks are not removed. It can be undone in one click from the settings." Button: Add |
| Usage limit reached | When it resets, and a switch to tell the user when it does: "Usage limit reached. It resets at 18.40. The island tells you when it does." |
| Settings | Permission and notification choices. See [Settings](#settings) |

## Parts

The tab has no components of its own. Its Parts section holds only icons: session, permission, history,
agent, context, editor and tool. The terminal and copy icons come from other tabs.

## Data

| Data | Notes |
|---|---|
| Sessions: project, folder, where it is open (Terminal or VS Code), state, model, context, subagents, the last tools, the last message, the changed files | From the hooks |
| Permission requests: session, tool, full command, folder, time | From the `PermissionRequest` hook |
| Background items: subagents and commands, their project, state, output | |
| Recent sessions: project, where, title, when | For History and Resume |
| Usage: the 5-hour window, its reset time, the weekly share | Only as far as Claude Code reports it |
| The local repos | From the GitHub tab, for New session |

Everything is read from Claude Code's hooks; no API key is needed.

## Actions

- Allow or deny a permission request, one time only. Always allow exists only in the terminal.
- Bring a session's terminal tab or VS Code window to the front.
- Open a background command's output.
- Resume a recent session with `claude --resume`; copy it.
- Start a new session in Windows Terminal or VS Code, with an optional first message.
- Add the hooks to `~/.claude/settings.json`, after a backup; undo it from the settings.

## Events

Two events, drawn on the Closed island page (`0:1`). Neither is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Claude running | Sessions are running | 10 s | The notch shows how many are running. A capsule shows when one finishes |
| Permission request | A session asks for permission | Until answered | Closes if it is answered in the terminal |

A permission request still shows during quiet hours; see the Settings page.

## Settings

Inside the tab, the Settings screen has four switches:

| Setting | Drawn as |
|---|---|
| Permissions can be given from the island | On |
| Tell me when the work is done | On |
| Only tell me when the terminal is in the background | On |
| Sound alert | Off |

## Open questions

- How the hooks reach the island: a small command each hook runs, a local socket, or a file.
- How the answer to a permission request goes back to Claude Code, and what happens if the island is
  closed or the app is not running.
- How the island knows where a session is open, and how it brings that terminal tab or VS Code window
  to the front.
- Where History reads recent sessions from.
- Where the usage limit and the context come from, and at what percentage a bar turns yellow.
- How Copy in History works: what it copies.
- How the hook setup is undone, and where its backup is kept.
- The tab's folder name in `src/tabs/`.
