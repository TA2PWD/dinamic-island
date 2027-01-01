# GitHub

GitHub shows the user's work on GitHub: what is waiting for them, Actions runs, issues, pull requests and
repos. It also works with the repos on the computer: branches, commits, pushes and the commands in
`package.json`.

It was planned with the user on 2026-12-28. What is not settled yet is listed under
[Open questions](#open-questions).

## Purpose

- See what needs the user: review requests, assigned issues, mentions and broken runs.
- Follow Actions runs, and rerun a broken one.
- Close, comment on and open issues; merge a ready pull request.
- Work with the repos on the computer without opening a terminal: switch branch, commit, push, pull and
  run a command.

## Status

It is built in two stages:

1. **GitHub**, built on 2026-12-28: signing in, Assigned to me, Actions, Issues, PRs, Choosing repos, and the events. See
   [How it works](#how-it-works) and [To try](#to-try).
2. **The computer**, written on 2026-12-28: Repos and Repo detail, Repo folders, cloning, commits, branches and the commands.
   See [The computer](#the-computer).

## Figma

- **Page:** GitHub, `60:757`.
- **Motion:** the "Geçişler" section, `702:3010`.
- **Tab icon:** a branch with three circles; the circles fill when selected. See the Tab icons page
  (`135:1670`), number 8.
- **Lead text:** the user's chosen repos, personal and organisation. The data is refreshed once a minute,
  and more often while a run is going.
- **Colours:** a running run is orange (`color/status/progress`); passed is green; broken is red; a review
  request and a merged pull request are purple; a mention is blue.

## Screens

Every list view has the same top row. On the left are five chips: Assigned to me (with a count), Actions,
Issues, PRs and Repos. On the right are a repo button and the account button with the user's initial. In
Issues there is also a New issue button.

In every list, hovering a row shows that row's buttons in place of its time.

### Assigned to me

Review requests, assigned issues, comments that mention the user and broken runs. Marking one as read
removes it from the list.

- On the left, a large card for the first item. For a review request it shows the repo and number, the
  title, who opened it and when, the number of files, the lines added and removed with a small bar, and
  the tests (such as "5/5 tests passed"). Its buttons are Read and Review; Review opens the pull request
  on GitHub.
- On the right, the other items, one row each, with an icon, a title, the repo and why it is here (such
  as "assigned to you", "ali wrote" or "broke in the Tests step") and the time.

### Actions

- One row per run: the workflow's name, the repo, the branch and the commit or the step that broke.
- All runs of the chosen repos, or only those the user started, as chosen in [Account](#other-screens). Started by the user means by their push or by hand; it stays
  theirs when someone else runs it again. On a run of someone else the second line says who started it: "company/api, started by ali, main, broke in the Tests step".
- A running run stays at the top, with an orange counter (such as "1:12 running").
- A passed run shows how long it took; one that was stopped or skipped says so.
- Hovering a broken run shows Log and Rerun; the others show Open.

### Issues

Issues assigned to the user and issues they opened. A choice in Account adds those of the chosen repos that nobody is assigned to, or all of them.

- One row per issue: the title, the number, a label (such as bug, suggestion or performance), the repo,
  and the time.
- When others are listed too, the second line also says whose an issue is: "unassigned" or "assigned to ali".
- Hovering a row shows its buttons, all done from the island: Comment always, Assign to me when nobody is assigned to the issue, and Close when it is
  assigned to the user or opened by them. So an issue that the user opened and nobody has taken shows all three.

### PRs

- One row per pull request: the title, the number, and on the second line the repo, the tests and the
  approvals (such as "tests passed 5/5, 2 approvals").
- The icon shows the state: ready (green), a test broke or waiting for approval (red), draft (grey, with
  a Draft label) and merged (purple).
- They are the user's own. With Related to me chosen in [Account](#other-screens) also the open ones of others that the user is assigned to, is asked to review or has
  reviewed, and with All every open one in the chosen repos. Those of others say who opened them:
  "company/api, opened by ali, tests passed 5/5, 1 approval". The merged ones of others are not listed.
- The open ones come first, the last changed on top, then the merged ones.
- Hovering a ready pull request that the user may merge shows Open and Merge, whoever opened it. Merge opens [Merging](#other-screens).

### Repos

One card per chosen repo, with its owner.

- For a repo on the computer, the card shows the branch and its state: "dev running" (green), "4 behind" (blue), "2 not pushed" or
  "3 changes", the first of these that holds.
- A repo not on the computer says "Not on the computer, clone". A click clones it. While it is being cloned the card shows how far it is
  ("Cloning, 42%", orange), and hovering it shows a button that stops it. When it did not work, the reason stands in place of the owner, and
  "Did not work, try again" (red) under it; a click tries again.
- With the switch in Repo folders on, the repos on the computer that are not among the user's on GitHub come after the others.
- Hovering a card shows quick buttons: open the code, open the folder, pull, and open on GitHub.
- A click opens the repo's detail.
- The last card is Choose repo, which opens [Choosing repos](#other-screens).

### Repo detail

Opened by a click on a repo card. Everything here runs locally.

- The top row: back, the repo's name, the branch and what is not pushed (such as "main, 2 commits not
  pushed"), a terminal button, a code button and Push.
- On the left, the changed files with the lines added and removed, or "new". Under them, the branch
  button and Commit.
- On the right, the commands in the repo's `package.json`. A running command shows its port and how long
  it has run (such as "1420, 6 min") and a stop button; the others show a run button. The commands of a `package.json` in a folder of the
  repo stand under those of its root, with the folder before them ("web: dev").
- When GitHub has new commits and there is nothing to push, Pull stands in place of Push. Without changes, Commit is dimmed.
- When a push or a pull did not work, a yellow row over the cards says why, until the next try. When both sides have commits of their own, it
  offers the terminal, where they are joined.

### Other screens

| Screen | What shows |
|---|---|
| Merging | Asks first. It says which branch goes into which (such as "the feature/animation branch will be added to main"), the tests, the approvals and whether there are conflicts. The merge method is Squash, Merge or Rebase, and a switch deletes the branch after merging (on for the user's own pull request, off for that of someone else, whose name stands beside the title). Buttons: Cancel and Merge |
| New issue | The repo, the labels and the assignee on one screen: a title, an optional description, chips for the repo and labels with Add label, and an Assign to me switch (drawn on). Button: Create |
| Broken step | Shows the last lines of the error. On the left, the run's steps with their times; the broken step is red and the steps after it are skipped. On the right, the last lines of the log, and "The full log opens on GitHub". Buttons: Only failed and Rerun |
| Choosing repos | "Your choices feed the lists and the notifications", and how many are chosen. The repos are grouped by personal account and organisation, each with a switch. A repo that needs the organisation's approval is drawn in yellow with "Organisation approval needed" |
| Writing a comment | A reply to a mention, from the island. It shows the comment being answered, then a field for the reply. Button: Send |
| Choosing how to sign in | The tab opens with this while no account is connected. Three rows: Continue with `gh` (with the account `gh` is signed in to; not there when `gh` is not found), Sign in in the browser, and Paste a token. See [Signing in](#signing-in) |
| Connecting | GitHub device sign-in; no password is typed. It shows a code (such as `WDJB-MJHT`), the address `github.com/login/device`, and Copy and open browser. On the right, the permissions asked for: repos (all the user can reach), issues and PRs (read and write), Actions (read and run), code (read and write). At the bottom, "Waiting for your approval" in yellow |
| Pasting a token | A field, the permissions a classic and a fine-grained token need, and a button that opens GitHub's page for making one. Button: Connect |
| Account | Opened by the account button. The user name, how the island is signed in and where the token is; which runs are listed and told: Mine or All (the default); which issues are listed: Mine (the default), Unassigned too, or All; which pull requests are listed: Mine (the default), Related to me or All; and a switch to tell of all new issues (drawn off). Button: Disconnect, which asks first as on the Settings page. The rows scroll under the title, and the edge with more behind it fades |
| Empty list | When Actions, Issues or PRs has nothing to show and not all are listed, the card has the button Show all, which changes the choice in Account |
| Closed issue | "Issue closed" with Undo takes the place of the chips for 5 seconds; the issue is out of the list meanwhile |
| Whole command | While the pointer is on a command in Repo detail, the card on the left shows it whole in place of the changed files |
| Committing | Shows which files go in. A field for the message, the changed files each with a tick, and a switch to push after the commit (drawn on). Button: Commit |
| Switching branch | Asks first when there are changes not committed. One row per branch; the current one says "you are here now", and hovering another shows Stash and switch. A yellow note says, for example, "3 changes not committed. They are stashed while switching, and come back when you return to main". Button: New branch |
| New branch | Opened by the button on Switching branch. A field for the name; a yellow note says that the changes not committed come along to the new branch. What is wrong with the name is said here. "For now the branch is only on the computer. Push puts it on GitHub, too." Button: Create |
| Where to clone | Only when there is more than one repo folder. One row per folder; hovering one shows Clone here. Button: Add folder |
| Command running | Shows the last lines of the output, the repo and how long it has run. "It keeps running when the island closes. If it errors, you are told." Buttons: Open in browser and Stop |
| Command broke | The same screen once a command has ended by an error: "exit 1" in red, the end of the output, how long it ran and when it stopped. Button: Run again. Opened by the capsule and by the command's row |
| No repo folder | A card in place of the repos, and in Repo folders, while the list of folders is empty: "Add the folder your repos are in, and those on the computer show here." Button: Add folder |
| No git | A card in place of the repos when `git` is not found. Button: Open the download page |
| Repo folders | Repos on the computer are searched for here. One row per folder with the number of repos in it and a remove button. A switch: also show repos not on GitHub. "Removing a folder from the list does not delete it." Button: Add folder. The [System tab](system.md#what-can-be-deleted) looks for old `node_modules` in the same folders |

### The top buttons

The repo button opens Repo folders, the account button opens Account, and the Choose repo card opens Choosing repos.

### Motion

Chosen by the user on 2027-01-01 and drawn first: eighteen scenes with their timings, in the "Geçişler" section. In the code they are `GITHUB` in `island.ts` and
`--motion-github-*` in `motion.css`; the slides are `SWAP`. What changes while the tab is hidden does not move when it is shown. With reduced motion nothing
moves, and Undo stays full for as long as it can be pressed.

- **The lists:** the top row stays and the ground of the chosen one glides; only the list slides. New issue fades in with Issues. Of the number of what waits
  only the digits that change roll.
- **Rows:** under the pointer the time fades and the buttons grow one after the other; they go together. A row that leaves fades and those under it move up, and
  one that gets another place glides there ([`useCardMoves`](../../src/ui/useCardMoves.ts)).
- **Read:** what the large card holds fades, the ground of the first row grows into it, and the row's name goes to the title's place.
- **Runs:** an arc turns slowly round the icon of one that runs. When it has passed, the icon turns green and its tick grows; when it broke, red with a cross. The
  counter fades into how long it took. A new run comes from the top.
- **A broken step:** the steps come one after the other, then the lines of the log that can be seen.
- **Closing an issue:** the chips give way to "Issue closed", and the white ground of Undo empties from left to right over the 5 seconds. Undo turns it round.
- **Merging:** the icon turns purple and the row glides to the merged ones.
- **Opening a repo:** its card grows and splits into the two of Repo detail, and its name goes up into the title. The files and the commands come one after the
  other. Going back, the two shrink into the card again.
- **Push and Pull:** the arrow flows up or down for as long as it takes; then a tick, and the words change. So does the quick button of a repo card.
- **Commit:** a tick grows as a file is chosen. While it is committed an arc turns in the button; then a tick, and the screen goes back by itself.
- **Commands:** while the pointer is on one, the left card softly becomes the whole command. At the start the icon changes and the time comes.
- **Cloning:** a faint orange ground fills the card as far as it is, and the digits roll. Once it is there the ground fades, and how the repo stands comes; when it did not
  work the card turns softly red. A cloned repo keeps the place of its card until Repos opens again.
- **The first reading:** a light passes over the icon of the card that waits. Then the card splits into what was read, which comes in turn.
- **Show all:** the card of the empty list fades, then the rows come one after the other. So does any list that takes the place of such a card.
- **A choice in Account:** the ground of the chosen one glides to the next, as in the top row, and the line that explains it fades into the new one.
- **Connecting:** the letters of the code come one after the other, and an arc turns beside "Waiting for your approval".
- **The yellow note** over the repos and over Repo detail opens and pushes the cards down; when it goes, they come up again.
- **The other screens** slide: a deeper one comes from the right, going back from the left ([`Swap`](../systems/ui.md#components)).

In Figma the orange and red grounds of a clone have no variable: the soft colours have a transparency of their own, which is stronger than the 20 % meant here.

### Not in Figma

- Something that failed, or no internet, is a yellow row over the list. What was read last stays under it.
- An empty list while all are listed, the first reading and no chosen repo have no scenes of their own. They are the `Empty Card`, without a button for the first two.
- Disconnecting asks on a screen of its own, which says what it empties, what stops and where the token is deleted from.

## Parts

The tab's own components, in the Parts section (`60:758`) on the right of its page. The scenes are built from them; the scenes of the motion have copies of their own.

| Component | States |
|---|---|
| `GitHub Top Row` | One per list, and with a closed issue |
| `Todo Card` | The large card of Assigned to me: review request, issue, mention, broken run |
| `Run Tile` | The icon of a run: running, with its arc; passed; broken; stopped |
| `Undo Button` | Full; half left; little left |
| `Repo Card` | Changes; a command runs; behind; under the pointer; not on the computer; being cloned; did not work |
| `Choose Repo Card` | One state |
| `Changed File Row` | Changed; new |
| `Command Row` | Stopped; running; each also under the pointer |
| `Commit File Row` | Ticked; not ticked |
| `Branch Row` | The current one; another one; under the pointer |
| `Repo Folder Row` | In Repo folders; in Where to clone, also under the pointer |
| `Repo Switch Row` | Chosen; not chosen; approval needed |
| `Step Row` | Passed; broken; skipped |
| `Sign In Option` | `gh`; browser; token |
| `Warning Note` | Only words; with a button |
| `Text Line` | Written; empty |
| `Empty Card` | With a button; without one |

The account button is the `Account Button` of the [Notes tab](notes.md#parts). With them are the tab's icons: pull request, issue, mention, passed, broken, running,
merged, comment, repo, code, pull, push, branch and star.

## Data

| Data | Notes |
|---|---|
| The GitHub account | Connected by device sign-in. Also shown on the Settings page |
| Chosen repos, personal and organisation | They feed the lists and the events |
| Review requests, assigned issues, mentions | For Assigned to me; an item marked as read leaves the list |
| Actions runs: workflow, repo, branch, commit, state, time, steps, the end of the log | |
| Issues: title, number, labels, repo, time | Assigned to the user and opened by the user |
| Pull requests: title, number, repo, tests, approvals, draft, merged | |
| Repo folders on the computer | Searched for repos; can also show repos not on GitHub |
| For each local repo: branch, ahead and behind, changed files with lines added and removed, other branches | Read locally |
| Commands in each local repo's `package.json`, and the ones running | Run locally |

### Signing in

There are three ways. Each gives a token, and everything after that is the same.

| Way | For whom | Where the token is |
|---|---|---|
| The `gh` command-line tool | Offered only when `gh` is found and signed in | Stays with `gh`. The island asks for it with `gh auth token` and keeps no copy, so signing out of `gh` signs the island out, too |
| Device sign-in | Everyone else | Windows Credential Manager |
| A personal access token, pasted | Who wants to give narrower permissions, or whose organisation does not allow the app | Windows Credential Manager |

- The island looks for `gh` when the tab is opened and no account is connected. While it is the way of signing in, it is asked for its token again
  every 10 minutes, so another account in `gh` is seen, too.
- Device sign-in uses one OAuth app, registered once for everybody. Its client ID, `Ov23lixlhDT1M4ZK5srV`, is not a secret; device sign-in needs no
  client secret. It asks for the `repo` permission.
- A pasted token is tried before it is kept, and is never shown again. What it does not allow says so in its place; the rest works.
- One account at a time.

### Reading

- Everything from GitHub comes from its API with that token. `gh` is not needed for anything but its own way of signing in.
- The lists come once a minute from one GraphQL query. Tried on 2026-12-28 with a real account, it cost 4 of the 5,000 points of an hour, so 240 an hour.
  With 12 repos, listing the pull requests related to the user adds 1 point to a reading, and listing all adds 3 (2027-01-01). At most 100 of them are asked for in all, 5 to 30 of each repo.
  With the issues of others in 12 chosen repos it cost 11, so 660 an hour.
- Of the issues of others, the 50 changed last are read of each repo; fewer when more than 6 repos are chosen, down to 10, so that the cost stays low.
- The runs are asked for each chosen repo, with the `ETag` of the last answer: an answer that nothing changed does not count against
  the limit. The repos with a run that is going are asked for every 10 seconds.
- While only the user's own runs are listed, those are asked for besides the last ones of everybody, so one more question for each repo: in a busy repo the user's may not be
  among the last 10. Those of others are still read, because a newer one that passed means that a broken one of the user no longer waits.
- The list of repos is read every 10 minutes.
- When GitHub does not answer, the time between two readings doubles, up to 15 minutes. A time that GitHub gives itself is kept to.
- Mentions are found by searching, because GitHub's notifications do not take every kind of token. So Read counts only on the island.
- GitHub answers for a log with an address on another host. The log is fetched from there without the token.
- The repos on the computer are read with the `git` command-line tool. Without it, the rest of the tab works and Repos says what is missing.

## Actions

- From GitHub: mark as read, review (opens GitHub), rerun a run, open its log, comment on and close an
  issue, open a new issue, merge a pull request, reply to a mention.
- Locally: clone, pull, push, commit, switch or create a branch, open the code or the folder, open a
  terminal, run and stop a `package.json` command, open a running command in the browser.
- Choose the repos and the repo folders.
- Connect and disconnect the account.

### Rules

- Merging asks first, on its own screen. It is refused when the branch has changed since the screen was drawn.
- Assign to me first looks whether somebody has taken the issue meanwhile, and then leaves it. An issue taken this way is not told as an event.
- Which issues and pull requests are listed changes neither Assigned to me nor the events.
- Which runs are listed does change them: with Mine, a run that someone else started is not told, leaves no trace in the notch and does not wait in Assigned to me. It
  counts as told, so it is no news when All is chosen again ([decision 070](../planning/decisions.md#070-the-choice-of-runs-narrows-what-is-told-too)).
- Closing an issue does not ask: it is sent after 5 seconds, and Undo stops it before that. When the app quits within them, it is not closed.
- A push goes with the sign-in `git` already has, not with the island's token. The island never forces a push.
- Pushing a branch that is not on GitHub yet puts it there without asking (`git push -u`).
- All changed files are ticked for a commit, new ones too.
- A clone goes into the only repo folder. With more than one the island asks which; without any, a folder is added first. The list of folders is
  empty at first.
- A new branch takes the changes that are not committed along.
- A pull is `git pull --ff-only`: it never makes a merge by itself.
- Changes set aside while switching branch come back when the user returns to that branch from the island. If they do not fit any more, they
  stay in the stash and the island says so.
- A `package.json` command runs at a press, without asking; its full text shows while the pointer is on its row.
- `package.json` is looked for in the repo and two folders deep, not in `node_modules` nor in hidden folders.
- The code opens in VS Code, the terminal in Windows Terminal and the folder in File Explorer.

## Events

Drawn on the Closed island page (`0:1`); how they are shown is in [events.md](../systems/events.md).

| Event | Name | When | Time on screen | Notes |
|---|---|---|---|---|
| Actions running | `github-running` | A listed run is going in a chosen repo | As long as it goes | No capsule: the notch shows how long it has run and its name, before the sessions of Claude Code |
| Actions broke | `github-broken` | A listed run breaks in a chosen repo; with All chosen in Account, whoever started it | 10 s | Log opens the broken step; Rerun runs it again |
| Actions passed | `github-passed` | A run the user started passes | 4 s | Only within 10 minutes |
| Review request | `github-review` | Someone asks the user for a review | 8 s | If the user says Later, it stays in Assigned to me |
| Mention | `github-mention` | Someone mentions the user | 8 s | Reply opens Writing a comment |
| New issue | `github-issue` | An issue is assigned to the user | 6 s | All new issues can be turned on in Account |
| Command broke | `github-command` | A `package.json` command the island runs ends by an error | 8 s | Output opens the end of its output. One that the user stops is not told |
| PR merged | `github-merged` | The user's pull request is merged | 4 s | Not told when the user merged it from the island |

- During quiet hours none of them shows; they go to the missed list.
- None is told whose page is in front in the browser; see [events.md](../systems/events.md#the-window-in-front).
- Several of a kind are one capsule without buttons, which opens their list.
- A run is first seen when the lists are read, once a minute. One that is over before that is told only by how it ended.
- What was there when the account was connected or the repo was chosen is not told, nor is anything older than a day.

## How it works

| File | What is in it |
|---|---|
| [`github_api.rs`](../../src-tauri/src/github_api.rs) | What is asked of GitHub and how its answers are read. Its tests need no network |
| [`github.rs`](../../src-tauri/src/github.rs) | `All`: what is known, what waits, and what is told, without Windows or the network. `Keeper`: signing in, reading, sending |
| [`repos.rs`](../../src-tauri/src/repos.rs) | The repos on the computer. `All`: what is known, without Windows. `Keeper`: looking, cloning, asking, running |
| [`git.rs`](../../src-tauri/src/git.rs) | What is asked of `git`. Its tests make repos of their own and need no network |
| [`scripts.rs`](../../src-tauri/src/scripts.rs) | The commands of a `package.json`, and running them |
| [`src/repos/`](../../src/repos/) | The repos on the computer as the web side reads them, and their texts |
| [`src/github/`](../../src/github/) | The state as the web side reads it, its texts, and what a capsule opens in the tab (`wanted.ts`) |
| [`src/tabs/github/`](../../src/tabs/github/) | The screens, one file for each view; `GithubPanel.tsx` picks one and holds the top row. `moves.ts` moves one look of the tab into the next. `Counted` is a part the screens share; `RowList`, `Mark`, `Face`, `Undo` and `NotePlace` are in [`src/ui/`](../systems/ui.md), as the Claude Code tab has them too |
| [`github.css`](../../src/assets/styles/tabs/github.css) | Their styles |

- **Kept on disk:** `github.json` in the app's folder holds the way of signing in, the user name, the chosen repos, which runs, issues and pull requests are listed, the switch, and what was read
  and told. The token is never in it. The lists themselves are only in memory.
- **Chosen at first:** the five repos pushed to last. After the first change the user's own choice counts.
- **A broken run waits** in Assigned to me when it is listed, is the last one of its workflow and branch, is the user's own, was run again by them or is on the default branch, and is
  less than 7 days old.
- **A merged pull request** stays in PRs for 14 days.
- **The end of a log** is the last 60 lines up to the error of the step that broke. GitHub deletes logs after a time; then the screen says so.

### The computer

- **Kept on disk:** `repos.json` in the app's folder holds the repo folders and the switch in Repo folders. All else is read anew.
- **Finding repos:** each folder is looked through three folders deep, without hidden folders and `node_modules`. A repo inside another is not looked for.
- **Reading:** all repos when Repos is shown and every 30 s while it is; an open repo every 10 s; four at a time. Nothing is read while the island is closed. `git status`
  of one repo took 93 ms.
- **What belongs to GitHub** is told by the address of the repo's `origin`.
- **One thing at a time** is done in a repo. After it, the repo is read again.
- **Where both sides have commits**, the island asks GitHub for them once a push or a pull was refused, so that it can say how many there are.
- **New commits on GitHub** are asked for (`git fetch`) while a repo is on the screen, in Repos or in its detail, at most every 5 minutes for each; so "4 behind" may be that old.
  The user chose this on 2026-12-28 after it was measured: one that brings nothing new takes 0.8 s and 1.5 KB. It never opens a window to sign in, runs no hook, and is ended after 20 s. A repo whose own
  settings name a program to reach the other side, such as `core.sshCommand`, is not asked; Pull still works there. What the user asks for meanwhile
  waits for it.
- **Stashes:** what is set aside while switching is a stash whose name says the island and the branch. Only such a one is brought back, also one from before the app was renamed.
- **The package manager** is the one `package.json` names or whose lock file is there: npm, pnpm, yarn or bun. It is started by its full path.
- **A command** and all it starts are in one job of Windows, which ends them when it is stopped and when the island ends. Its last lines are kept; the port
  comes from the first address of this computer it writes.
- **Run again**, a command keeps its number, so a capsule or a row of the missed list still opens it.
- **`git` gets no terminal**, so it asks nothing there. For a clone, a pull or a push the window of its own sign-in may open; without one it fails as
  "GitHub did not allow it".

## Settings

The tab has no settings screen of its own drawn. Choosing repos and Repo folders work as its settings.

On the Settings page, the Accounts section has a GitHub row: the user name, what it is used for (repos,
issues, PRs and Actions) and Disconnect. Disconnecting first says what will stop, and says that the repos
on the computer and the data on GitHub are not touched.

## Background work

- The refreshing goes on while the island is closed, for the events.
- A `package.json` command keeps running while the island is closed, and stops when the app closes, together with everything it started. Its last
  output is kept in memory only.

## To try

Tried on 2026-12-28 in the real app, with a private repo made for it: opening an issue with a label, commenting, answering a mention, taking, closing with Undo,
merging and deleting the branch, a merge refused because the branch had changed, running again in both ways, the log, the six events and their capsules,
the choice of listed issues, and signing in through `gh`.
The user tried device sign-in, a pasted token and disconnecting. The rest is tried as it comes up in daily use:

- The motion of 2027-01-01 in the installed app, with real runs, a clone and a push. It was looked at frame by frame, slowed down, in a browser with made-up data.
- The choice of runs, and Related to me, in the installed app with the work of others. The questions were tried with a real account, which had no such pull request; the screens with
  made-up data in a browser.
- The buttons of the review and issue capsules, those of the mention capsule, and Read in Assigned to me.
- Merging with Merge or Rebase; only Squash was tried.
- Taking an issue that somebody else took meanwhile.
- Merging a pull request of someone else. Reading them was tried.
- The trace of a run in the notch with a run from GitHub; it was seen with sample data only.
- No internet, waking from sleep, a repo that needs the approval of its organisation, and a computer without `gh`.

The computer was tried on 2026-12-28 in a copy of the app with data of its own, with a repo and a second side made for it: committing some of the files, switching with changes set
aside and back, a new branch and pushing it, a push and a pull refused because both sides had commits, cloning a public repo and one that is there already, a
command with its port and output, one that broke, stopping, running again, and that a command ends with the island; new commits found without a press, and pulling them. Not tried yet:

- Adding a folder by its window, the buttons that open the code, the folder, the terminal and the browser.
- Pushing to GitHub itself, a clone of a private repo or a large one, and stopping a clone.
- The capsule of a command that broke in the real app; it was seen with sample data only.
- A computer without `git`.

## Open questions

- The capsules name a repo with its owner (`deniz/knoll`); Figma leaves the user's own name out, as the lists do.
- Whether every list works with a fine-grained personal access token; to be tried.
