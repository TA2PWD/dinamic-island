# SSH

SSH lists the user's servers, shows whether each one answers, connects to one in Windows Terminal, and
runs scripts on them. It works on top of `ssh-control`, a command-line tool that keeps the server list.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- See at a glance which servers answer, and how fast.
- Connect to a server in Windows Terminal with one click.
- Run a server's scripts, such as a deploy or a backup, and follow their steps and output.
- Hear about it when a pinned server goes down and comes back.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** SSH, `69:975`.
- **Tab icon:** a terminal prompt in a square; it fills when selected. See the Tab icons page
  (`135:1670`), number 10.
- **Lead text:** the tab works with `ssh-control`. The list comes from `ssh-control list --json`, and a
  connection opens in Windows Terminal with `ssh-control connect`.
- **Colours:** the dot is green when the server answers, blue when the user is connected and red when it
  does not answer. A running script is orange (`color/status/progress`).

## Screens

Every view has the same top row. On the left are three chips: Servers, Sessions (with a count) and
Scripts. On the right is Open ssh-control; in Servers there is also Add server.

In every list, hovering a row shows that row's buttons in place of its time.

### Servers

Pinned servers are at the top.

- One card per server, two to a row: the dot, the name, a pin when pinned, the user and address with the
  label or the jump host (such as "deploy@203.0.113.10, prod" or "via bastion"), and a small latency
  line.
- Under the name, the state: the latency (such as "24 ms"), "connected, 42 min" in blue, or "no answer,
  3 min" in red.
- The dot comes from a probe to port 22, and works without opening the vault.
- A click connects in a new Windows Terminal tab. Hovering a card shows Scripts and Connect.

### Sessions

The Windows Terminal tabs the island opened. A tab leaves the list when it closes.

- One row per session: the server, a pin when pinned, and "Windows Terminal, opened 42 min ago".
- Hovering a row shows Close and Go to window. Go to window brings the tab to the front.

### Scripts

The scripts of every server. Selecting one runs it, and its output shows on the island.

- One row per script and server (such as "deploy, prod-web"), with its steps.
- A running script shows its step (such as "Step 3/5: npm run build") and an orange counter.
- A broken script shows the step and the exit code (such as "Step 3: npm run build, exit 1"). Hovering
  shows Output and Rerun.
- A finished script shows how many steps ran and how long it took; a script never run says so.

### Other screens

| Screen | What shows |
|---|---|
| Server info | The memory, the disk and the scripts as read at the last connection. The top row has the name, `user@address:22`, Files and Connect. On the left: the state (such as "up, 24 ms"), the label, the jump host, the last connection and the scripts. On the right, "At the last connection": the processor, memory and disk with bars, and when they were read |
| Script running | The steps and the live output. On the left, the steps with their times (such as `git pull`, `npm ci`, `npm run build`, `pm2 restart`, `curl /health`); finished steps are ticked, the current one turns, and the rest are waiting. On the right, the output; "The output streams live; the last 200 lines are kept". Button: Stop |
| Encrypted vault | When the vault is encrypted, the list comes from the last read ("last read 2 days ago") and "Vault encrypted" shows in yellow. A field for the vault password and Refresh list. "The password is only used to read the list; the island does not keep it. When connecting, the password is asked for in the terminal." |
| From Search | When a server's name is typed in the [Search tab](search.md). Each server row shows Scripts and Connect. "Enter connects. Ctrl+Enter opens the scripts. For servers only: start with `ssh `." |
| Settings | The path of `ssh-control`, how connections open, and the probe. See [Settings](#settings) |
| Clicking a server that is down | Asks first. "test-web has not answered for 3 minutes", the last good probe and its latency, and the error in red ("Could not connect to port 22: timeout"). Buttons: Cancel and Connect anyway |

## Parts

The tab has no components of its own. Its Parts section holds only icons: server, terminal, lock,
window, play and mute. The passed, broken, running and code icons come from the GitHub tab.

## Data

| Data | Notes |
|---|---|
| Servers: name, user, address, port, label, jump host, pinned, scripts | From `ssh-control list --json` |
| Probe results: up or down, latency over time, the last good probe | A probe to port 22; no vault needed |
| Sessions: the Windows Terminal tabs the island opened, and when | A tab leaves the list when it closes |
| Scripts: name, server, steps, state, current step, exit code, time, the last run | |
| Script output | Streams live; the last 200 lines are kept |
| Server info at the last connection: processor, memory, disk, when it was read | |
| Whether the vault is encrypted, and when the list was last read | |
| The path and version of `ssh-control` | Found in `PATH` |

## Actions

- Connect to a server in Windows Terminal, in a new tab or a new window; connect anyway to a server that
  is down, after asking.
- Go to a session's window, or close it.
- Run, stop and rerun a script; open its output.
- Open a server's info and its files.
- Refresh the list from an encrypted vault with its password.
- Add a server; open `ssh-control`.

## Events

Four events, drawn on the Closed island page (`0:1`). None is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Script running | A script started from the island is running | 6 s | The notch counts its steps. A capsule shows when it is done |
| Script broken | A script breaks | 10 s | Shows the step that failed and the exit code |
| Server down | A pinned server stops answering | 10 s | Pinned servers only. Mute silences it for the day |
| Server back | A server that was down answers again | 4 s | Says how long it was down |

## Settings

Inside the tab, the Settings screen (SSH settings) has:

| Setting | Drawn as |
|---|---|
| `ssh-control` | "Found in PATH, v0.7.0" in green |
| Opening | New tab (chosen) or New window |
| Probe | Pinned (chosen), All or Off |
| Tell the island when a server goes down | On |

## Open questions

- What `ssh-control` is, where users get it, and which commands and versions the tab needs. Only
  `list --json` and `connect` are named.
- What the tab shows when `ssh-control` is not found.
- How often the probe runs, and what latency counts as slow.
- How the session list knows that a Windows Terminal tab closed, and how Go to window finds the tab.
- How the server info is read at a connection, and what Files opens.
- Where scripts are defined, and how the full command of each step is shown before it runs, as the
  project rules ask.
- What Add server does: open `ssh-control`, or a form on the island.
- How the vault password is passed to `ssh-control` without being kept or logged.
- Whether a script keeps running when the island or the app closes.
- Whether the island shows SSH events during quiet hours.
- The tab's folder name in `src/tabs/`.
