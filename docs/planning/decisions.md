# Decisions

The decisions that shape Knoll, and why they were taken. Read this before changing something
that looks odd: it may be on purpose.

Each decision has a number that is never reused, its date, the situation, the decision and the reason.
A decision is not edited later. When it changes, a new decision replaces it and names the one it
replaces, and the old one gets a line saying "Replaced by …".

Decisions taken before this file existed carry the date it was written, 2026-12-23, as "recorded".

## 001: Built for the user, shared with friends

- **Date:** Recorded 2026-12-23
- **Situation:** The island is built for the user's own PC, but friends want it too, and the source is on
  GitHub.
- **Decision:** It is neither a private tool nor a store product. It must install and run on other people's
  PCs without store distribution.
- **Reason:** That is who will use it.
- **So:** Secrets and personal paths stay out of the repository. Tabs cope with missing tools and
  accounts. Integrations that need no app verification are preferred.

## 002: Figma is the source of truth for design

- **Date:** Recorded 2026-12-23
- **Situation:** The island has many states, events and tabs, and they have to fit together.
- **Decision:** Every screen is designed in Figma before it is coded. When the code and Figma disagree
  about what the user sees, Figma is right, or the user decides.
- **Reason:** One place to see the whole design, and to plan a tab before building it.
- **See:** [figma.md](../design/figma.md)

## 003: Rust owns the window, the web side draws

- **Date:** Recorded 2026-12-23
- **Situation:** The island needs Windows-level control: position, full-screen detection, click-through,
  focus, global shortcuts. It also needs rich, animated drawing.
- **Decision:** Tauri 2. Rust owns the window and everything Windows can tell; React draws the island
  and decides what it shows.
- **Reason:** Each half does what it is good at; they talk through a few commands and events.
- **See:** [architecture.md](../systems/architecture.md)

## 004: A fixed-size, transparent window

- **Date:** Recorded 2026-12-23
- **Situation:** The island changes shape all the time: notch, capsule, thin line, open panel.
- **Decision:** The window has one fixed size, big enough for the largest shape, and is transparent. The
  island grows and shrinks inside it with CSS. Clicks outside the drawn island pass through to the app
  below.
- **Reason:** Every change of shape is one continuous CSS animation, with no window resizing.
- **See:** [window.md](../systems/window.md), [input.md](../systems/input.md)

## 005: Windows calls in one file, rules in tested files

- **Date:** Recorded 2026-12-23
- **Situation:** Most of the Rust side decides things: when to hide, what is under the pointer, what an
  event is. Windows calls cannot run in tests.
- **Decision:** Every Windows API call lives in `win32.rs`. The rules live in files without Windows calls,
  and have tests.
- **Reason:** The rules can be tested without Windows; the untestable part stays small.

## 006: The island never takes the keyboard by itself

- **Date:** Recorded 2026-12-23
- **Situation:** The island sits above every app, and the user clicks it while working in another app.
- **Decision:** The window is not focusable. It takes the keyboard only when asked (the shortcut, a press on
  a text field, starting the app again), and gives it back to the window that had it.
- **Reason:** Clicking the island must not take typing away from the user's app.
- **See:** [input.md](../systems/input.md)

## 007: AltGr is not Ctrl+Alt

- **Date:** Recorded 2026-12-23
- **Situation:** Windows reports AltGr as Ctrl+Alt, and the default shortcut is `Ctrl+Alt+Space`. On a
  Turkish keyboard, `{` is AltGr+7, often followed by a space with AltGr still down.
- **Decision:** A shortcut press with the right Alt key down is typing, not the shortcut. A space typed
  that way is typed again into the app below.
- **Reason:** Without it, writing code on a Turkish keyboard would open the island.
- **See:** [input.md](../systems/input.md)

## 008: Out of the way over full screen and maximised windows

- **Date:** Recorded 2026-12-23
- **Situation:** A game, a video or a slideshow fills the screen; a maximised window has its title bar
  where the island is.
- **Decision:** Over a full-screen window the island hides. Over a maximised window it becomes a thin line,
  which the user can change in the settings. The shortcut brings it back over anything.
- **Reason:** The island must never cover what the user is looking at.
- **See:** [window.md](../systems/window.md)

## 009: The event queue is a pure function

- **Date:** Recorded 2026-12-23
- **Situation:** Which event shows, which waits and which is missed depends on rank, timing, modes and
  user settings, and is easy to get wrong.
- **Decision:** `queue.ts` takes the time as an argument and calls nothing outside. Its rules match the "when an event
  arrives" rules on the Closed island page in Figma.
- **Reason:** Every rule has a test, and the design and the code can be compared rule by rule.
- **See:** [events.md](../systems/events.md)

## 010: Tabs keep their state but stop their work

- **Date:** Recorded 2026-12-23
- **Situation:** A user may close the island halfway through typing something in a tab.
- **Decision:** A tab, once opened, stays mounted inside React's `Activity`: its state is kept, its
  effects stop while it is hidden. Work that must go on while the island is closed lives outside the tab.
- **Reason:** Half-written text survives, and 20–30 tabs do not all run at once.
- **See:** [tab-framework.md](../systems/tab-framework.md)

## 011: Local data and polling

- **Date:** Recorded 2026-12-23
- **Situation:** Many tabs show data from other tools and services.
- **Decision:** Data is read locally wherever possible: command-line tools, local files, hooks. Regular
  polling is used instead of webhooks.
- **Reason:** A webhook needs an endpoint open to the outside; polling does not.

## 012: Credentials in Windows Credential Manager

- **Date:** Recorded 2026-12-23
- **Situation:** Some tabs need tokens or passwords for other services.
- **Decision:** Credentials and tokens are stored in Windows Credential Manager, never in code or a plain
  file.
- **Reason:** They stay out of the repository and out of files anyone can read.

## 013: The user sees what they approve

- **Date:** Recorded 2026-12-23
- **Situation:** Some tabs will act for the user, such as running a command or answering a prompt.
- **Decision:** Every action taken from the island shows exactly what is approved, such as the full
  command. There are no permanent choices like "always allow" on the island.
- **Reason:** A quick click on a small island must never approve more than the user saw.

## 014: Changes to the user's files can be undone

- **Date:** Recorded 2026-12-23
- **Situation:** Some actions will change the user's own configuration files, and the island's own
  settings file can be edited by hand and broken.
- **Decision:** Every action that changes a user's config file takes a backup first and can be undone. A
  settings file that cannot be read is set aside, never overwritten.
- **Reason:** The user's work is never lost to the island.
- **See:** [settings.md](../systems/settings.md)

## 015: English for code and documents, Turkish for the interface

- **Date:** 2026-12-23
- **Situation:** The project is shared on GitHub. The interface was written in Turkish, and will support
  more languages later.
- **Decision:** Code, comments, commit messages, `README.md`, `CLAUDE.md` and `docs/` are in English. The
  interface is in Turkish for now; how more languages are supported is not decided yet.
- **Reason:** The user's choice.
- Replaced by [031](#031-the-interface-is-in-turkish-and-english).

## 016: Documentation in `docs/`, `CLAUDE.md` kept short

- **Date:** 2026-12-23
- **Situation:** `CLAUDE.md` held the status, the structure, the design language and the rules in one
  long file, and parts of it had gone stale.
- **Decision:** `CLAUDE.md` only introduces the project, gives the general rules and points to `docs/`.
  Everything else lives in `docs/`, one fact in one place, updated with the code.
- **Reason:** Developers and agents read the same documents, and each document stays small enough to keep
  true.
- **See:** [docs/README.md](../README.md)

## 017: The theme and assets in one folder

- **Date:** 2026-12-23
- **Situation:** Colours and text styles were in `src/tokens.css`, but the spring and the durations were
  in `styles.css`, the island's sizes in `shape.ts`, the fonts in npm packages, and the icons drawn by
  hand in two `.tsx` files. More themes are planned.
- **Decision:** Everything the island looks like lives in `src/assets/`: the theme as CSS variables
  (`theme/`), with one file per theme chosen by `data-theme`; the island's sizes as numbers in
  `theme/island.ts`, written onto the page as CSS variables at start-up; the fonts as files (`fonts/`);
  and the icons as SVG files exported from Figma, loaded as components by `vite-plugin-svgr` (`icons/`).
  Every style sheet is there too (`styles/`), so nothing that sets how the island looks lives elsewhere.
  Images and exports the app does not use go in a separate root `assets/` folder.
- **Reason:** One place to change a value, a new theme is one file, and icons come from Figma instead of
  being redrawn. Sizes stay numbers because the island's rules and tests need them.
- **See:** [theme.md](../systems/theme.md)

## 018: The window loop wakes on a channel

- **Date:** 2026-12-23
- **Situation:** `window::follow` slept a fixed `POINTER_EVERY` between turns. A request for the keyboard
  from the shortcut or Esc waited for the next turn: about 23 ms on the median and up to 42 ms, the
  largest delay that was not on purpose. A wait with a time limit (`recv_timeout`) wakes at once, but on
  Windows it ends on the system's coarse timer: 40 ms became 50 on the median and up to 61, which slowed
  every pointer check.
- **Decision:** The loop waits with no time limit on one channel of `Wake`s. A thread of its own,
  `window::tick`, keeps the pace with `thread::sleep`, which is exact to the millisecond, and sends a
  `Tick`; a request for the keyboard is sent as `Wake::Ask` and wakes the loop at once.
- **Reason:** Requests are taken up in about a millisecond, and the pointer checks keep their pace, with
  no Windows calls and with tests.
- **See:** [input.md](../systems/input.md#the-keyboard), [performance.md](performance.md)

## 019: Windows tells the loop when windows change

- **Date:** 2026-12-23
- **Situation:** The window loop listed every window about three times a second to notice a window
  maximised, gone full screen, minimised or closed. Each list takes about 0.35 ms, nearly all of it
  walking past the ~300 windows Windows keeps, and a change was noticed up to 0.3 s late.
- **Decision:** A thread of its own listens with `SetWinEventHook` for the events after which the windows
  may look different, and raises a flag. The loop looks at the windows at its next round, no more often
  than every `WINDOWS_SOONEST` rounds, and otherwise every `WINDOWS_EVERY` rounds (about 2 s) for what no
  event tells.
- **Reason:** The windows are listed only when something changed. Maximising and going full screen send
  only "location changed", which the pointer and the caret also send at every move, in any process: so
  the hook drops every event that is not a whole top-level window before anything else. A flag instead of
  waking the loop keeps a dragged window from running the loop at the rate of its events.
- **See:** [window.md](../systems/window.md#placing-it)

## 020: The loop looks at the front window itself

- **Date:** 2026-12-23
- **Situation:** The hook of [decision 019](#019-windows-tells-the-loop-when-windows-change) listened for
  "location changed" to notice a window maximised or gone full screen. The pointer sends the same event at
  every move, and Windows cannot leave those out: each one woke the hook's thread only to be dropped, and
  the Rust process used 2.4 times the CPU while the pointer moved.
- **Decision:** The hook no longer listens for "location changed". At every turn the loop reads the front
  window's area, whether it is maximised and whether it is framed (`win32::outline`), and lists the windows
  when any of these changed. The other events stay.
- **Reason:** A window that goes full screen or is maximised is normally the front one, and the loop already
  asks which that is. A few cheap calls 25 times a second replace an event at every move of the pointer.
  The price: a window behind the front one that changes size is noticed only at the next look, up to about
  2 s later.
- **See:** [window.md](../systems/window.md#placing-it), [performance.md](performance.md)

## 021: Only the front window hides the island

- **Date:** 2026-12-23
- **Situation:** Any window filling the monitor hid the island, also one behind the window in use, such as a
  video left in full screen behind an editor.
- **Decision:** Only the front window counts. It is the window with the focus; when that is not an app window
  on the main monitor, the top window on that monitor stands in for it. While the island has the keyboard, the
  window it came from still counts as the front one.
- **Reason:** The user's choice: the island hides so as not to cover what the user looks at, and a window
  behind is not that. The stand-in keeps the island off a video on the main monitor while the user works on
  another one.
- **So:** A dialog in front of a full-screen app brings the island back until it closes.
- **See:** [window.md](../systems/window.md#showing-hiding-and-the-thin-line)

## 022: The island goes back on top, but does not fight for it

- **Date:** 2026-12-23
- **Situation:** An always-on-top window that came after the island covered it until the island hid and showed
  again. Another app may also keep putting itself on top.
- **Decision:** When the loop looks at the windows and finds one above the island and over its window, the
  island goes up again. Each time it has to do so soon after the last, it waits twice as long before the next,
  from 0.25 s up to a minute; after a calm while it is quick again.
- **Reason:** The island belongs above other windows, but two apps taking turns on top would flicker and use
  CPU for nothing.
- **So:** Menus and tooltips stay above the island: tool windows and windows that never take focus do not count.
- **See:** [window.md](../systems/window.md#staying-on-top)

## 023: The keyboard never stays on a closed island

- **Date:** 2026-12-23
- **Situation:** The island gave the keyboard back to the window that had it, even when that had been closed or
  minimised since: typing then went nowhere. And once the island had been used, Windows gave it the focus when
  the user closed the window they had returned to, although the island is not focusable then.
- **Decision:** A window that is gone, minimised or cloaked does not get the keyboard back. The top app window
  that is not always on top gets it, then any app window, then the desktop. When the loop finds the
  focus on the island without anybody having asked, it gives it away in the same manner.
- **Reason:** Typing must go to something the user can see. Windows's own events leave out the island's own
  process, so the loop looks for it at every turn, within one `POINTER_EVERY`.
- **See:** [input.md](../systems/input.md#the-keyboard)

## 024: Windows tells of the battery and the connection

- **Date:** 2026-12-23
- **Situation:** The signals thread woke ten times a second for the lock keys, and read the battery and the
  connection every 2 s, though they change a few times a day. A change was told up to 2 s late.
- **Decision:** The thread rests on a channel of `News`. Windows tells of the charger and the charge
  (`PowerSettingRegisterNotification`, the kind that needs no window) and of the connection
  (`INetworkListManagerEvents`). Only the lock keys are still looked at, on a small thread of their own that
  wakes the other only when one changed.
- **Reason:** The user's choice: no constant checking for what Windows can tell.
- **So:** Nothing is read again later. If Windows does not tell of a change, the island learns of it
  only at the next one, or when the app starts again.
- **See:** [events.md](../systems/events.md#1-noticing-rust)

## 025: The pointer is checked more often near the island

- **Date:** 2026-12-23
- **Situation:** The loop read the pointer every 40 ms, so the island saw it 27 ms after it came onto it on the
  median, and up to 36.
- **Decision:** While the pointer moves inside the island's window but is not on the island, the loop turns every
  `POINTER_NEAR` (15 ms). Everywhere else, and while the pointer rests, it stays at `POINTER_EVERY`. A pace
  slower than 40 ms far away is not used, and neither is a mouse hook.
- **Reason:** The island sees the pointer after 6 ms. It costs CPU only while the pointer moves in that area.
  Slower turns far away would also delay hiding for a full-screen window and giving back a focus nobody asked
  for. A mouse hook slows the mouse in every app.
- **See:** [input.md](../systems/input.md#the-pointer), [performance.md](performance.md)

## 026: Speed work that is not done

- **Date:** 2026-12-23
- **Situation:** The list of speed work held some ideas that turned out not to pay.
- **Decision:** These stay as they are:
  - **The lock keys are looked at every 100 ms.** Windows does not tell of them. The other way is to listen to
    every key the user types, in every app; an app that does so looks like a key logger, to the user and to
    antivirus programs.
  - **The loop asks for the front window at every turn.** It takes about 3 µs, and the loop reads that window's
    size at every turn anyway ([decision 020](#020-the-loop-looks-at-the-front-window-itself)).
  - **The page asks for the settings and the status.** Handing them over with the page would save at most the
    11 ms this takes, but the status would be from before the window existed, and could be wrong by then.
  - **All icons load at the start.** They are 80 KB of the 674 KB of code before minifying, and the tab bar shows
    every tab's icon at once. React DOM is 524 KB of it.
- **Reason:** Each costs more, in code or in trust, than it saves.

## 027: A small language module of our own

- **Date:** 2026-12-23
- **Situation:** The interface will support more languages. i18next with react-i18next was the likely choice. Both
  ways were tried in copies of the app, with the same Turkish and English texts, in Edge 159 with 39 starts each:

  | | No language support | Our own module | i18next 27 + react-i18next 18 |
  |---|---|---|---|
  | JavaScript | 307.5 KB | 309.5 KB | 366.4 KB |
  | The same, gzipped | 90.4 KB | 91.1 KB | 109.5 KB |
  | From the code's arrival to the first drawing, median | 89.4 ms | 89.6 ms | 103.9 ms |

- **Decision:** A small module of our own: it finds a text by its key, puts values in, chooses the plural form with
  `Intl.PluralRules`, and changes the language without a restart. The texts are JSON in the form i18next uses:
  nested keys, `{{count}}`, and `_one` and `_other` endings.
- **Reason:** It gave the same texts as i18next for the plurals and the percent tried, and its cost at start-up is
  too small to measure. i18next adds about 14 ms to every start, for features the island does not need. The types
  catch a wrong key without extra work.
- **So:** The module and its tests are ours to maintain. As the texts are in i18next's form, moving to it later
  stays easy. The times are from Edge, not from the real app.

## 028: One file of texts per language

- **Date:** 2026-12-23
- **Situation:** The language module needs a place for the texts and one manner of naming them.
- **Decision:** One JSON file per language in `src/i18n/`, named by its language code: `tr.json`, `en.json`. A key
  names the area first, then the text: `missed.heading`. A tab's title is under `tabs`. Turkish is the full list:
  the types come from it, and it is shown when another language lacks a text.
- **Reason:** A new language is one file to translate. The area keeps the texts of one part together.

## 029: The island follows the language of Windows

- **Date:** 2026-12-23
- **Situation:** Friends use the app on their own PCs, and Windows may be in a language the island does not have.
- **Decision:** The `language` setting is `system` by default: the display language of Windows, asked for once at
  the start. When the island does not have that language, it is in English. A code in the settings that the island
  does not know counts as `system`.
- **Reason:** The island is right without a setting. English is understood by more people than Turkish. A
  wrong code must not set the whole settings file aside, so the setting is a plain text.
- **See:** [language.md](../systems/language.md#choosing-the-language)

## 030: The settings file is followed

- **Date:** 2026-12-24
- **Situation:** A change of language must not need a restart, and there is no settings screen yet: the user edits
  `settings.json` by hand.
- **Decision:** Windows tells when something in the settings' folder changes, and the file is read again. All
  settings are taken up this way, not only the language. A file that cannot be read is ignored while the app runs.
- **Reason:** One way for every setting is simpler than one for the language. The web side already draws from
  the settings, so a later settings screen can use the same event. Editors save in more than one step, so a file
  that is broken for a moment is no reason to set it aside.
- **See:** [settings.md](../systems/settings.md#while-the-app-runs)

## 031: The interface is in Turkish and English

- **Date:** 2026-12-24
- **Situation:** [Decision 015](#015-english-for-code-and-documents-turkish-for-the-interface) kept the interface in
  Turkish until more languages were supported. Now they are.
- **Decision:** Replaces 015. Every interface text is written in Turkish and English at the same time. Code, comments,
  commit messages, `README.md`, `CLAUDE.md` and `docs/` stay in English. Figma stays in Turkish, with an English
  example only where a language changes the layout.
- **Reason:** A text missing in one language is seen only by the people who use that language, so the tests ask for
  both. Drawing every screen twice in Figma would be more work than it is worth.
- **See:** [language.md](../systems/language.md)

## 032: Rust keeps the timers

- **Date:** 2026-12-24
- **Situation:** Nothing inside a tab runs while the island is closed, but a timer must go on, also while the computer
  sleeps and after the app is closed.
- **Decision:** Rust keeps the timers and the stopwatch as end and start times in `timers.json`, and tells the web side
  the whole state whenever it changes. The web side only draws it and sends what the user does. A time that ended more
  than 10 seconds ago plays no sound.
- **Reason:** An end time stays right without counting. One owner means the tab, the notch and the capsule can never
  disagree. An old sound would only be puzzling.
- **See:** [timer.md](../tabs/timer.md#background-work)

## 033: The weather, its services and the location

- **Date:** 2026-12-24
- **Situation:** The weather needs a forecast service, a location and the location's name. Windows gives coordinates but no
  name, and the forecast service has no names for coordinates. Friends should not need an account or a key.
- **Decision:** Open-Meteo gives the forecast and the search, BigDataCloud the name of the user's own location; both are
  free without a key. The user's location is the primary place from the start, without asking first. It is
  rounded to about 1 km before it is sent, and the loading and Places screens say that it is sent. Rust makes the requests,
  through WinHTTP.
- **Reason:** The tab is useful at the first start, and the place is easily changed. Windows still decides whether the app
  gets the location. Rust tells of rain while the island is closed, and the content security policy keeps the web side off
  the internet. `Windows.Web.Http` was tried first: it fails at the secure connection with api.open-meteo.com
  (0x80072F8F), while WinHTTP, which checks the certificate just the same, does not. It also needs no new library.
- **See:** [weather.md](../tabs/weather.md#where-it-comes-from)

## 034: The music comes from Windows, the lyrics from LRCLIB

- **Date:** 2026-12-24
- **Situation:** The player could be read from Windows or from Spotify's API. Friends use different players, and should not
  need an account to control them. Windows gives no lyrics.
- **Decision:** The song and the controls come from the media session of Windows, for every player. The lyrics come from
  LRCLIB, and a switch in the tab turns them off. Spotify's API is used only for what Windows does not know: the heart, the
  queue and the playlists. A video in a browser shows in the tab, but makes no capsule.
- **Reason:** Windows tells of changes by itself, without an account or the internet. LRCLIB is free, needs no key and has
  the time of each line. Capsules for every video would be noise.
- **See:** [music.md](../tabs/music.md#data)

## 035: Each user brings their own Spotify app

- **Date:** 2026-12-24
- **Situation:** Spotify's API needs a client ID. In development mode an app has at most five users, whom its owner adds by
  hand, and the owner must have Premium.
- **Decision:** There is no client ID in the repository or the app. Each user registers an app of their own and enters its ID
  in the Music tab, which shows the steps.
- **Reason:** The user does not want to provide the API to others, and five places would not be enough for an app shared on
  GitHub. The price is a few minutes of setting up, once, and Premium. Without it, everything but the heart, the queue and
  the playlists still works.
- **See:** [music.md](../tabs/music.md#spotify)

## 036: What moves for long is drawn by the code, a few times a second

- **Date:** 2026-12-24
- **Situation:** The bars in the notch move for as long as music plays. As an animation of the browser they were drawn at
  the full rate of the screen, and the app took about 675 ms of processor time a second, two thirds of a core. Four hard
  steps a second were cheap, and looked bad.
- **Decision:** The code moves the bars on a soft curve 20 times a second, and the glow of the Music tab 10 times. Short
  movements, such as a line of lyrics, stay animations of the browser.
- **Reason:** The bars move a pixel or so at a time, so 20 pictures a second look smooth. Movements that end in half a
  second cost nothing afterwards.
- **See:** `EQUALISER` and `GLOW` in [`island.ts`](../../src/assets/theme/island.ts)

## 037: The batteries of devices come from their Windows properties

- **Date:** 2026-12-24
- **Situation:** The home page shows the charge of the headphones and the mouse. Asking each device over Bluetooth needs a
  way of its own for each kind, and many headphones tell their charge only through the service for calls.
- **Decision:** The charge and the connection are read from the device properties in which Windows keeps them for its own
  settings, once a minute, and only while the home page can be seen. A device that is not connected is left out.
- **Reason:** One way covers headphones and mice, stays on the computer and disturbs no device. The price is that the two
  properties are not documented: if Windows drops them, the rings of the devices disappear and nothing else changes.
- **See:** [home.md](../tabs/home.md#the-devices-batteries)

## 038: Each user brings their own Google project

- **Date:** 2026-12-24
- **Situation:** Google's API needs a client ID and a client secret. One project for everybody would need Google's
  verification for the permissions on events and later on files, or show a warning and stop at 100 accounts in all.
- **Decision:** As with Spotify, there is no client in the repository or the app. Each user makes a project of their own and
  enters its ID and secret once. The connection is a part of its own (`google.rs`), which Notes and Drive will use too.
- **Reason:** The user wants it as with Spotify, and Google will be used in several tabs. The price is about ten minutes of
  setting up, a warning on Google's page, and connecting again every seven days until the project is published. Without it, the tab works with the events of this computer.
- **See:** [calendar.md](../tabs/calendar.md#google)

## 039: The calendar is read whole, every few minutes

- **Date:** 2026-12-24
- **Situation:** Google can tell of changes by itself, but only to an address open to the internet. It can also send only what
  changed since the last time, which needs a token for each calendar and care when it expires.
- **Decision:** Every 5 minutes the events from 3 months ago to 12 months ahead are read whole, for the calendars that are
  turned on. What was read is kept in a file. Repeating events come from Google already spread out over their days.
- **Reason:** Nothing is open to the outside, and there is no state that can go wrong. A few requests every 5 minutes are far
  below Google's limit of 600 a minute.
- **See:** [calendar.md](../tabs/calendar.md#syncing)

## 040: The copies are kept sealed on the disk

- **Date:** 2026-12-24
- **Situation:** What people copy is private: addresses, messages, sometimes a password. A history only in memory would be lost at
  every start, and pinned copies with it.
- **Decision:** The list and the contents are files that Windows seals for the user (DPAPI). Copies that their app marks as not
  for a history, and those of known password managers, are never kept. The title of a link is not asked from its page.
- **Reason:** No password or key to look after, and nothing readable for another user or on a copied disk. It does not protect
  against a program the user runs, which could read the clipboard itself anyway.
- **See:** [clipboard.md](../tabs/clipboard.md#on-the-disk)

## 041: Pasting goes through the clipboard and Ctrl+V

- **Date:** 2026-12-24
- **Situation:** A card has to reach any app with its font, picture or files. Typing the letters works only for plain text, and
  apps have no common way to be given anything else.
- **Decision:** The copy is put on the clipboard and Ctrl+V is typed into the window the user was typing in. It stays on the
  clipboard. Into a window that runs as administrator it is only copied, and the tab says so.
- **Reason:** It works wherever the user's own Ctrl+V does. Putting the clipboard back afterwards would need a guess at when the
  app has read it, and a wrong guess pastes the wrong thing.
- **See:** [input.md](../systems/input.md#pasting)

## 042: The notes live here, and Google has a copy

- **Date:** 2026-12-24
- **Situation:** The notes should also be on the phone, and remind there. Google Tasks keeps no time of day, and Keep is closed to
  personal accounts. The island must remind without internet, and when Google's permission has ended.
- **Decision:** The full list is always on this computer. A chosen account has a copy: timed notes as events of a "Notes" calendar,
  the rest and the files in a Drive folder. Both are made by the island, which asks only for what it made itself. When a note was
  changed in both places, the last change stays.
- **Reason:** The phone needs no app of ours, reminders never depend on Google, and the rest of the user's Drive stays closed.
- **See:** [notes.md](../tabs/notes.md#in-google)

## 043: The shelf keeps copies of its own

- **Date:** 2026-12-24
- **Situation:** The design had the shelf remember only where a file is, with a setting to keep a copy too. A file dropped there from a
  crowded desktop and then deleted would be lost, which is what the shelf is meant to prevent.
- **Decision:** Every file and folder is copied into the app's folder, up to 2 GB each and 5 GB in all, and opened and dragged out from
  there. A copy is deleted a day after its card has left. The setting and moving with Shift are gone. Zips are written with the `zip` crate,
  with only its plain compression.
- **Reason:** The user wants what is on the shelf to be safe whatever happens to the original. The price is room on the disk and a moment for
  large files. The day is for apps that read a dropped file only later. Windows has no simple call that makes a zip.
- **See:** [shelf.md](../tabs/shelf.md#the-copies)

## 044: The hooks of Claude Code call the app through a pipe

- **Date:** 2026-12-24
- **Situation:** Claude Code can tell the island what happens with an `http` hook or with a command. A permission has to wait for the island's
  answer, and nothing may go wrong while the island is closed.
- **Decision:** The hook is the island's own `.exe` with `--claude-hook`. It hands on what it was given through a named pipe of this user, waits, and
  prints the answer. Without the island it prints nothing.
- **Reason:** With `http` and the island closed, every tool call wrote two connection errors into the session's record, and any program or web page
  could reach the port. The price is a process for every hook, about 65 ms in the debug build.
- **See:** [claude-code.md](../tabs/claude-code.md#how-it-works)

## 045: The sessions of Claude Code are read from three places

- **Date:** 2026-12-27
- **Situation:** The hooks tell what happens as it happens, but not of sessions opened before the island, nor of one whose terminal was closed, nor
  how a background command ended.
- **Decision:** The hooks lead. The sessions' own files in `~/.claude/sessions/` say which sessions are open, and the records say how a background
  command ended. Both are read every 2 s, and only their new or small parts. Whatever is missing there leaves the rest working.
- **Reason:** Neither place is documented, so nothing depends on them alone. Watching the folder instead would tell of every change of every
  session, and a file could still be left behind by a process that was killed.
- **See:** [claude-code.md](../tabs/claude-code.md#the-open-sessions)

## 046: The island keeps a copy of pinned sessions

- **Date:** 2026-12-28
- **Situation:** The user wants to pin sessions in the history and to delete others. Claude Code deletes a record after 30 days, a pinned one too.
- **Decision:** The island copies the record of a pinned session into its own folder and puts it back when it is missing. Deleting brings Claude Code's own
  record to the Recycle Bin, after 5 seconds in which it can be undone, and never deletes for good.
- **Reason:** A pin that is gone after a month is no pin. Hiding a session only from the island would leave it in `claude --resume`. The price is room on
  the disk: a record can be over 100 MB. Raising `cleanupPeriodDays` would have kept every session, and changed the user's settings.
- **See:** [claude-code.md](../tabs/claude-code.md#sessions-and-history)

## 047: A locked list is looked at when its tab opens

- **Date:** 2026-12-28
- **Situation:** When another program has the list of the notes, the clipboard or the shelf open at the start, the tab starts without it.
  Windows does not tell when a program closes a file, so the app has to look again by itself.
- **Decision:** It looks when the tab opens and when the user presses Refresh, and never on a timer. For the notes it looks whenever the
  island opens, on any tab, because they remind. Until then the tab says that the list is locked. What is added meanwhile is written to a
  second file, and joined with the list later.
- **Reason:** One look takes only about 20 µs, but a timer would go on for something that hardly ever happens, and the user would not
  know why the tab is empty. The price: the reminders of older notes stay silent until the island has been opened once after the lock is
  gone, and the Notes tab says so.
- **See:** [architecture.md](../systems/architecture.md#sealed-lists)

## 048: The island plays YouTube Music itself

- **Date:** 2026-12-28
- **Situation:** The user wants the heart, the queue and the playlists of YouTube Music, as with Spotify. YouTube Music has no official
  interface; the one of YouTube does not tell the queue, and would find the playing song only by searching. An extension has to be
  installed in each browser, and the YTM Desktop app by every user, who would have to listen there.
- **Decision:** The island opens music.youtube.com in a hidden window of its own and plays there. The window is open only while it plays
  and for 5 minutes after a pause, and closes at once when music starts in another player. The playlists view follows the service that
  plays, with a button under the pointer for the other one. A song that plays in the browser is shown as before.
- **Reason:** Nothing has to be installed or registered. The user accepted about 450 MB only while the island plays, since no browser
  is open then; closing the window was measured to free all of it. Reading the browser's cookies or steering it from outside was
  ruled out: either would open the user's whole account or browser. The price: a change of YouTube's page can break it, YouTube's
  terms do not provide for it, and the session is kept by WebView2 and not in Windows Credential Manager.
- **Found while building:** An advertisement cannot be skipped from the island, not even once YouTube offers it: its button takes only a real
  click, and Windows' Next goes on to the next song. Imitating a real click was left out, as it would go around a protection of YouTube.
- **See:** [music.md](../tabs/music.md#youtube-music)

## 049: Lyrics are looked for whatever plays

- **Date:** 2026-12-28
- **Situation:** In a browser, only what has an album counted as music, and only music got lyrics. YouTube Music tells no album, so its songs had
  neither lyrics nor a capsule ([issue #3](https://github.com/TA2PWD/knoll/issues/3)).
- **Decision:** Lyrics are looked for whatever plays, and what has some is shown as a song. Only the capsule and the trace still need music; in a
  browser a square cover counts for that too, not only an album.
- **Reason:** Whether there are lyrics is better asked than guessed. The user accepted the price: while the Music tab is open, the title, the
  channel and the length of a video go to LRCLIB too. The switch in the settings says so and stops it.
- **See:** [music.md](../tabs/music.md#the-lyrics)

## 050: GitHub is read with a token from one of three places

- **Date:** 2026-12-28
- **Situation:** The island needs the user's work on GitHub, also on the PCs of friends, who may not have the `gh` tool. Reading everything through `gh` would
  start a process for each question.
- **Decision:** The island asks GitHub's API itself. The token comes from `gh`, from signing in with a code in the browser, or from the user, who pastes one. The
  last two are kept in Windows Credential Manager; the one of `gh` is never kept. The lists are asked for every minute, the runs with the `ETag` of the last answer.
- **Reason:** Who has `gh` is signed in with one press, and nobody needs it. A pasted token serves those whose organisation does not allow the app. Webhooks would
  need an address open to the outside.
- **See:** [github.md](../tabs/github.md#signing-in)

## 051: A run on GitHub goes before Claude Code in the notch

- **Date:** 2026-12-28
- **Situation:** The notch has room for one trace. Sessions of Claude Code run for hours, so a run on GitHub was hardly ever seen there.
- **Decision:** The run goes first. The number of sessions comes back when it is over.
- **Reason:** A run is over in minutes and is waited for. The number of sessions can wait that long.
- **See:** [events.md](../systems/events.md#5-traces-in-the-notch)

## 052: The volume is the one inside the player

- **Date:** 2026-12-28
- **Situation:** The island turned a player's volume in the Windows mixer. The slider in Spotify stayed where it was, so the two disagreed.
- **Decision:** For Spotify and the island's own YouTube Music, the island turns the volume inside the player: through Spotify's API, and through the
  page. The mixer stays for every other player only. When Spotify cannot be reached that way, nothing is turned.
- **Reason:** The user wants the volume they see in the player. Falling back to the mixer would turn a second volume without saying so. The price:
  Spotify needs a connected account with Premium.
- **See:** [music.md](../tabs/music.md#the-volume)

## 053: The repos on the computer are worked on with `git` itself

- **Date:** 2026-12-28
- **Situation:** The island shows the repos on the computer and commits, pushes, pulls and switches branches in them. It could do so with a library, or
  with the `git` that is installed.
- **Decision:** It runs `git`. Commands of a `package.json` run through the package manager of the repo, tied to the island by a job of Windows, so that
  they end with it. The island never forces a push, never merges by itself, and touches only repos it found in the folders the user added.
- **Reason:** `git` brings the sign-in, the hooks and the settings the user already has, and who has repos has `git`. A commit from the island is then the same as one
  from the terminal. Where both sides have commits of their own, only the user can say how they are joined, so the island offers the terminal.
- **See:** [github.md](../tabs/github.md#the-computer)

## 054: A stuck page is brought back by ending its process

- **Date:** 2026-12-28
- **Situation:** The island's page can hang or crash. Loading it again did not bring back one that hangs: the new page waited for the same process.
- **Decision:** The app asks the page every 5 s whether it is there. After 10 s of silence it ends the page's own process and loads it again, once. Only if
  that does not help is the user told.
- **Reason:** It is the only way that worked for both, in about 0.7 s, and it leaves the player of YouTube Music alone, which restarting the app would not. Trying it
  only once keeps the app from doing it for ever when something else is wrong.
- **See:** [tray.md](../systems/tray.md#a-stuck-page)

## 055: The glass of the tray's menu is a small picture of the screen

- **Date:** 2026-12-28
- **Situation:** While the island is hidden, the menu lets what is behind it show through, blurred. A page can blur only what is in itself, and Windows only what is
  behind a whole window, with corners of its own.
- **Decision:** As the menu opens, the app takes a picture of that part of the screen at an eighth of its size, and the page blurs it. It is kept in memory while
  the menu is open and never written anywhere.
- **Reason:** It looks as drawn, with its round corners and its shadow. The price: a video behind the menu stands still in the glass.
- **See:** [tray.md](../systems/tray.md#the-menus-window)

## 056: The System tab deletes only what is not missed

- **Date:** 2026-12-28
- **Situation:** Free up space deletes for good, without the Recycle Bin, because what lies there still takes its room.
- **Decision:** It deletes three things only: `node_modules` with a `package.json` beside it, in the repo folders the user added in the GitHub tab, and files in the user's
  temporary folder that are older than a day, and what is in the Recycle Bin. It deletes only what the last scan found and the button counted.
- **Reason:** `npm install` brings the first back, and programs do not count on the second, and the third was thrown away by the user already. Searching the whole disk would find the packages of installed
  programs too, which nothing brings back. The user chose the repo folders, deleting for good, and the Recycle Bin as a choice that is off at first.
- **See:** [system.md](../tabs/system.md#what-can-be-deleted)

## 057: The island is on the main monitor until the Settings tab

- **Date:** 2026-12-29
- **Situation:** With more than one monitor, the user could not choose where the island is. It also stayed on the laptop's own screen after an external monitor
  was made the main one.
- **Decision:** For now the island is on the monitor that is the main one in Windows, and follows it when another becomes that. Later the Settings tab lets the
  user choose which monitor it is on, and whether it is on more than one.
- **Reason:** Windows already has this choice, so it works for everyone without a setting of our own. That it stayed behind was a bug, not this rule.
- **See:** [window.md](../systems/window.md#placing-it), [settings.md](../tabs/settings.md#open-questions)

## 058: A Google account is connected once, for everything

- **Date:** 2026-12-29
- **Situation:** Calendar and Notes shared the list of accounts, but the notes asked for a second sign-in with permissions of their own (issue #7). Adding the
  account of the notes again in the Calendar tab took those permissions away.
- **Decision:** Every sign-in asks for what all parts of the island need. They are listed in one place, `Service` in `google.rs`, and a later part such as Drive is
  added there. What the user leaves out on Google's page only stops the part that needs it. The notes still go to Google only when the user chooses an account for
  them. YouTube Music keeps its own sign-in.
- **Reason:** One sign-in is what the user expects. The price: Google's page also asks for the notes' two permissions when only the calendar is wanted; they
  reach only what the island made itself. YouTube Music lives by the session of its page, which a permission for Google's API does not open.
- **See:** [calendar.md](../tabs/calendar.md#the-connection), [notes.md](../tabs/notes.md#in-google)

## 059: The app is called Knoll

- **Date:** 2026-12-29
- **Situation:** "Dinamic Island" was a working name: it is almost the name of Apple's own, and the icon was only a drawing of the notch.
- **Decision:** The app is called Knoll, with the slogan "Small until you need it", "Gerekince büyür" in Turkish. Its logo is a K whose arms are the notch lying on its side. The
  identifier, the folders and the names of the sign-ins change too. The first start copies what the user had and leaves the old as a backup.
- **Reason:** The user wanted an English name. A knoll is a small hill, the shape the island has at the top of the screen. Keeping the old identifier would have needed no move, but
  the old name would have stayed in the user's folders and in Windows for good. The price is `old_name.rs`, which can go once everyone has moved.
- **See:** [settings.md](../systems/settings.md#the-move-from-dinamic-island), [design-language.md](../design/design-language.md#logo)

## 060: The setup file is not signed

- **Date:** 2026-12-29
- **Situation:** Windows can warn before it opens an unsigned file from the internet, and a certificate that prevents this costs money.
- **Decision:** The setup file is not signed. The download window of the website and the user documents explain the warning and how to go on.
- **Reason:** The user ruled signing out. The price is a warning at the first start, which can put off people who do not know the app.
- **See:** [installer.md](../systems/installer.md#open-questions)

## 061: One Google project for everybody is applied for

- **Date:** 2026-12-29
- **Situation:** Since [038](#038-each-user-brings-their-own-google-project) every user sets up a Google project of their own, which takes about ten minutes. One shared project
  needs Google's verification, and that needs public pages, which the website brings.
- **Decision:** The user applies for the verification of one shared project once the website is up. Until Google approves, and if it does not, 038 stays as it is.
- **Reason:** Connecting becomes one press for everybody. Nothing is taken out before the approval, so a refusal costs nothing.
- **See:** [calendar.md](../tabs/calendar.md#google)

## 062: Sound devices are switched through interfaces Windows does not document

- **Date:** 2026-12-29
- **Situation:** Windows has no documented way for an app to change the default sound device, nor the device a single app plays on. Its own settings do both through
  interfaces that are not documented.
- **Decision:** The island uses those interfaces itself (`IPolicyConfig`, and the factory `Windows.Media.Internal.AudioPolicyConfig`). No other program is asked for or
  installed. When one of them does not answer, the button opens the sound settings of Windows instead.
- **Reason:** The user wants both, without depending on another app. Both answered on Windows 11 build 26300. The price: an update of Windows can take them away, and then only
  switching is lost.
- **See:** [sound.md](../tabs/sound.md#data)

## 063: The Sound tab turns every app in the mixer of Windows

- **Date:** 2026-12-29
- **Situation:** The Music tab turns the volume inside Spotify and YouTube Music ([052](#052-the-volume-is-the-one-inside-the-player)). The Sound tab lists every app that plays sound.
- **Decision:** In the Sound tab every row, Spotify's included, is the volume in the mixer of Windows. 052 stays for the Music tab.
- **Reason:** All rows work the same way, and none needs an account. The price: the slider inside Spotify does not move along.
- **See:** [sound.md](../tabs/sound.md#data)

## 064: Whatever uses the microphone for five seconds is a meeting

- **Date:** 2026-12-29
- **Situation:** Other sounds are lowered in a meeting, but Windows does not tell what a meeting is. A list of meeting apps would miss the ones in a browser.
- **Decision:** An app that has used the microphone for more than 5 s is in a meeting, unless the user has taken it out in its details. The other sounds go down to a third.
  A volume the user changes meanwhile stays as it is when the meeting ends.
- **Reason:** It works for every app without a list to keep up. The 5 s leave out most voice typing; a game or a recorder is taken out by hand.
- **See:** [sound.md](../tabs/sound.md#in-a-meeting)

## 065: Search keeps its own index of files

- **Date:** 2026-12-30
- **Situation:** Files could be found through the search index of Windows or through a list of our own. The user wants it faster than Windows, and independent of its search, as
  long as the disk is not kept busy.
- **Decision:** The island reads the names on the disk once, keeps them, and is told of changes by Windows. System folders and folders of packages are left out.
- **Reason:** Measured on the user's computer: one search over the names of 144 thousand files took about 3 ms, and about 43 ms in the index of Windows, whose first
  search took 1.3 s. Reading those names took 1.7 s, partly from memory; with nothing left out there were 1.07 million files and the first reading took 32 s.
  The price: the text inside files is not searched.
- **See:** [search.md](../tabs/search.md#the-index-of-files)

## 066: The app starts itself again when WebView2 ends

- **Date:** 2026-12-31
- **Situation:** When the main process of WebView2 ends, the island's window stays with nothing in it. Refreshing ([054](#054-a-stuck-page-is-brought-back-by-ending-its-process))
  fails, because there is no process left to load a page. It looks like the island that was gone after sleep on 2026-12-24, but whether that was the cause is not known.
- **Decision:** The app starts itself again as soon as WebView2 tells that it has ended. It waits for commands and clones that would be cut off, and does not try again when
  WebView2 ends within a minute after such a start; the icon says then that the island is stuck.
- **Reason:** Everything the app draws is lost at that moment anyway. Building only the windows again would change every part that holds on to them, for something rare.
  The price: muting ends, and YouTube Music stops.
- **See:** [tray.md](../systems/tray.md#when-webview2-itself-ends)

## 067: Do-not-disturb is turned on through an undocumented part of Windows

- **Date:** 2026-12-31
- **Situation:** The user wants the notifications of Windows silent during a focus round. The documented part for focus sessions (`FocusSessionManager`) is only for apps
  that Microsoft has given access, and it starts a session of Windows' own, with its own clock.
- **Decision:** The island uses the component that the settings of Windows use themselves (`IQuietHours` in `win32.rs`). The setting is on by default. When the component does not answer as expected,
  the island writes nothing, and the setting says that it is not possible on this Windows.
- **Reason:** There is no documented way, and nothing else depends on it: without it, only the notifications of Windows are not silenced.
- **So:** An update of Windows may end it. The island turns off only what it turned on itself, and remembers that in `timers.json`, so a sudden end does not leave the computer silent.
- **See:** [timer.md](../tabs/timer.md#windows-notifications)

## 068: What the user already sees is not told

- **Date:** 2027-01-01
- **Situation:** The island told of everything, also of a video that the user had just started in the window in front of them.
- **Decision:** An event that happens in the window in front, or in the tab on show in the open island, makes no capsule. When the user goes to its window later, its capsule and its row in
  the missed list go. A permission of Claude Code comes as soon as its window is left without an answer. What asks for something is told even when its tab is on show, and so is a microphone that goes on.
- **Reason:** A capsule is for what the user would miss. A page in a browser is known only by the title of its window, so when that does not match, the event is told: once too often
  is better than lost. The price: in VS Code the whole window counts, even with the panel of Claude Code closed.
- **See:** [events.md](../systems/events.md#the-window-in-front)

## 069: Each event shows, goes to the missed list, or is off

- **Date:** 2027-01-01
- **Situation:** The user wants to turn off single events, such as a command of Claude Code that failed or the runs on GitHub. Some of them are still worth finding later.
- **Decision:** Every kind has a way of its own: Show, Only missed, or Off. What is never kept, such as Caps Lock or the music, has only Show and Off. The choice is in `settings.json`; the
  screen for it comes with the Settings tab, which is built last. The groups, the ways and the command that writes them are there already.
- **Reason:** With only on and off, silencing a capsule would also lose what it told. Two lists in the file keep the existing `eventsOff` working.
- **See:** [events.md](../systems/events.md#7-turned-off-events), [settings.md](../tabs/settings.md#events)

## 070: The choice of runs narrows what is told, too

- **Date:** 2027-01-01
- **Situation:** Actions listed and told every run of the chosen repos, whoever started it. The choices of issues and pull requests change only their lists.
- **Decision:** With Mine chosen, a run of someone else is not listed, not told, not in the notch and not in Assigned to me. All stays the default. A run is the user's when they
  started it, by a push or by hand, also when someone else runs it again.
- **Reason:** The user does not want to be told of the work of others, and a count of what waits that holds runs that are not listed would be confusing. Issues and pull requests are
  told only when they concern the user, so their choices need not narrow anything.
- **See:** [github.md](../tabs/github.md#rules)

## 071: One screen for what is dropped, with only the tabs in use

- **Date:** 2027-01-02
- **Situation:** What is carried onto the island could go on the shelf or into a note, and now also to a device by Tailscale. Later the user can turn tabs off.
- **Decision:** One screen, the same for Shelf, Notes and Tailscale, with a target for each of them that is in use. One that is off has none, and the others take its room. An
  island that was left on Notes or on Taildrop takes the file there, without the screen.
- **Reason:** What is dropped goes to one of several places, not to one tab, so the choice belongs to none of them. A target of a tab that the user does not use would only be in the way.
- **See:** [tailscale.md](../tabs/tailscale.md#dropping)
