# Tasks

Open work, grouped by area, in the order it is planned. The speed work on the foundation and the language support
are done; see [performance.md](performance.md) and [language.md](../systems/language.md). A finished item is removed from here and recorded in
[progress.md](progress.md).

## Tabs

- [ ] The other tabs, one by one; Home, Music, Calendar, Timer, Notes, Clipboard, Shelf, Weather, System, Claude Code, GitHub, Sound, Tools, Search and Tailscale are done. For each: everything open is discussed with the user, its document in
  [`docs/tabs/`](../tabs/) is updated, then it is written.
- [ ] Claude Code: use what is not tried yet in the real app (the capsule when the work is done, Start, Resume, Copy, VS Code). Draw in Figma: the
  question's capsule, the output of a command, Details on a session's row. See [claude-code.md](../tabs/claude-code.md#to-try).
- [ ] GitHub: use what is not tried yet with a real account and with the repos on the computer ([list](../tabs/github.md#to-try)). Its sizes as variables in Figma, and the screens that are
  [not drawn](../tabs/github.md#not-in-figma).
- [ ] System: use what is not tried yet ([list](../tabs/system.md#to-try)), and draw what is [not in Figma](../tabs/system.md#not-in-figma).
- [ ] The motion of the built tabs, gone over one by one with the user: what is only in the code is drawn in Figma, what is only in Figma is written, and what
  is in neither is talked over first. Home, Music, Calendar, Timer, Notes, Clipboard, Shelf, Weather, System, Claude Code, GitHub, Sound, Search, Tools and Tailscale are done. Left:
  changing tabs in the open island.
- [ ] Home: its sizes as variables in Figma.
- [ ] Calendar: when the website is up, apply to Google for one shared project
  ([decision 061](decisions.md#061-one-google-project-for-everybody-is-applied-for)). Draw the steps to a Google project in Figma, and add its sizes as variables. See [calendar.md](../tabs/calendar.md#known-gaps).
- [ ] Music: see whether Liked Songs can be played as a whole, with an account that has some, and measure the bars in the notch. See [music.md](../tabs/music.md#known-gaps).
- [ ] YouTube Music in the Music tab: written, with its motion. Use it with a real account (its playlists, the heart, Liked Songs, hours of
  playing), and look at the motion there. See [music.md](../tabs/music.md#tried).
- [ ] Music: try the volume inside Spotify and YouTube Music with real accounts (issue #4), and see whether the queue of Spotify fills up when
  only three songs come at first.
  See [music.md](../tabs/music.md#the-volume).
- [ ] Timer: draw in Figma what was added while writing it (the chips under the mode picker, the break-finished capsule),
  and add its sizes as variables. Try in the installed app whether a notification of Windows stays silent in a round, and whether the music stops for a break and goes on.
- [ ] Network (issue #1): drawn in Figma. Go over the screens with the user, then take the decisions about the code. See [network.md](../tabs/network.md#open-questions).
- [ ] Sound: use what is not tried yet ([list](../tabs/sound.md#to-try)), and add its sizes as variables in Figma.
- [ ] Tools: use what is not tried yet ([list](../tabs/tools.md#to-try)), draw what is
  [not in Figma](../tabs/tools.md#not-in-figma), and add its sizes as variables there.
- [ ] Tailscale: use it in the real app ([list](../tabs/tailscale.md#to-try)), draw what is [not in Figma](../tabs/tailscale.md#not-in-figma), and add its sizes as variables there.
- [ ] Search: its sizes as variables in Figma.
- [ ] Shelf: its sizes as variables in Figma.
- [ ] Weather: its sizes as variables in Figma.

## Foundation

- [ ] More than one monitor: try plugging one in and out, and changing the main one, while the island runs. With the Settings tab, choose the monitor of the
  island, or several ([decision 057](decisions.md#057-the-island-is-on-the-main-monitor-until-the-settings-tab)).
- [ ] On 2026-12-24 the island was gone after the computer had slept: its window was there and in front, but nothing was drawn. A restart brought it
  back. The same was seen when WebView2's main process ends, and the app now starts itself again then ([tray.md](../systems/tray.md#when-webview2-itself-ends)).
  Whether that was the cause is not known: if it happens again, look whether the processes of WebView2 are still there before restarting.

- [ ] Events of the window in front ([events.md](../systems/events.md#the-window-in-front)): try in the installed app with a song and a video in the browser, Spotify, a page of GitHub, and a
  permission of Claude Code in the terminal and in VS Code.

## System tray

- [ ] The icon's menu (issue #10): the menu, the icon, the motion and the question before quitting are written. Left:
  [what is still to try by hand](../systems/tray.md#to-try-by-hand). See [tray.md](../systems/tray.md#status). Its update row waits for releases (issue #9), its row Settings for the Settings tab.

## The new name

- [ ] When everyone has moved, take out `old_name.rs`, the old marks in `git.rs` and `notes_sync.rs`, and the step in `hooks.nsh`.

## Installer

- [ ] The setup that looks like the island: drawn in Figma. Decide what draws it and the other open questions, then write it. See
  [installer.md](../systems/installer.md#open-questions).

## Later

- [ ] With the Settings tab: the choice of Show, Only missed or Off for each event ([decision 069](decisions.md#069-each-event-shows-goes-to-the-missed-list-or-is-off)).
- [ ] A home page the user can arrange, from the small cards drawn in Figma.
- [ ] The user documents in [`docs/user/`](../user/): written when the app is finished or close to it.
