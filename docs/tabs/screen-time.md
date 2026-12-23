# Screen time

Screen time shows how long the user spent in each app and project. It is counted and kept only on this
computer.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- See today's total time, split by kind and by hour.
- See which apps and sites took the time, and which projects.
- See the last seven days.
- Put a daily limit on an app or a site, and be told when it is reached.
- Be offered a break after two hours of work without one.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Screen time, `100:6834`.
- **Tab icon:** a screen with a clock on it; it fills when selected. See the Tab icons page (`135:1670`),
  number 15.
- **Lead text:** how long you stayed in which app and project. Counted and kept only on this computer.
- **Colours:** each kind has a colour: Development purple, Communication teal, Browser blue and Other
  grey. App rows use the colour of their kind. A reached limit is yellow. In the bar charts, the hour
  under the pointer and today are white; the others are grey.

## Screens

The top row has four chips: Today, Apps, Projects and Week.

### Today

The total time and how it splits by kind. With the pointer over an hour, that hour's time shows. Idle
time is not counted.

- **Total card:** today's total ("5 h 42 min"), the same day last week beside it ("last Mon 6 h 20
  min"), a bar split by kind, and each kind with its time (Development 2 h 50 min, Communication 48 min,
  Browser 1 h 36 min, Other 28 min).
- **Hour by hour card:** one bar per hour (09 to 16). The hour under the pointer is white, and its time
  shows at the top right ("14:00–15:00, 57 min").

### Apps

The most used today first. In the browser, sites are told apart by the window title. Don't count takes
the app out of the list.

- A row shows the app's icon, its name, its kind as a tag, a detail line, a bar and its time.
- The detail line gives the share of the day ("12% of the day"). For a browser, it lists the sites
  instead ("YouTube 1 h 2 min, github.com 20 min").
- Hovering a row shows its time and share in the detail line, with Don't count and Set limit in place
  of the bar.

### Projects

The project is known from the folder open in VS Code and the terminal. Copy puts the times on the
clipboard as text.

- A row shows a folder icon, the project, how the time splits by app ("VS Code 35 min, Terminal 10
  min"), a bar and the time.
- The last row is No project: "Browser, communication and the rest".
- Hovering a project shows Copy and Open in VS Code.

### Week

The last seven days, today in a light colour. Focus time comes from the [Timer tab](timer.md).

- **Last seven days card:** one bar per day, with the time on the longest day and on today.
- **Summary card:** the daily average ("5 h"), the longest day ("Tuesday, 7 h 20 min") and the focus
  time ("6 h 15 min").

### Other screens

| Screen | What shows |
|---|---|
| App detail | Opened by clicking a row. The title gives the app and today's time ("VS Code, today 2 h 10 min"), with Set limit. Below: its projects ("dinamic-island 1 h 20 min, eas-app 35 min, ssh-control 15 min"), its daily average, and its first and last use today ("09:12, 16:40") |
| Set limit | A daily time for an app or a site. The title is "Limit for YouTube", with Save. Time: 1 hour or 2 hours. Days: Every day or Weekdays. When reached: "The island tells you; it does not close the app or the site." 1 hour and Every day are drawn selected |
| Limit reached | Opened by clicking the capsule. The title gives the site, in yellow "limit reached, 16:20", with 15 min more. Today: "1 hour, the whole limit". Then: "The island tells you once and does not close the site. If you ignore it, it does not ask again today; tomorrow it counts again." |
| Privacy | Says plainly what is counted. "Records stay only on this computer." Saved: app name, time, project folder, site name. Not saved: what you type, screenshots, private windows. "With no movement for 5 minutes the counter stops; it does not stop while a video plays." "Site names can be turned off in the settings." "Records older than 90 days are deleted by themselves." Button: Delete records |
| First day | While there are no records to show yet. "Counting started." and "The first summary shows here in about an hour." |
| Settings | Notification and counting choices. See [Settings](#settings) |

## Parts

The tab has no components of its own. Its Parts section holds only icons: code, browser, folder, limit
(an hourglass) and hidden (a crossed eye). The terminal icon comes from the SSH tab and message from
the GitHub tab. The System tab uses this tab's browser, code and folder icons.

## Data

Kept only on this computer. Records older than 90 days are deleted by themselves.

| Data | Notes |
|---|---|
| Time per app, per hour, per day | Idle time is not counted: the counter stops after 5 minutes without movement, but not while a video plays |
| Each app's kind: Development, Communication, Browser, Other | |
| Site names in the browser, from the window title | Only if "Count site names in the browser" is on |
| The project folder open in VS Code and the terminal | |
| Apps taken out of the count | |
| Limits: app or site, daily time, days | |
| Whether a limit was ignored today | It does not ask again that day |
| Focus time | From the Timer tab |

What the user types, screenshots and private windows are never saved.

## Actions

- Take an app out of the count.
- Set a daily limit for an app or a site, and add 15 minutes when it is reached.
- Copy a project's times as text.
- Open a project in VS Code.
- Delete the records.

## Events

Two events, drawn on the Closed island page (`0:1`). None is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Time limit reached | An app or site reaches its daily limit | 8 s | Ignore means it does not ask again today. Clicking the capsule opens Limit reached |
| Break suggestion | Two hours of work without a break | 8 s | Not shown while a focus session runs |

## Settings

Inside the tab, the Settings screen has four switches.

| Setting | Drawn as |
|---|---|
| Tell me when a limit is reached | On |
| Suggest a break after two hours of work without one | On |
| Count site names in the browser | On |
| Show the day's summary in the evening | Off |

## Open questions

- How the app in front is read, how idle time is detected, and how a playing video is recognised.
- How each app's kind is decided, and whether the user can change it.
- How sites are read from the window title, for which browsers, and how private windows are recognised.
- How the project folder is read from VS Code and the terminal.
- Where the records are kept, and in what form.
- Whether Delete records asks first, and whether it can be undone.
- How Don't count is undone, and where the apps taken out are listed.
- Whether a limit can be other than 1 or 2 hours, and how a limit is removed.
- What "a break" means for the break suggestion: how long without work resets the two hours.
- What the evening summary looks like and when it shows; it is not drawn.
- How the Timer tab hands focus time to this tab.
- The tab's folder name in `src/tabs/`.
