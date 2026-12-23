# GitHub

GitHub shows the user's work on GitHub: what is waiting for them, Actions runs, issues, pull requests and
repos. It also works with the repos on the computer: branches, commits, pushes and the commands in
`package.json`.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- See what needs the user: review requests, assigned issues, mentions and broken runs.
- Follow Actions runs, and rerun a broken one.
- Close, comment on and open issues; merge a ready pull request.
- Work with the repos on the computer without opening a terminal: switch branch, commit, push, pull and
  run a command.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** GitHub, `60:757`.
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
- A running run stays at the top, with an orange counter (such as "1:12 running").
- A passed run shows how long it took.
- Selecting a broken run shows Log and Rerun.

### Issues

Issues assigned to the user and issues they opened.

- One row per issue: the title, the number, a label (such as bug, suggestion or performance), the repo,
  and the time.
- Hovering a row shows Comment and Close. Both are done from the island.

### PRs

- One row per pull request: the title, the number, and on the second line the repo, the tests and the
  approvals (such as "tests passed 5/5, 2 approvals").
- The icon shows the state: ready (green), a test broke or waiting for approval (red), draft (grey, with
  a Draft label) and merged (purple).
- Hovering a ready pull request shows Open and Merge. Merge opens [Merging](#other-screens).

### Repos

One card per chosen repo, with its owner.

- For a repo on the computer, the card shows the branch and its state, such as "dev running" (green) or
  "4 behind" (blue).
- A repo not on the computer says "Not on the computer, clone".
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
  it has run (such as "1420, 6 min") and a stop button; the others show a run button.

### Other screens

| Screen | What shows |
|---|---|
| Merging | Asks first. It says which branch goes into which (such as "the feature/animation branch will be added to main"), the tests, the approvals and whether there are conflicts. The merge method is Squash, Merge or Rebase, and a switch deletes the branch after merging (drawn on). Buttons: Cancel and Merge |
| New issue | The repo, the labels and the assignee on one screen: a title, an optional description, chips for the repo and labels with Add label, and an Assign to me switch (drawn on). Button: Create |
| Broken step | Shows the last lines of the error. On the left, the run's steps with their times; the broken step is red and the steps after it are skipped. On the right, the last lines of the log, and "The full log opens on GitHub". Buttons: Only failed and Rerun |
| Choosing repos | "Your choices feed the lists and the notifications", and how many are chosen. The repos are grouped by personal account and organisation, each with a switch. A repo that needs the organisation's approval is drawn in yellow with "Organisation approval needed" |
| Writing a comment | A reply to a mention, from the island. It shows the comment being answered, then a field for the reply. Button: Send |
| Connecting | GitHub device sign-in; no password is typed. It shows a code (such as `WDJB-MJHT`), the address `github.com/login/device`, and Copy and open browser. On the right, the permissions asked for: repos (the chosen ones), issues and PRs (read and write), Actions (read and run), code (read only). At the bottom, "Waiting for your approval" in yellow |
| Committing | Shows which files go in. A field for the message, the changed files each with a tick, and a switch to push after the commit (drawn on). Button: Commit |
| Switching branch | Asks first when there are changes not committed. One row per branch; the current one says "you are here now", and hovering another shows Stash and switch. A yellow note says, for example, "3 changes not committed. They are stashed while switching, and come back when you return to main". Button: New branch |
| Command running | Shows the last lines of the output, the repo and how long it has run. "It keeps running when the island closes. If it errors, you are told." Buttons: Open in browser and Stop |
| Repo folders | Repos on the computer are searched for here. One row per folder with the number of repos in it and a remove button. A switch: also show repos not on GitHub. "Removing a folder from the list does not delete it." Button: Add folder |

## Parts

The tab has no components of its own. Its Parts section holds only icons: pull request, issue, mention,
passed, broken, running, merged, comment, repo, code, pull, push, branch and star.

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

The data from GitHub is refreshed once a minute, and more often while a run is going.

## Actions

- From GitHub: mark as read, review (opens GitHub), rerun a run, open its log, comment on and close an
  issue, open a new issue, merge a pull request, reply to a mention.
- Locally: clone, pull, push, commit, switch or create a branch, open the code or the folder, open a
  terminal, run and stop a `package.json` command, open a running command in the browser.
- Choose the repos and the repo folders.
- Connect and disconnect the account.

## Events

Six events, drawn on the Closed island page (`0:1`). None is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Actions running | A run is going in a chosen repo | 10 s | A ring turns in the notch. If the run breaks, a capsule with buttons shows |
| Actions passed | A run the user started passes | 4 s | Only for runs the user started. If it breaks, the capsule above shows |
| Review request | Someone asks the user for a review | 8 s | If the user says Later, it stays in Assigned to me |
| Mention | Someone mentions the user | 8 s | Reply opens Writing a comment |
| New issue | An issue is assigned to the user | 6 s | All new issues can be turned on in the settings |
| PR merged | The user's pull request is merged | 4 s | |

## Settings

The tab has no settings screen of its own drawn. Choosing repos and Repo folders work as its settings.

On the Settings page, the Accounts section has a GitHub row: the user name, what it is used for (repos,
issues, PRs and Actions) and Disconnect. Disconnecting first says what will stop, and says that the repos
on the computer and the data on GitHub are not touched.

## Open questions

- How GitHub is read: the `gh` command-line tool, the API, or both. How the local repos are read: the
  `git` command-line tool or a library.
- Where the device sign-in token is kept. By the project rules it goes into Windows Credential Manager.
- What the repo button and the account button in the top row open.
- Where the setting for all new issues lives; it is not drawn on the Settings page.
- How the full command is shown before an action runs (commit, push, merge, a `package.json` command),
  as the project rules ask.
- What a command keeps doing when the app closes, and how its output is kept.
- Which programs open the code, the folder and the terminal.
- How faster refreshing while a run is going fits GitHub's rate limits.
- Whether the island shows GitHub events during quiet hours.
- The tab's folder name in `src/tabs/`.
