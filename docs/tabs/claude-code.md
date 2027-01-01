# Claude Code

Claude Code shows the user's Claude Code sessions in the terminal and in VS Code, side by side. A
session that asks for permission can be answered from the island, one time only. The tab also shows
background work, recent sessions and how much of the usage limit is used.

What is not tried yet is listed under [To try](#to-try).

## Purpose

- See which sessions are running, which are waiting for permission, and which are done.
- Allow or deny a permission request from the island, with the full command in view.
- Follow subagents and background commands.
- Resume a recent session where it was.
- Keep an eye on the usage limit and on each session's context.

## Status

Written: every screen, event and setting below.

- The user has allowed and denied from the island in the real app; a request answered in the terminal left the island within 1.5 s.
- Seen in the real app with a running session: the session with its state, model and tools, two background commands with their port, exit code
  and output, the capsule of the one that failed, the history, and Go to the terminal.
- Tried in the real app with a made-up session: pinning, its record lost and put back, deleting, undo, and the Recycle Bin.
- The [motion](#motion) was looked at frame by frame in a browser with made-up sessions; not tried in the installed app yet.
- Not yet used in the real app: the capsule when the work is done, the sound, Start, Resume, the command that Copy gives, and anything with VS Code.

## Files

| File | Role |
|---|---|
| [`src-tauri/src/hook.rs`](../../src-tauri/src/hook.rs) | The app as a hook (`--claude-hook`), as the status line (`--claude-status`) and as the one that finds a terminal's window (`--claude-window`), and what is said through the pipe |
| [`src-tauri/src/claude_setup.rs`](../../src-tauri/src/claude_setup.rs) | Adding the island to `settings.json` and taking it out |
| [`src-tauri/src/claude.rs`](../../src-tauri/src/claude.rs) | The requests, the limits, the choices, and what is told: `Keeper`, `Ask`, `Action`, `Event` |
| [`src-tauri/src/claude_sessions.rs`](../../src-tauri/src/claude_sessions.rs) | The open sessions and what runs behind them: `Sessions`, `Session`, `Item` |
| [`src-tauri/src/claude_history.rs`](../../src-tauri/src/claude_history.rs) | The recent sessions, out of the records; pinning and deleting them: `Archive` |
| [`src-tauri/src/claude_start.rs`](../../src-tauri/src/claude_start.rs) | Opening a new or an old session in the terminal or in VS Code |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `serve_pipe`, `Caller`, `console_window`, `windows_of`, `bring_forward`, `started`, `program_for`, `recycle` |
| [`src/claude/`](../../src/claude/) | `state.ts`: the shapes, and what fits into a capsule. `store.ts`: the state and the commands. `text.ts`: texts used in more than one place. `wanted.ts`: what a pressed capsule opens in the tab |
| [`src/tabs/claude-code/`](../../src/tabs/claude-code/) | The screens: `ClaudePanel` chooses, and `Head` is the top row of the views; `Sessions`, `SessionDetail` with its `Tools`, `RequestCard`, `Background` with the `Lines` of an output, `History`, `NewSession`, `Usage`, `Setup`; `Back` and `Empty` are parts of them. `moves.ts` moves one look of the tab into the next, `Joined` makes one card of two, and `useAnswers.ts` keeps a request for a moment after its answer |

## Figma

- **Page:** Claude Code, `82:1139`.
- **Motion:** the "Geçişler" section, `720:5511`.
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
- A click brings that terminal or VS Code window to the front. Hovering shows Details, which opens the session's detail.
- A click on the card of a permission opens the large request.
- A session has no row of its own beside the card of its request.
- Without a session: "No open session". When all hooks are turned off in Claude Code, a yellow line says so above the list.

### Waiting for permission

The large request, opened from its card or its capsule. The tool and the full command are shown. Allow and Deny apply to this one time only.

- The project and the time ("knoll asks for permission, Terminal, 14.32").
- The tool (such as Bash), the full command, and the folder. For a file: its path and what is written into it. A long text scrolls in its own
  box, so that the buttons are always in view.
- "Always allow is only in the terminal." Buttons: Deny and Allow.

### Background

Subagents and background commands. When one finishes or stops, it shows on the island.

- One row per item: its name, a Subagent or Command label, the project and its state (such as "12 files
  read", "port 5173", "report ready" or "exit 101").
- Hovering a command shows Output: the last 16 KB of what it wrote, without the colours. It follows the command while it runs.

### History

Recent sessions. Resume opens the session where it was, with `claude --resume`.

- One row per session: the project, Terminal or VS Code, the session's title, and when.
- Pinned sessions stand first, with a pin beside the name.
- Hovering a row shows Pin (or Unpin), Copy, Delete and Resume.
- Deleting asks nothing. "Session deleted" with Undo takes the place of the chips for 5 seconds; only then the session goes to the Recycle Bin.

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
| New session | The project is chosen from the folders of the recent and the open sessions, the last used first. Choices: the project and where (Windows Terminal or VS Code). An optional first message: "If left empty, only `claude` opens." Button: Start |
| When the work is done | A click on the capsule shows the last message and the changed files. The top row has the project, "done, 2 min ago" and Go to terminal |
| Setup | The island adds the hooks itself, after taking a backup. "The island will add these hooks to `~/.claude/settings.json`": `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `Notification`, `PermissionRequest`, `Stop`, `SubagentStart`, `SubagentStop`, `PreToolUse`, `PostToolUse`, and the `statusLine`. "The file is backed up first. Existing hooks are not removed. It can be undone in one click from the settings." Button: Add |
| Usage limit reached | When it resets, and a switch to tell the user when it does: "Usage limit reached. It resets at 18.40. The island tells you when it does." |
| Settings | Permission and notification choices. See [Settings](#settings) |

### Motion

Chosen by the user on 2027-01-01 and drawn first: eighteen scenes with their timings, in the "Geçişler" section. In the code they are `CLAUDE` in `island.ts` and
`--motion-claude-*` in `motion.css`; the slides are `SWAP`. What changes while the tab is hidden does not move when it is shown. With reduced motion nothing
moves, and nothing waits for a motion either.

- **The views:** the top row stays and the ground of the chosen one glides; only the view slides. The plus fades in with Sessions.
- **Rows:** under the pointer the time fades and the buttons grow one after the other. A new row comes from the top and pushes the others down, and one that gets
  another place glides there.
- **Asking for permission:** the row of the session glides to the top and grows into the yellow card, over the other rows. Its words, the command and the buttons
  come one after the other.
- **The answer:** Claude Code has it at once. The card stays 0.7 s longer and shows it: the icon turns green and a tick grows, or red with a cross, and the buttons and the command
  fade. Then it shrinks into the row again, whose icon says the same until 1.8 s after the press. The buttons cannot be pressed again meanwhile.
- **The large request:** the card grows into it. The icon, the project, the command and both buttons glide to their places there, and the rest comes in turn. A
  command that scrolls fades in instead. Once it is answered it shrinks into the row.
- **Work:** an arc turns slowly round the icon of a session that runs, and what it does changes softly. When it is done the icon turns green and a tick grows; after
  1.3 s the usual icon takes its place.
- **Details:** the row grows and splits into the two cards, and its name goes up into the title; back, the two shrink into the row. A new tool comes from under the heading and
  pushes the others down. When the work is done the two cards become the one with the last message.
- **Background:** as with the sessions: an arc, then a tick or a cross; one that was stopped shows neither. Output grows out of its row. Its first lines come one by one, and what
  the command writes then slides in from below. Who has scrolled up stays there.
- **Usage:** the bars fill from the left. Later they only get longer, the digits that change roll, and the colour turns softly to yellow. When the limit is reached the two
  cards become one, and two again when it is renewed.
- **A new session:** the plus grows into the card, and goes back into it. Start shows a tick for 0.4 s, and the card shrinks into the first place of the list.
- **History:** a deleted row fades and the others move up; the white ground of Undo empties over the 5 seconds. A pinned row glides up and its pin grows. Copy shows a tick for 0.9 s.
- **Setup:** the button becomes "Added" and its tick grows, the lines turn green one after the other, and after 1.5 s the card splits into the sessions. When it did
  not work, the line at the bottom says so in yellow.
- **The empty card** shrinks into the first row, and its icon into the one of the row. The yellow line about the hooks opens and pushes the list down.

## Parts

The tab has no components of its own. Its Parts section holds only icons: session, permission, history,
agent, context, editor and tool. The terminal and copy icons come from other tabs.

## Data

| Data | Notes |
|---|---|
| Sessions: project, folder, where it is open (Terminal or VS Code), state, model, context, subagents, the last tools, the last message, the changed files | From the hooks |
| Permission requests: session, tool, full command, folder, time | From the `PermissionRequest` hook |
| Background items: subagents and commands, their project, state, output | From the hooks, the end of a command from the record |
| Recent sessions: project, where, title, when | From the records |
| Pinned sessions, and a copy of their records | Kept in the app's folder |
| Usage: the 5-hour window, its reset time, the weekly share | Only as far as Claude Code reports it |
| The projects | The folders of the recent sessions, for New session |

Everything is read on this computer; no API key is needed. See [How it works](#how-it-works).

## Actions

- Allow or deny a permission request, one time only. Always allow exists only in the terminal.
- Bring a session's terminal or VS Code window to the front.
- Open a background command's output.
- Resume a recent session with `claude --resume`. Copy puts the command that goes to its folder and resumes it on the clipboard.
- Pin a recent session, unpin it, delete it and undo the delete.
- Start a new session in Windows Terminal or VS Code, with an optional first message.
- Add the hooks to `~/.claude/settings.json`, after a backup; undo it from the settings.

## Events

Drawn on the Closed island page (`0:1`), but for the question; see [events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Claude running | Sessions are running | While they run | Only in the notch: how many are running, in place of the clock. A run on GitHub goes before it |
| Work is done | A session has ended its turn, and no subagent of it still works | 10 s | A click shows the last message and the changed files; Go brings its window forward |
| Command stopped | A background command failed | 8 s | A click shows its output |
| Usage limit reached | The 5-hour or the weekly limit is full | 6 s | |
| Usage limit renewed | That limit's time has come round | 4 s | Only with its switch on |
| Permission request | A session asks for permission | Until answered | Closes if it is answered in the terminal |
| Question | A session asks a question with choices, or for its plan | 8 s | Answered only in the session |

A permission request still shows during quiet hours; see the Settings page.

While "Only tell me when the terminal is in the background" is on, none of them is told while the session's window is in front, but for the limit's. A
permission request comes as soon as the user leaves that window without an answer; see [events.md](../systems/events.md#the-window-in-front). Several sessions that
are done, or several commands that stopped, are one capsule.

## Settings

Inside the tab, the Settings screen has four switches:

| Setting | Drawn as |
|---|---|
| Permissions can be given from the island | On |
| Tell me when the work is done | On |
| Only tell me when the terminal is in the background | On |
| Sound alert | Off |

A fifth, Tell me when it is renewed, stands on the screen of the reached limit, and is on. They are kept in `claude.json` in the app's folder.
The sound plays when the work is done and when a session asks something; quiet hours do not silence it.

## How it works

Measured with Claude Code 2.1.358 on Windows 11, on 2026-12-24 and 2026-12-27.

### The hooks

- Each hook runs the island's own `.exe` with an argument. It hands what Claude Code gave it to the running island through a named
  pipe, and ends. When the island is not running, it ends at once and says nothing.
- An `http` hook was tried and left: while the island is closed, every tool call writes two connection errors into the session's
  record, and it needs an open port.

### Permission

- The hook of `PermissionRequest` waits for the island's answer. Meanwhile the terminal shows its own question, and the first answer
  counts. Both Allow and Deny from the island were tried.
- The island answers `{"behavior":"allow"}` or `{"behavior":"deny"}` and never sends `updatedPermissions`, so nothing is allowed for longer
  than this one time.
- When the terminal answers first, Claude Code does not close the waiting hook. The request leaves the island when the `status` in the
  session's file in `~/.claude/sessions/` is no longer `waiting` for three looks, 100 ms apart, or with a hook that tells the same: the tool has
  run, or the session was stopped.
- Nothing is allowed that is not in view. A capsule has Allow only when the whole request fits on its line, up to 44 letters; else it has Show, which
  opens the tab. Letters that are not seen or turn others around are written out (`\u{202e}`). Anything a command is given besides its description
  and time limit shows too, such as running outside the sandbox. A text over 50,000 letters can only be denied.
- For half a second after a request came to its place, a press on Allow or Deny does nothing: it may have been meant for the one before. A card that was answered and has gone counts as such a change too.
- When the island is not running, or its switch for permissions is off, the terminal asks as always.
- A question with choices and a plan to approve are not answered on the island. The capsule says that Claude waits for an answer, and its
  button goes to the session.

### The open sessions

Three things tell of the sessions, and none of them is enough alone (`Sessions`):

- **The hooks**, as things happen: the prompt, each tool and its target, a changed file, a subagent, the end of a turn with the last message.
- **The sessions' own files**, `~/.claude/sessions/<pid>.json`, read every 2 s, and every 10 s while no session is open. They tell which sessions
  are open, also those from before the island was started: the process, the folder, the state and where it was started from. A process id that
  now belongs to another program does not count. The files are not a documented interface, so the tab copes with a missing file or field.
  The `.key` files beside them are never read.
- **The records**, for how a background command ended. Only what was added since the command began is read, and only while one runs.

What is newer counts: an older state in a file does not take back what a hook told. A session that nobody sits at, such as a script with
`claude -p`, is not shown.

- **Done** is a session whose turn has ended while the island knew it. One that was idle before is only idle.
- **Changed files** are those that Edit, Write and NotebookEdit wrote in this turn, subagents included. What a command changed is not known.
- **Background commands** are known by `backgroundTaskId` in the answer of the tool. It is not documented; without it they are not listed. The port
  is the first address of this computer in what the command wrote.
- The last 4 tools of a session are kept, and the last 20 things behind them all. Nothing of this is kept on the disk.

### Bringing a window forward

- A terminal's window is asked for from inside its console. The island cannot join another console without leaving its own, so it starts itself
  with `--claude-window <pid>`, which answers and ends; that took 64 ms in the debug build.
- Windows Terminal has one window for all its tabs, and no way to choose a tab from outside: the window comes forward with the tab it had.
- A session in VS Code, or in its terminal, is found by the project's name in the window's title.
- Windows lets only the program that had the last input bring a window forward, and the press on the island goes to WebView2. So the island first
  sends a mouse input that does nothing (`bring_forward`). Without it the terminal stayed behind.

### Sessions and history

- History reads the 30 newest records in `~/.claude/projects/`, without those of open sessions. They can be over 100 MB, so only 64 KB at the beginning and at the
  end of each are read, for the title, the folder and where it was open.
- It is read when History or New session is shown, and after each pin and delete. Rust tells of those as `island://claude-history`.
- **Pinning.** Claude Code deletes records by itself, after 30 days unless `cleanupPeriodDays` says otherwise. So the island keeps a copy of the record
  of a pinned session in `claude-pins` in the app's folder, and the list of them in `claude-pins.json`. A copy is renewed when something was written into the record
  since: when the app starts, and every hour. When the record is gone, the copy takes its place again on Resume, Copy, Unpin and Delete, dated today: with its old date Claude Code would
  delete it at once. What the session's tools and subagents wrote beside the record is not copied.
- **Deleting** brings the record and the folder beside it to the Recycle Bin (`win32::recycle`), so the session leaves `claude --resume` too, and putting it back
  from there brings it back. What Windows would delete for good, such as a file larger than the Recycle Bin, stays where it is and comes back into the list. So does a session
  that was opened meanwhile. If the app ends within the 5 seconds, nothing is deleted.

### Starting a session

- In the terminal: Windows Terminal, or a PowerShell window when it is not there. The command is handed over encoded (`-EncodedCommand`), so nothing
  in a message or a folder's name can become a command of its own. Quotes, `$( )`, `%PATH%`, several lines and a leading dash were tried and arrived as they were.
- In VS Code: the folder is opened first, then the extension's own address, `vscode://anthropic.claude-code/open`, with the message or the session.
  The message is only filled in; the user sends it.
- Resume opens the session where it was, in the terminal or in VS Code. Copy puts two lines on the clipboard, for any shell.
- A message can have 8,000 letters.

### Usage

- The 5-hour and weekly percentages and when they reset come only through the `statusLine` setting. Claude Code gives them to
  claude.ai subscribers, after the first answer of a session. Without them, the card says so.
- A `statusLine` the user already has keeps working: `<island> --claude-status --pass-on | ( <the user's> )`. Claude Code runs it in Git Bash, or
  in PowerShell when there is none. In PowerShell the user's own is left as it is, and the limits stay unknown.
- A limit whose time has come round shows as 0 %. At most 8 sessions are kept for their context, and 4 show. Nothing of this is kept on the disk.
- A bar is yellow from 60 %.

### Setup and undo

- The tab shows the setup until the island is in the settings. `CLAUDE_CONFIG_DIR` is followed. When the app has moved or adds more than before, the
  tab asks to renew its entries.
- Before each change `settings.json` is copied to `settings.json.island-backup` beside it, which holds the file as it was before the last change. Only the island's own entries are added; undo removes only those,
  so what the user changed later stays, and puts an earlier `statusLine` back.
- A file that cannot be read as JSON is not touched.
- When all hooks are turned off there (`disableAllHooks`), the tab says so.

## To try

- The motion in the installed app, with real sessions.
- How long the island's `.exe` takes as a hook in the release build. In the debug build it is about 65 ms, twice on every tool call, with and without
  the island.
- Undo pressed in the real app; its rules have tests with files of their own. Add was, and left the rest of the file as it was.
- The status line in PowerShell, on a computer without Git Bash.
- Whether the hooks, a permission answered from the island, and the `statusLine` work in VS Code.
- The capsule when the work is done, Start, Resume and the command that Copy gives in the real app, and the sound.
- Deleting a session that is larger than the Recycle Bin: it should come back into the list.
- With the switch for the terminal in the background: a session in another tab of the window in front counts as in front, so its end is not told.
- What the hooks do after the app is moved or removed. Its entries stay when it is uninstalled: undo comes first.
