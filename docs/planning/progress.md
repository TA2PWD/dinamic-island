# Progress

What was done, newest first. One heading per date, a short line for each thing done. Open work is in
[tasks.md](tasks.md); the reasons behind larger choices are in [decisions.md](decisions.md).

## 2027-01-02

- The motion of the Tailscale tab, chosen by the user, drawn in Figma (ten scenes with their timings) and written ([tailscale.md](../tabs/tailscale.md#motion)). The scenes of the
  Shelf show all three targets now. Looked at frame by frame in a browser with made-up data; not tried in the real app yet.
- The Tailscale tab, planned with the user, drawn and written: the devices and their map, the exit node, Taildrop, Serve and Funnel, switching tailnet, and four
  events ([tailscale.md](../tabs/tailscale.md)). What is dropped on the island can go to a device too
  ([071](decisions.md#071-one-screen-for-what-is-dropped-with-only-the-tabs-in-use)), and so can things on the shelf. Looked at in a browser with made-up data; not tried in the real app yet.
- The rest of the motion of the Sound tab, chosen by the user, drawn in Figma (twelve more scenes with their timings) and written: a device card that opens into
  its list, an app's row that grows into its details, another device in use, a volume that changes elsewhere ([sound.md](../tabs/sound.md#motion)). A muted app is
  grey in its details too. Looked at frame by frame in a browser with made-up data; not tried in the installed app yet.

## 2027-01-01

- GitHub: Account chooses which runs are listed, Mine or All, and the events, the notch and Assigned to me follow it
  ([070](decisions.md#070-the-choice-of-runs-narrows-what-is-told-too)). PRs can also list those related to the user. An empty list that leaves some out has the button Show all, and a run
  says who started it when it was not the user ([github.md](../tabs/github.md)). Drawn first, tried in a browser with made-up data and its questions with a real account.
  The motion of Show all and of a choice in Account was chosen by the user, drawn (two more scenes with their timings) and written ([github.md](../tabs/github.md#motion)); looked at frame
  by frame in a browser. None of it was tried in the installed app yet.
- The Prototype page is no longer in Figma; the user deleted it.
- Events that the user already sees are not told: those of the window in front and of the tab on show; going to the window takes back what was told. Resting on a capsule with buttons opens the
  island too, but not on the buttons. Several of a kind are one capsule. An event can also go only to the missed list
  ([events.md](../systems/events.md), [068](decisions.md#068-what-the-user-already-sees-is-not-told), [069](decisions.md#069-each-event-shows-goes-to-the-missed-list-or-is-off)).
  The note and the joined capsule are on the Closed island page in Figma. The pointer was tried in a browser; the windows in front have tests, but were not tried in the installed app yet.
- The rest of the motion of the Tools tab, chosen by the user, drawn in Figma (nine more scenes with their timings) and written: the list of types, JSON folding into one line, the
  matches of a pattern, the time now, the choices of Generate, saving a QR code ([tools.md](../tabs/tools.md#motion)). Looked at frame by frame in a browser; not tried in the installed
  app yet.
- `Digits` no longer jumps to the side for a moment when its number changes for the first time after a row with it has slid in ([ui.md](../systems/ui.md)).
- The motion of the Claude Code tab, chosen by the user, drawn in Figma (eighteen scenes with their timings) and written ([claude-code.md](../tabs/claude-code.md#motion)). Looked at
  frame by frame in a browser with made-up sessions; not tried in the installed app yet. What it shares with the GitHub tab moved to `src/ui/` ([ui.md](../systems/ui.md)).
- The rest of the motion of the Search tab, chosen by the user, drawn in Figma (nine more scenes with their timings) and written: what is done and opened, the question before
  shutting down, the shortcut screen, the arrow keys ([search.md](../tabs/search.md#motion)). Looked at frame by frame in a browser with made-up data; not tried in the installed app yet.
- The Parts section of the GitHub page in Figma has its components, seventeen of them, and the scenes are built from them ([github.md](../tabs/github.md#parts)).
- The motion of the GitHub tab, chosen by the user, drawn in Figma (sixteen scenes with their timings) and written ([github.md](../tabs/github.md#motion)). Looked at frame by frame
  in a browser with made-up data; not tried in the installed app yet. What it shares with the System tab moved to `src/ui/` ([ui.md](../systems/ui.md)).
- The Disk screen no longer waits for a scan after every start: what the last one found is kept in `space.json`, shown at once and looked for anew behind it
  ([system.md](../tabs/system.md#what-can-be-deleted)). On this computer a scan takes 7 to 10 s. Not tried in the installed app yet.
- The motion of the System tab, chosen by the user, drawn in Figma (sixteen scenes with their timings) and written ([system.md](../tabs/system.md#motion)). Looked at frame by frame
  in a browser with made-up data; not tried in the installed app yet.
- The line of the Disk screen that says how much more is used this month took a style of the Notes tab with the same name, which put it over the free space; it is called `growth` now.
- The motion of the Weather tab, chosen by the user, drawn in Figma (sixteen scenes with their timings) and written ([weather.md](../tabs/weather.md#motion)). Looked at frame by frame
  in a browser with made-up weather; not tried in the installed app yet.
- The motion of the Shelf tab, chosen by the user, drawn in Figma (sixteen scenes with their timings) and written ([shelf.md](../tabs/shelf.md#motion)). Looked at frame by frame
  in a browser with sample things; not tried in the installed app yet.
- The motion of the Clipboard tab, chosen by the user, drawn in Figma (twenty scenes with their timings) and written ([clipboard.md](../tabs/clipboard.md#motion)). Looked at frame by frame
  in a browser with sample copies; not tried in the installed app yet.
- Copies can be kept for 3, 6 or 12 hours, 1 day or 3 days, and for 1 day at first. A longer time that was chosen before still holds until another is chosen.
- The search fields of the Clipboard and Weather tabs took styles of the Search tab with the same name, which put their icon at the top in the middle; that one is called `search-tab` now.
- The motion of the Notes tab, chosen by the user, drawn in Figma (eighteen scenes with their timings) and written ([notes.md](../tabs/notes.md#motion)). Looked at frame by frame
  in a browser with sample notes; not tried in the installed app yet. The ring of a tag's colour is as drawn now, without a tick in it.
- The right side of the account screen of Notes was pushed out of the window by a style of the island at the side with the same name; that one is called `side-island` now.
- Notes with a time show in the Calendar tab from the start once an account is connected. Where the switch was off already, it stays off.

## 2026-12-31

- The motion of the Timer tab, chosen by the user, drawn in Figma (eighteen scenes with their timings) and written ([timer.md](../tabs/timer.md#motion)). A settings screen, also drawn
  first: silence Windows and the island in a focus round, pause the music in a break, start the break and the next round by themselves, tell when a minute is left
  ([timer.md](../tabs/timer.md#the-settings-screen), [decision 067](decisions.md#067-do-not-disturb-is-turned-on-through-an-undocumented-part-of-windows)). Three new capsules. Looked at frame by frame in a
  browser with made-up timers; do-not-disturb was turned on and off on this computer. Not tried in the installed app yet.
- The motion of the Calendar tab, chosen by the user, drawn in Figma (eleven scenes with their timings) and written ([calendar.md](../tabs/calendar.md#movement)). Looked at
  frame by frame in a browser with made-up events; not tried in the installed app yet.
- The motion of the Music tab is drawn in Figma, sixteen scenes with their timings ([music.md](../tabs/music.md#motion)). The motion of the volume's line was chosen by the user, drawn
  there and written; measured in a browser with a made-up volume.
- The queue of Spotify is read again when it comes short, as it does at times just after the music has begun ([music.md](../tabs/music.md#spotify)). Not tried with a real account yet.
- The motion of Home, chosen by the user and drawn in Figma: a new song, the rings that come and fill when the music stops, a new percentage, the
  digits of the large clock ([home.md](../tabs/home.md#motion)). What
  changed while the tab was hidden no longer moves when it is shown, here and in the Music tab. Measured in a browser with made-up songs and batteries.
- The app starts itself again when the main process of WebView2 ends. Until now the island's window stayed with nothing in it until the user restarted the app
  ([tray.md](../systems/tray.md#when-webview2-itself-ends), [decision 066](decisions.md#066-the-app-starts-itself-again-when-webview2-ends)). Tried in a copy of the app by ending that process.

## 2026-12-30

- The Search tab: apps, files, notes, copies, events and the settings of Windows from one field; sums, units and money; timers, notes and commands
  ([search.md](../tabs/search.md)). The names of the files are kept by the island itself ([decision 065](decisions.md#065-search-keeps-its-own-index-of-files)). The question before
  shutting down and the first reading were drawn first, and translation was dropped. Compared with Figma in a browser with made-up data, then tried by the user in the installed app.
- The Tools tab with its motion: a pasted text is recognised as JSON, a JWT, a link, a timestamp, Base64, URL-encoded text or plain text and shown by its tool; JSON is
  mended where nothing has to be guessed; patterns are tried in a worker; ids, passwords and keys are made; a link becomes a QR code ([tools.md](../tabs/tools.md)). Ten screens and the
  copied state of a row were drawn in Figma first. Tried in a copy of the app.
- The motion of the Sound tab and of the side island, chosen by the user and drawn in Figma first ([sound.md](../tabs/sound.md#motion), [island.md](../systems/island.md#animation)).
  The side island now also stands beside the open island, as it is drawn. Looked at frame by frame in a browser, then tried by the user in the installed app.

## 2026-12-29

- The Sound tab without its motion: the output device, the microphone and the volume of every app; switching devices, for everything or for one app; the microphone off in
  every app with `Ctrl+Alt+M`; other sounds lowered in a meeting; the microphone test; four events ([sound.md](../tabs/sound.md)). The side island is drawn for the first
  time, for the microphone ([island.md](../systems/island.md#the-side-island)). The capsule of loud headphones, the details of an app that uses the microphone and the choice of the microphone were
  drawn in Figma. Tried in a copy of the app.
- The System tab shows the load of the last minute the first time it opens too (issue #15). It was read only while the tab was seen, so the cards were
  empty at first; now it is read every 5 s in the background ([system.md](../tabs/system.md#how-often)).
- The app is called Knoll and has a new logo, in the app, its icons, the tray and the README ([decision 059](decisions.md#059-the-app-is-called-knoll)). The first start copies the settings, what the
  tabs keep and the sign-ins from the old name ([settings.md](../systems/settings.md#the-move-from-dinamic-island)), and the installer removes the old app. The user has installed it
  over the old app: the data was there, and starting with the computer and Claude Code name the new program.
  The repo is `TA2PWD/knoll` now, and the pages of the profile and the organisation have the new logo; GitHub leads the old address to the new one.
- A Google account is connected once, for Calendar and Notes together, and a later tab joins with a line in `google.rs` (issue #7,
  [decision 058](decisions.md#058-a-google-account-is-connected-once-for-everything)). The user has tried it with a personal account and one of
  a company: one sign-in was enough for both tabs, and adding the account of the notes again left the notes syncing. The first step of the setup, which now turns on both
  APIs, is not tried yet.
- The island goes back to the main monitor when Windows moves its window to another one. It was drawn on the laptop's screen but waited for the pointer on the
  external one, so it could not be opened ([window.md](../systems/window.md#placing-it)). Tried in a copy of the app by pushing its window to the other monitor;
  not yet by plugging a monitor in or out.

## 2026-12-28

- The System tab (issue #13) without the network, which becomes a tab of its own: the load, the apps with closing and force closing, the disk with freeing up space, four events,
  and the processor and memory in the notch ([system.md](../tabs/system.md)). The list of every process and the Recycle Bin in Free up space were drawn first; its motion was
  chosen by the user. Tried in a copy of the app.
- A button that answers a capsule puts it away at once. Later on a capsule of GitHub left it there until its time was up ([events.md](../systems/events.md)).
- The tray's menu asks before it closes the app, when a timer would not ring, a command or a clone would stop, or Claude Code waits for a permission. It was drawn anew
  first, and the user picked one of two options ([tray.md](../systems/tray.md#before-the-app-closes)). Its motion was chosen by the user as well. Tried in a copy of the app.
- The motion of the tray's menu, chosen by the user: it grows out of the icon and shrinks back into it, the lengths of Mute come one after the other, and the notch
  turns into its outline while the menu turns to glass ([tray.md](../systems/tray.md#motion)). Its timings are in Figma too. Approved by the user in the installed app.
- The menu of the tray icon (issue #10) as the user redrew it, in a window of its own that opens even while the island's page hangs, and the icon in its states
  ([tray.md](../systems/tray.md#the-menus-window)). Tried in a copy of the app, then by the user in the installed one.
- The Rust side of that menu: muting, hiding, starting with the computer, refreshing and restarting. A page of the island that hangs is noticed and drawn anew by itself ([tray.md](../systems/tray.md#a-stuck-page)). Tried in a copy of the app whose page was
  hung on purpose.
- The media panel of Windows calls the island's own YouTube Music "Dinamic Island" instead of "Unknown app" (issue #8). The island knows its player by
  that identity now, no longer by its title alone ([music.md](../tabs/music.md#how-it-works)). Seen in the panel by the user.
- Resting the pointer on a capsule without buttons opens the island, at the tab of its event (issue #6). One with buttons still waits for a press
  ([island.md](../systems/island.md#opening-and-closing)).
- The motion of the Music tab for YouTube Music, chosen by the user and shared with Spotify: the light while a playlist starts, the cover and the words
  giving way to the next, the services side by side, the screens, choosing playlists, the heart ([music.md](../tabs/music.md#motion)). Looked at frame by
  frame in a browser with made-up data; not in the app yet.
- The volume on the cover of the song in large (issue #4), the one of three options the user picked. It turns the volume inside Spotify and YouTube Music,
  not the one in Windows ([decision 052](decisions.md#052-the-volume-is-the-one-inside-the-player)). Looked at in a browser with made-up data; not in the app yet.
- A song of YouTube Music goes on again after its player closed: Play stayed dimmed, because Windows listed the closed player a moment longer.
- The example tab was removed (issue #5). How a tab is made is in [tab-framework.md](../systems/tab-framework.md#adding-a-tab).
- The GitHub tab, its second stage: the repos on the computer with how they stand, cloning, commits, branches, pulling and
  pushing, the commands of `package.json` with their output, and the event of one that breaks
  ([decision 053](decisions.md#053-the-repos-on-the-computer-are-worked-on-with-git-itself)). The screens that were missing were drawn first and approved; its motion and how often GitHub is
  asked for new commits were chosen by the user.
- The GitHub tab, its first stage: three ways of signing in, what waits for the user, Actions with the log of a broken run, issues, pull requests with
  merging, choosing repos, six events and the trace of a run ([decision 050](decisions.md#050-github-is-read-with-a-token-from-one-of-three-places)).
  Tried in the real app, signing in in all three ways by the user; [what is left to try](../tabs/github.md#to-try).
- YouTube Music in the Music tab: the hidden player that opens and closes by itself, signing in and out, the playlists, a queue whose songs can be
  clicked, the heart, shuffle and repeat, and the screens for both services ([music.md](../tabs/music.md#youtube-music)). Tried in the app signed out;
  the account and the motion come next.
- Lyrics for every player, not only for Spotify: YouTube Music in the browser, clips, and files without details
  ([decision 049](decisions.md#049-lyrics-are-looked-for-whatever-plays), issue #3). Songs of YouTube Music in the browser make a capsule too.
- YouTube Music planned with the user and drawn in Figma, joined with the screens of Spotify so that each is there once: the island plays it itself, in a hidden window that is open only
  while it is needed ([decision 048](decisions.md#048-the-island-plays-youtube-music-itself)). Tried outside the app first: the queue, the
  memory, and signing in with a real account.
- Notes, Clipboard and Shelf: a list that another program has locked at the start no longer costs the tab its files. The tab says so with a
  Refresh button, looks again whenever it opens, and keeps what is added meanwhile on the disk until the two can be joined
  ([decision 047](decisions.md#047-a-locked-list-is-looked-at-when-its-tab-opens)). The three share `List` in `files.rs` ([architecture.md](../systems/architecture.md#sealed-lists)).
- The Notes tab: a full Drive is told as such, and no longer holds up the notes that need no room there ([notes.md](../tabs/notes.md#data)).
  What its account screen shows when Drive is full, the Drive API is off or the permission ended is in Figma now, and the code follows
  it: the button moved to the top right, because it stuck out of the card.
- Motion for both, chosen by the user: the locked row and its Refresh button, the cards that come back one by one, and the warnings of the
  account. Motion is now talked over once the code of a screen matches its design (`CLAUDE.md`).
- The system tray's menu and the states of its icon drawn in Figma, with their document, [tray.md](../systems/tray.md). Not built yet.
- GitHub: the Issues list can also show the unassigned or all issues of the chosen repos, chosen in Account, and an unassigned one can be taken.
  Drawn first; reading tried with a real account.
- GitHub: the PRs list can also show the open pull requests of others in the chosen repos, chosen in Account.
- GitHub tried in the real app with a private repo. Corrected: a repo chosen during a reading told its old runs as new, a merged pull request still offered Merge
  and was told to the one who merged it, and long steps pushed their times out of sight.
- The setup and the removal of the app drawn in Figma as an island, on two new pages, with their document,
  [installer.md](../systems/installer.md). Not built yet.
- The history of the Claude Code tab: sessions are pinned, with a copy that outlives Claude Code's own cleaning, and deleted into the Recycle Bin with an undo
  ([decision 046](decisions.md#046-the-island-keeps-a-copy-of-pinned-sessions)). Drawn first and approved; tried in the real app with a made-up session.

## 2026-12-27

- The rest of the Claude Code tab, drawn first and approved: the open sessions with their detail, the background, the history, a new session, the
  reached limit, the last switches and the sound; capsules when the work is done, when a background command fails and for the limit, and a trace in the notch
  ([decision 045](decisions.md#045-the-sessions-of-claude-code-are-read-from-three-places)). Tried with a real session: the list, two
  background commands, the capsule of the one that failed, the history, and bringing the terminal forward.

## 2026-12-24

- The Claude Code tab begun: its hooks reach the island through a pipe, and a permission is allowed or denied from the capsule or the tab, for one time; the user has tried both.
  The tab adds the island to the settings of Claude Code and takes it out again, and shows the usage limit and the contexts
  ([decision 044](decisions.md#044-the-hooks-of-claude-code-call-the-app-through-a-pipe)).
- The Shelf tab: files, folders, pictures, links and texts dropped on the island, kept as copies and dragged out again, several at once,
  or as a zip ([decision 043](decisions.md#043-the-shelf-keeps-copies-of-its-own)). What is carried onto the island goes to the shelf or a new
  note. The user has tried it in the real app. The Notes tab got the motion it lacked: its folders, the change of view and what opens
  over a screen.
- The Notes tab: a note from one sentence with its time, repeat and tag, reminders with a snooze, tags that open as folders, files, and
  syncing with a "Notes" calendar and a Drive folder ([decision 042](decisions.md#042-the-notes-live-here-and-google-has-a-copy)).
  The user has connected a real account, and adding, changing and deleting notes reaches the calendar and Drive. The Clipboard tab makes a note of a
  copy, and files carried onto the island open it.
- The Clipboard tab: the history of copies, pins with names, the large preview, the search, text from images, and its
  settings ([decisions 040](decisions.md#040-the-copies-are-kept-sealed-on-the-disk) and
  [041](decisions.md#041-pasting-goes-through-the-clipboard-and-ctrlv)). The user has tried recording, pasting,
  dragging out and the shortcut in the real app. Tabs can have a shortcut of their own from now on, and a changed shortcut
  takes effect at once. After that: a copied picture file counts as an image, the name of a pinned copy is its card's title, and
  the cards, the preview and the screens move.
- The Music tab starts with the song in large, without a player bar; the lyrics, the queue and the playlists open in its
  place, and a second click on their button closes them. A video has a wide cover, and other players than Spotify have
  10 s back and forward in place of shuffle and repeat ([music.md](../tabs/music.md#the-song-in-large)).
- The Calendar tab: the month and the day, adding an event from a sentence, moving it by dragging, deleting with an undo, and a
  capsule before it starts, with Join. Events come from this computer and from Google accounts
  ([decisions 038](decisions.md#038-each-user-brings-their-own-google-project) and
  [039](decisions.md#039-the-calendar-is-read-whole-every-few-minutes)); how to connect is in [google.md](../user/google.md).
  Two real accounts, one of them of a company, have been connected and show together, and the user has added, changed and deleted events that reached Google. Home shows the next event and the week's events.
- The Home tab: the large clock with the week, the running timer, the weather card, the playing song with a bar in the
  cover's colour, and the batteries of the computer and its connected Bluetooth devices
  ([decision 037](decisions.md#037-the-batteries-of-devices-come-from-their-windows-properties)). Its cards, and the rows of
  the missed list, open their tabs.
- The Music tab: the player for every app that Windows knows of, lyrics that follow the song, two capsules and a trace in
  the notch, and Spotify's heart, queue and playlists ([decisions 034](decisions.md#034-the-music-comes-from-windows-the-lyrics-from-lrclib)
  and [035](decisions.md#035-each-user-brings-their-own-spotify-app)). After the user had
  tried it: lyrics as a strip that moves and can be browsed, the blurred cover as the glow, a view that only the user
  changes, a queue that moves up at once, and soft bars ([decision 036](decisions.md#036-what-moves-for-long-is-drawn-by-the-code-a-few-times-a-second)). How to connect is in [spotify.md](../user/spotify.md).
- The Weather tab: the user's location or up to two chosen places, today and seven days, the search, and capsules before rain,
  strong wind and frost ([decision 033](decisions.md#033-the-weather-its-services-and-the-location)). The temperature can
  stand in the notch. The card on Home is left for the Home tab.
- The Timer tab: timers, focus rounds with breaks, and a stopwatch, with their capsules, their ring in the notch and the
  quiet during focus ([decision 032](decisions.md#032-rust-keeps-the-timers)). It is the first real tab.
- A change in `settings.json` takes effect while the app runs, the language and the tray's menu included; only the
  shortcut still waits for the next start ([decision 030](decisions.md#030-the-settings-file-is-followed)).
- The clock of 12 hours designed in Figma, on the Closed island and Home pages, and the home page's clock drawn after
  it: the sign for the half of the day is small and in the secondary colour.
- A test finds interface text written in the code, and components that show a text without `useLanguage`
  (`components.test.ts`).
- The longest texts of both languages measured against the design, in Edge. The widest capsule is 277 px, in English,
  with 99 missed events; the widest in the design is 334. The widest notch is 172 px, and the tab titles stay
  inside the island.
- The interface is in Turkish and English from now on
  ([decision 031](decisions.md#031-the-interface-is-in-turkish-and-english)). The language support is done.

## 2026-12-23

### Foundation

Done after the first commit; the exact day of each is not recorded.

- The window loop moved into `window.rs`; rules split into tested files without Windows calls.
- Pointer hit-testing by the boxes the web side reports (`set_regions`), in place of one shape size.
  Clicks beside the island pass through to the app below; a drag arriving with a button held is ignored.
- Keyboard: the island takes it only when asked and gives it back to the previous window
  (`keyboard.rs`). A press on a text field takes it; Esc and Alt+F4 give it back.
- Shortcut: `Ctrl+Alt+Space` by default, from the settings, followed in every app (`shortcuts.rs`).
  Starting the app a second time opens the island.
- Settings file: `settings.json`, with defaults, backups, and broken files set aside (`settings.rs`).
- Events from the computer: battery low and critical, charging, internet lost and back, Caps Lock and
  Num Lock (`signals.rs`).
- Event system: the pure queue with rank, instant events, waiting and covering; traces in the notch;
  the missed list; quiet hours; turned-off events (`src/events/`).
- Open island: the icon tab bar with keyboard navigation, tabs kept with `Activity`, and `TabBoundary`
  around each tab.
- Design tokens from Figma in `tokens.css`; shared components `Button`, `ListRow` and `Icon` in `src/ui/`.
- Closed island: measured widths, the date formatted as in the design, the event capsule.
- The built app turns off the browser's own keys and menu.

### This session

- Rust's critical battery limit became a named constant, `CRITICAL_BATTERY`, the same as on the web side.
- The AltGr decision moved from `win32.rs` into `press` in `shortcuts.rs`, with a test.
- `README.md` and `CLAUDE.md` translated into English. `CLAUDE.md` cut down to an introduction, the
  general rules and a map of `docs/`.
- `docs/` created: its README, the eight system documents, the two design documents, and
  [decisions.md](decisions.md).
- Checked against Figma: icons use a 1.5 stroke on 16 px, and the text styles use only Regular and
  SemiBold. The older notes saying 1.4 and Medium were wrong.
- The theme moved into `src/assets/`: colours per theme, shared sizes and text styles, every timing in
  `motion.css`, the island's sizes in `island.ts`, and Geist as local font files in place of the
  `@fontsource-variable` packages. See [decision 017](decisions.md#017-the-theme-and-assets-in-one-folder).
- All 25 tab icons (normal and selected) and 17 small icons exported from Figma as SVG into
  `src/assets/icons/`, loaded with `vite-plugin-svgr`; `src/tabs/icons.tsx` removed. The `bolt` icon is
  now `charging`, as in Figma. A tab names its icon (`icon: "home"`) instead of passing a component.
- A root `assets/` folder for images and Figma exports the app does not use.
- Every style sheet moved into `src/assets/styles/`, loaded once from `main.tsx`: `styles.css` split into
  `base.css` and `island.css`, with `events.css`, `ui.css` and the tabs' style sheets beside them.
- [theme.md](../systems/theme.md) written.
- New Figma variables `size/tab/button`, `size/tab/bar-gap`, `size/panel/content-height`, `size/tip/*`,
  `size/notch/status-gap` and `size/border/focus`, bound on their components; the tab bar now has a
  fixed gap in place of space-between. `island.css` takes them from the theme and has no sizes of its own.
- New Figma variables `size/button/height`, `size/row/height`, `size/row/header-height`,
  `size/icon-tile/size` and `size/capsule/*` (medallion, paddings, button), bound on `Button`, `List Row`,
  `Icon Tile` and every capsule. No style sheet has a size of its own now. The capsule's padding was 1 px
  larger than Figma's on each side (5/17/7); it now follows Figma (4/16/6).
- The missed list drawn in Figma: the "Kaçırdıkların" scene on the Open island page, built from `Panel`,
  `Button` and `List Row`, its header bound to `size/row/header-height`.
- The missed list on the Prototype page: a "Kaçırılanlar" flow from the missed capsule, through the notch's
  trace, to the list.
- [tasks.md](tasks.md) written: making the foundation fast, language support, then the tabs; the user
  documents last.
- Timing marks on both sides, written only when `ISLAND_TRACE` names a file (`trace.rs`, `trace.ts`), and
  `scripts/measure.py`, which drives the real app and reads them.
- The first measurement, the baseline for the speed work, in [performance.md](performance.md).
- The window loop waits on a channel: a thread of its own sends a `Tick` every `POINTER_EVERY`, and a
  request for the keyboard wakes it at once instead of waiting for the next pointer check. The shortcut
  and Esc now show in about 27 ms instead of 45 and 50; see [performance.md](performance.md).
- The window loop sends `island://status` before it takes the focus: the shortcut shows in 14 ms instead
  of 26. Esc did not change; why is in [performance.md](performance.md).
- Esc closes the island on the web side at once (`releasing` in `useIsland.ts`): the shape is closed at
  3 ms instead of 14, the first frame at 18 ms instead of 24.
- The window loop reviewed part by part ([performance.md](performance.md)): the main monitor is read from
  Windows instead of through Tauri's main thread, the shortcut no longer waits for every window to be
  listed, the pointer is not read while the island is hidden, and trace details are made only while
  tracing is on.
- `scripts/measure.py` records the power source: on battery every step took about twice as long.
- Measured again plugged in: the shortcut and Esc change the shape in about 3 ms instead of 36 and 38,
  and show in about 21 ms instead of 45 and 50.
- The first frame looked into ([performance.md](performance.md)): the delay after a change is the browser
  starting to draw again, not the focus or the shadow; the animation itself runs at the full refresh. New
  frame marks in `trace.ts` and `scripts/measure.py`.
- The window loop learns of window changes from Windows (`win32::follow_windows`, `SetWinEventHook`) and
  lists the windows only then, or every 2 s; see [decision 019](decisions.md#019-windows-tells-the-loop-when-windows-change).
- The window events measured against the build before them with the new `scripts/measure_windows.py`
  ([performance.md](performance.md)): the island hides for a full-screen window in 26 ms instead of 139, and
  the Rust process uses 28 % less CPU at rest, but 2.4 times as much while the pointer moves.
- The hook no longer listens for "location changed", which the pointer sent at every move; the loop looks at
  the front window's size itself ([decision 020](decisions.md#020-the-loop-looks-at-the-front-window-itself)).
  While the pointer moves the Rust process uses 73 % less CPU, no more than at rest, and the island follows
  a full-screen window as fast as before.
- Start-up looked into ([performance.md](performance.md)): about 70 % of it is WebView2 making itself ready. The
  page asks for the status together with the settings, so the first drawing has the right shape: 448 ms
  instead of 476 over a maximised window. The first frame itself did not get faster.
- Only the front window hides the island in full screen, no longer one behind it
  ([decision 021](decisions.md#021-only-the-front-window-hides-the-island)).
- The window stays hidden until the web side has drawn once: it shows about 1 ms after the first frame
  instead of 105 ms before it ([performance.md](performance.md)).
- The island goes back on top when another always-on-top window covers it, 14 and 31 ms after one appeared in two
  tries (`on_top.rs`, [decision 022](decisions.md#022-the-island-goes-back-on-top-but-does-not-fight-for-it)).
- Giving the keyboard back checked on the real app: after Esc, the shortcut, Alt+F4 and a second start the
  previous window has it in 10 to 25 ms, and the next key typed arrives there. Three cases corrected: that window
  closed or minimised meanwhile, and Windows giving the focus to the island when a window closes
  ([decision 023](decisions.md#023-the-keyboard-never-stays-on-a-closed-island)).
- Windows tells of the battery and the connection instead of the island asking every 2 s
  ([decision 024](decisions.md#024-windows-tells-of-the-battery-and-the-connection)). Tried by unplugging and
  plugging in the charger twice and turning Wi-Fi off and on: every change was told.
- The rest of the speed work, measured in [performance.md](performance.md):
  - The pointer is checked more often near the island ([decision 025](decisions.md#025-the-pointer-is-checked-more-often-near-the-island)):
    seen after 6 ms instead of 27.
  - The pointer, a capsule or Esc no longer draw the tab bar and its icons again.
  - Boxes are sent only when they change, and the fonts are there before the first drawing.
  - Windows tells when the display changes.
  - Looked at and left as they are, with the reasons: [decision 026](decisions.md#026-speed-work-that-is-not-done).

### Language support

- i18next compared with a small module of our own, by bundle size and start-up time; our own was chosen
  ([decision 027](decisions.md#027-a-small-language-module-of-our-own)).
- The language module (`src/i18n/index.ts`) with Turkish and English texts. Every text of the web side moved there,
  plurals, the percent and short durations included ([decision 028](decisions.md#028-one-file-of-texts-per-language)).
  Tests check that every language has every text, plural form and value.
- The system document for language support, [language.md](../systems/language.md).
- The `language` setting: by default the island follows the display language of Windows, and is in English when it
  does not have that language ([decision 029](decisions.md#029-the-island-follows-the-language-of-windows)). The
  page's `lang` attribute follows it.
- Dates and times in the chosen language (`clock.ts`): the British order in English.
- A clock of 12 hours with the `hour12` setting; 24 stays the default.
- The tray's menu in the chosen language: Rust builds in the same files as the web side (`texts.rs`).

## 2026-12-22

First commit: "Initial commit: island window, open/close shell and project docs".

- A Tauri 2 app with one transparent, always-on-top window at the top centre of the main monitor.
- Hiding over full-screen windows and a thin line over maximised windows (`visibility.rs`).
- The closed island with the time and date; it opens when the pointer rests on it.
- The open island with two placeholder tabs, `today` and `example`.
- Tray icon with a Quit item; only one copy of the app runs.
- The first `CLAUDE.md` and `README.md`, in Turkish.
