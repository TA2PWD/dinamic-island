# EAS

EAS shows the user's work on Expo Application Services: builds, store submissions, over-the-air
updates, workflow runs and the month's build credit. A finished Android build can be installed on a phone
from the island with a QR code.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Follow a build from the queue to the end, and install it when it is done.
- See whether a submission to TestFlight or Google Play went through, and send it again if it broke.
- See the last update on each channel, and roll one back.
- Follow workflow runs, like Actions in the [GitHub tab](github.md).
- Keep an eye on the month's build credit before it runs out.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** EAS, `64:892`.
- **Tab icon:** the Expo line logo; it fills when selected. See the Tab icons page (`135:1670`),
  number 9.
- **Lead text:** one Expo account. The data is refreshed every 15–30 seconds while a build is queued or
  running, and every few minutes otherwise.
- **Colours:** running is orange (`color/status/progress`), passed is green, broken is red, cancelled is
  grey; an update is blue. The credit bar is green, turns yellow at 80% and red when the credit is used
  up.

## Screens

Every list view has the same top row. On the left are five chips: Builds, Submissions, Updates,
Workflows and Usage. On the right are a projects button and the account button with the user's initial.
In Builds there is also a Start build button.

In every list, hovering a row shows that row's buttons in place of its time.

### Builds

The position of a queued build, and the time and progress of a running one. A finished Android build
shows QR and Download.

- A running build is a large card at the top: the platform and profile (such as "Android, preview"), the
  version and build number, the commit message, and a large orange timer. Under it, a bar in five steps:
  Queue, Setup, Build, Signing and Upload. Finished steps are green and the current one is orange.
- A queued build shows an hourglass, its place in the queue (such as "3rd in the queue") and an
  estimate (such as "~4 min").
- A finished build shows the version, when it finished and its size. Hovering shows Download and QR.

### Submissions

Submissions to TestFlight, the App Store and Google Play.

- One row per submission: the platform and the store, the version, and the state (such as "Apple is
  processing").
- A running submission shows its time in orange; a finished one shows how long ago.
- Selecting a broken submission shows its reason (such as "this version number already exists"), Log
  and Send again.

### Updates

The last updates sent to each channel.

- One row per update: the channel (such as production, preview or development), the message, the
  runtime version and the platforms.
- Hovering a row shows Roll back and Open. Roll back opens [Rolling back](#other-screens).

### Workflows

Workflow runs, like Actions in the GitHub tab.

- One row per run: the workflow's name, the branch, and the jobs running or the step that broke.
- A running run shows an orange counter; a passed run shows how long it took; a cancelled run says so.
- Selecting a broken run shows Log and Rerun.

### Usage

- On the left, the build credit this month: the amount used out of the monthly credit (such as "$30.00 /
  $45"), a bar, what remains with an estimate in builds ("about 7 iOS or 15 Android builds"), and when
  the credit renews.
- On the right, the breakdown: Android builds and iOS builds by machine size, with the number of builds
  and the cost of each; the credit overrun; and the update users out of the plan's limit (such as
  "412 / 3,000").
- At 80% the bar turns yellow; when the credit is used up it turns red, and an event shows on the
  island.

### Other screens

| Screen | What shows |
|---|---|
| Install when done | The phone's camera scans the QR code, or the build downloads to the computer. A large QR code on the left. On the right, "Scan with the phone's camera", "The APK downloads and installs when opened", the size, the profile and the commit. Buttons: Download to computer and Open on expo.dev |
| Broken build | The steps and the last lines of the error. On the left, the steps with their times (Queue, Prepare, Dependencies, Fastlane, Upload); the broken step is red and the steps after it are skipped. On the right, the last lines of the log and "The full log opens on expo.dev". Buttons: Log and Retry |
| Start build | From the project folder on the computer, with a credit estimate. Choices: the project, the platform (Android, iOS or both) and the profile (development, preview or production). A line at the bottom says the estimate, the credit left and that it starts with `eas-cli` on the computer. Button: Start |
| Rolling back | Asks first and says who it affects: "The preview channel goes back to the previous update", the current update and the one it goes back to, and in yellow "Everyone who opens the app next gets the old version". Buttons: Cancel and Roll back |
| Projects | One account. The chosen projects feed the lists and the island. One row per project with when it last had a build or an update, and a switch. The top row says how many are chosen |
| Connecting | The Expo access token is pasted once. A field for the token (masked, with Paste), where to create it ("expo.dev > Account settings > Access tokens") with Create on expo.dev, and in yellow "The token is kept only on this computer". On the right, what can be done from the island: builds (see, cancel, retry), submissions (see, send again), updates (see, roll back), usage (credit and breakdown). At the bottom, "Connected as deniz" in green |

## Parts

The tab's Parts section holds:

| Part | Notes |
|---|---|
| `QR Code` | A sample pattern, 120 by 120 |

With it are the tab's icons: queue, cancel, QR, update, workflow, store, credit, phone and key. The
passed, broken and running icons come from the GitHub tab.

## Data

| Data | Notes |
|---|---|
| The Expo account | Connected with an access token. Also shown on the Settings page |
| Chosen projects | They feed the lists and the events |
| Builds: platform, profile, version and build number, commit, state, queue position, steps with times, size, the end of the log, the download link | |
| Submissions: platform, store, version, state, reason when broken | |
| Updates: channel, message, runtime version, platforms, time, the previous update on the channel | |
| Workflow runs: name, branch, jobs, state, time, the step that broke | |
| Usage: the credit used and the monthly credit, the breakdown by platform and machine size, the overrun, update users, the renewal date | |
| The project folders on the computer | Used by Start build |

The data is refreshed every 15–30 seconds while a build is queued or running, and every few minutes
otherwise.

## Actions

- Builds: start, cancel, retry, download to the computer, show the QR code, open on expo.dev, open the
  log.
- Submissions: send again, open the log.
- Updates: roll back a channel, open an update.
- Workflows: rerun, open the log.
- Choose the projects; connect and disconnect the account.

Retrying a build spends credit.

## Events

Four events, drawn on the Closed island page (`0:1`). None is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| EAS build running | A build of a chosen project is running | 10 s | A ring in the notch. When it is done, QR and Download |
| EAS build broken | A build breaks | 10 s | Says the step that broke. Retrying spends credit |
| Sent to store | A submission to TestFlight or Google Play finishes | 4 s | |
| Build credit | The month's credit reaches 80%, and again at 100% | 6 s | Once at each |

## Settings

The tab has no settings screen of its own drawn. Projects works as its settings.

On the Settings page, the Accounts section has an Expo row: what it is used for (builds, submissions and
updates) and Connect.

## Open questions

- How Expo is read: the EAS API, `eas-cli` on the computer, or both. Start build is drawn as using
  `eas-cli`.
- Where the access token is kept. The design says it stays on the computer; by the project rules it goes
  into Windows Credential Manager.
- How the full `eas-cli` command is shown before Start build, Retry, Send again and Roll back, as the
  project rules ask.
- Where Cancel is for a build; it is listed as possible but not drawn.
- What the projects button in the top row opens; most likely Projects.
- How the project folders on the computer are found, and whether they are shared with the GitHub tab's
  repo folders.
- How the credit estimate is worked out, and where the plan's prices come from.
- How an iOS build is installed; only the Android QR flow is drawn.
- Whether the island shows EAS events during quiet hours.
- The tab's folder name in `src/tabs/`.
