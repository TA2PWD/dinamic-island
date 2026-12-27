# Music

Music is the open island's player. It shows the playing song in large. Three views open in its place, with the player bar
under them: the song's lyrics, the queue, and the pinned playlists.

## Purpose

- Control the playing song without leaving what you are doing: play, pause, skip, seek, shuffle, repeat.
- Follow the lyrics as the song plays.
- See what comes next, and start a pinned playlist with one click.

## Status

Built, and used with Spotify, a connected account and a browser on Windows 11.

[YouTube Music](#youtube-music) is planned and drawn, and waits for the user's approval of the screens. None of it is built.

## Figma

- **Page:** Music, `27:703`.
- **Tab icon:** a note; it fills when selected. See the Tab icons page (`135:1670`), number 2.
- **Accent colour:** `color/accent/music` (`--color-accent-music` in [`dark.css`](../../src/assets/theme/themes/dark.css)).
  It colours the played part of the progress bar, the shuffle button when it is on, and the playing
  playlist's name.

## Screens

The tab shows the song in large, or a view on top, the progress bar, then the player bar. The height
never changes, in any scene or state.

### The song in large

The view the tab starts with, `Now Playing` in Figma. On the left a large cover; on the right the title, the artist, the
progress bar with the time played and the length, and the buttons. There is no player bar, so the song shows once.

| Playing | Cover | Buttons | Views |
|---|---|---|---|
| Spotify, or the last played song | Square | Shuffle, previous, play, next, repeat, and the heart | Lyrics, queue, playlists |
| A song of another player | Square | Previous, 10 s back, play, 10 s forward, next | Lyrics, playlists |
| A video | Wide, 16:9; the title takes up to two lines | The same | Playlists |

The lyrics button is dimmed when the song has none, and says why under the pointer.

### Player bar

Only while a view is open. From left to right: the cover, the song's title and artist, the heart, shuffle, previous, play or pause,
next, repeat, the time as `1:32 / 3:58`, and three view buttons: lyrics, queue and playlists. The selected
view's button has a filled circle behind it, which slides to another one. Shuffle shows a dot under it when it is on.

### The three views

**Only the user opens a view.** Its button opens it, another one's button changes it, and a second click on its own button
goes back to the song in large. The choice stays when the song changes, when a playlist starts, and while the island is
closed, until the app ends. A view comes in from the side its button is on, in 220 ms; the progress bar and the player
bar stay. Between the song in large and an open view the cover shrinks into its place in the
player bar, or grows out of it, in 450 ms with the spring of the island's opening. The title, the artist, the progress bar
and the buttons glide along; only the view, the times, the heart and the bar's background fade.

When the open view has nothing to show for a song (no lyrics, or the queue of another player), the song shows in large, and
the view comes back with the next song that has it. While lyrics are looked for, the tab stays as it was, so that it does
not change twice.

### Lyrics

- Four lines: the line before, the playing line, the next line and the one after it.
- The playing line is the largest; the next line is a step smaller; the other two are dim.
- The lines are one strip. When the next line begins, the strip moves up in 450 ms, the new line grows and lights up, and
  the old one shrinks and dims. The curve is the spring of the island's opening.
- The wheel goes through the lyrics freely. The playing line stays lit, the strip stays where it was left, and a small
  button at the bottom right goes back to the playing line. So do a click on a line and another song.
- The glow behind the content is the cover, very blurred. It fills the right side, fades towards the left, and wanders
  slowly. Its light is limited, so that the words can be read on a white cover too.

### Queue

- A header: "Queue", then the playlist the songs come from.
- The next six songs in two columns of three. Each row is a song row: the cover, the title, the artist
  and the length.
- When the next song starts, its row slides up and out, the others move up, and the last one comes from below. Another
  list comes in one row after the other.

### Playlists

- The six pinned playlists in one row. Each card has a large cover, the name and the number of songs.
- A click on the playing one pauses it and lets it go on; it never starts again from its beginning.
- The playing playlist's name is in the accent colour, and its cover has a small playing badge.

### With the pointer

Everything is one click or the wheel.

| Interaction | Result |
|---|---|
| Click a lyric line | The song jumps to that line. Hovering a line shows its time next to it |
| Click a playlist | It plays at once. The playing one is paused, or goes on |
| Turn the wheel over the lyrics | The strip moves; the button at the bottom right goes back to the playing line |
| Hover a playlist | A play button shows over its cover, a pause button over the playing one |
| Click the heart | The song is added to Liked Songs and the heart fills; a second click removes it |
| Click the progress bar | The bar thickens, shows a knob, and the song jumps to that point |
| Turn the wheel over the player bar, or anywhere on the song in large | The player's own volume changes in steps of 5 %, and shows in place of the time |
| Move the pointer onto the song in large, or onto the area above the player bar | The settings button shows at the top right |
| Click 10 s back or forward | The song jumps, but not past its beginning or end |
| Click the button of the open view | The song shows in large again |
| Click a song in the queue | Nothing: Spotify's API cannot jump to a song in the queue |

### Special states

| State | What shows |
|---|---|
| Long lyric line | It wraps onto two lines, in the same place whether it is large or small |
| Instrumental section | Three dots are a line of their own: small and dim while they wait, large and filling one by one while they play, then small above, like a sung line |
| No lyrics found, or they are turned off | The song in large; if the lyrics were open, also why there are none |
| The lyrics service did not answer | The same, saying so. They are asked for again when the tab is opened |
| A video in a browser | The song in large, with a wide cover and the channel. When lyrics are found for it, such as for a clip, it is shown as a song |
| The player does not allow an action | Its button is dimmed and stays in its place, such as shuffle in a browser |
| Another player than Spotify is playing | The heart and the queue button are hidden |
| Nothing playing | The last played song waits, marked "Last played": in large, or in the player bar under an open view. Its buttons are dimmed: its player is closed |
| Spotify not connected | A connect message replaces the queue and the playlists, and the heart is hidden |
| Glow turned off | The background stays flat |

The connect message says the user's playlists will show here, and that the controls and lyrics work
without connecting an account. Under it is a "Connect Spotify" button.

### Settings and Spotify

The settings button opens the settings; the back button returns to the player.

| Screen | What shows |
|---|---|
| Settings | Two switches, the Spotify row and the Playlists row; see [Settings](#settings) |
| Connecting Spotify | Three steps: create an app on Spotify's developer page (Open page), add the redirect address to it (Copy), paste the client ID. Then Connect. It says that Premium is needed, and that the ID and the permission stay on this computer |
| Choosing playlists | The chosen playlists on top, at most six, and the user's others below. A click removes or adds one, dragging changes the order. Liked Songs can be removed too. With six chosen, adding is dimmed. A choice takes effect at once |

## Parts

| Component in Figma | In the code |
|---|---|
| `Now Playing` | [`NowPlaying.tsx`](../../src/tabs/music/NowPlaying.tsx) |
| `Player Bar` | [`PlayerBar.tsx`](../../src/tabs/music/PlayerBar.tsx) |
| `Player Controls`, the heart, the buttons of the views | [`controls.tsx`](../../src/tabs/music/controls.tsx) |
| Which view shows, and the 10 s jump | [`views.ts`](../../src/tabs/music/views.ts). Pure |
| `Progress Bar` | [`Progress.tsx`](../../src/music/Progress.tsx), shared with the home page |
| `Lyrics` | [`LyricsView.tsx`](../../src/tabs/music/LyricsView.tsx) |
| `Playlist Card`, `Song Row` | [`SpotifyViews.tsx`](../../src/tabs/music/SpotifyViews.tsx) |
| `Glow` | [`MusicPanel.tsx`](../../src/tabs/music/MusicPanel.tsx), with the three views |
| The cover and the rest gliding between the two | [`useGlide.ts`](../../src/tabs/music/useGlide.ts) |
| The queue's movement | [`useMoves.ts`](../../src/tabs/music/useMoves.ts) |
| The settings, connecting | [`MusicSettings.tsx`](../../src/tabs/music/MusicSettings.tsx) |
| Choosing playlists | [`Choose.tsx`](../../src/tabs/music/Choose.tsx) |

Outside the tab, in [`src/music/`](../../src/music/), because the closed island uses them too:

| File | Role |
|---|---|
| `state.ts` | What is playing, its position, the rows of the lyrics, how much a cover is dimmed. Pure |
| `spotify.ts` | What Spotify tells. Pure |
| `store.ts` | Both as they are now; the cover, the pictures, the lyrics and the volume from Rust |
| `Progress.tsx` | The progress bar |
| `Live.tsx` | The cover, the cover with its ring, and the moving bars |

In Rust: [`music.rs`](../../src-tauri/src/music.rs) (the players), [`lyrics.rs`](../../src-tauri/src/lyrics.rs),
[`spotify.rs`](../../src-tauri/src/spotify.rs), and `Media`, `turn_volume`, `request` and the secrets in
[`win32.rs`](../../src-tauri/src/win32.rs).

## Data

| Shows | Comes from |
|---|---|
| The playing song: title, artist, album, cover, length, position | The media session of Windows |
| Play state, shuffle, repeat, and what the player allows | The media session of Windows |
| Volume | The player's own volume in the Windows mixer. For a browser it is that of the whole browser |
| Lyrics with the time of each line | [LRCLIB](https://lrclib.net) |
| The next six songs and their playlist | Spotify |
| The playlists: cover, name, number of songs | Spotify |
| Whether the song is in Liked Songs | Spotify |
| The last played song | Kept by the island |

### The player

- Windows tells of every change; nothing is polled.
- With several players, the one that began to play last is shown. When it stops while another plays, that one is shown.
- **Music or a video.** What a player marks as a video is one. A browser marks everything alike, so there it is music
  when it has an album or a square cover: a recording on YouTube Music has no album, but its cover came as 120×120, while clips, videos
  and ads came as 150×84. This decides over the capsule, the trace and the wide cover, not over the lyrics. Measured in WebView2,
  which is Edge's engine; Firefox was not.
- A position told anew changes the counted one only when they differ by more than 0.7 s.
- The position is counted on from the last one the player told, and drawn only while it can be seen.
- The glow is made from the cover on the computer, once for each cover: a small blurred copy, drawn large. Without a
  cover it is the accent colour.

### The lyrics

- They are looked for whatever plays, a video too.
- LRCLIB needs no key. The title, artist, album and length are sent to it, one request at a time, without a name for the
  app.
- Found lyrics are kept on disk, so a song is asked for once.
- When the exact song is not found, LRCLIB is searched by the title without its additions and the first artist. A find
  counts only if its length is within 3 s of the song's. A title like "Artist - Title", as clips and files without details have,
  is then searched for as it is written.
- "Not found" is asked again after a week. The 1000 newest files are kept.
- They are looked for only while the tab can be seen.
- Lyrics without times count as not found: following the song and jumping to a line need them.
- A failed connection is not the same as "not found": it is tried again, and nothing is kept.
- With the switch off, nothing is sent.

### Spotify

- **The client ID.** Each user registers an app of their own on Spotify's developer page and enters its client ID; see
  [decision 035](../planning/decisions.md#035-each-user-brings-their-own-spotify-app). Spotify asks its owner for Premium.
- **Signing in** happens on Spotify's page in the browser, with PKCE, so there is no secret. The answer comes to a
  temporary address on `127.0.0.1`, which only this computer can reach and which closes after the sign-in. The address
  registered is `http://127.0.0.1:8000/callback`; Spotify allows any port with it.
- **The permission** (refresh token) is in Windows Credential Manager. Disconnecting deletes it. When Spotify sends a new
  one, it replaces the old one, which stops working.
- **It ends after 6 months**, whatever the island does. Then Connect again shows in place of the account.
- **The queue** is read when the tab opens and when the song changes, only while the tab can be seen. If the new song was
  among the next ones, the rows move up at once, before Spotify answers; Rust keeps three songs more than are shown for
  this. The queue shows as soon as it comes, and the heart and the playlist's name after it. Spotify may learn of a song
  later than Windows, and is asked again after 0.3, 0.6, 1.2 and 2 s.
- **Playing a playlist** through the API needs Premium. Without it, the playlist opens in the Spotify app.
- **Liked Songs** has no documented address for playing. The island tries `spotify:user:<id>:collection`; if Spotify
  refuses it, the first 50 songs play one by one. Spotify does not say then where they come from, so the island remembers.
- **Pictures** come through Rust, only from Spotify's own hosts; the web side has no way to the internet.
- **When Spotify asks for a rest** (429), nothing is asked until the time it gives is over.
- **The playlists.** The API does not tell which ones are pinned in Spotify. At first they are Liked Songs and the first
  five of the user's playlists.

## YouTube Music

**Planned, not built.** The island plays YouTube Music itself: it opens music.youtube.com in a hidden window of its own (WebView2,
which the island already runs on). No browser, other app, extension or Google project is needed
([decision 048](../planning/decisions.md#048-the-island-plays-youtube-music-itself)). Each screen is drawn once on
the Music page: what both services share is in "Settings and connecting" (`283:1932`) and "Special states" (`31:2016`), and only what
YouTube Music does in its own way is in the "YouTube Music" section (`399:2410`). So Figma's settings and its "not connected" screen
already show both services, ahead of the code.

### When the player is open

The player costs about 450 MB while it is open and nothing while it is closed, so it is open only when it is needed.

| What happens | The player |
|---|---|
| A YouTube Music playlist is clicked in the island | Opens, and plays after about 2 s |
| The song is paused | Stays for 5 minutes, then closes. The trace of the paused song leaves the notch at the same time |
| Play is pressed after that | Opens again, and goes on with the same song from the same second |
| Music starts in another player, such as Spotify | Closes at once. A video in a browser does not close it |
| Spotify plays, or YouTube Music is open in the browser | Never opens. A song in the browser has the controls and the lyrics, without the heart and the queue |
| The playlists are looked at | Stays closed: their names and pictures are kept on the disk |
| The user signs in, or the kept playlists are read again | Opens for a short time |

### What is different from Spotify

| Part | With YouTube Music |
|---|---|
| Queue | A click on a song plays it. The row under the pointer is lit, and a play icon shows over its cover |
| Shuffle | Mixes the queue once. It has no state, so it is never coloured |
| Advertisement | Without Premium, YouTube plays them. The tab says "Ad" and which song comes next; only pause works, and Next once YouTube lets it be skipped. The island never blocks or skips one by itself, and an ad makes no capsule and is not kept as the last song |
| Signing in | Google's page in a window of its own. No client ID and no steps |

### Which playlists show

- The playlists view follows the service that plays. When nothing plays, it stays with the one that played last; right after
  signing in it shows the new one.
- With both connected, a button beside the settings button, only under the pointer, opens the playlists of the other service.
  Without it, those of YouTube Music could not be reached while Spotify plays. The view follows the player again when a song starts.
- Each service has its own choice of six. It is opened from the service's row in the settings, which takes the place of the
  Playlists row.
- With neither connected, the message offers both.

### Special states

| State | What shows |
|---|---|
| A playlist is starting | Its name in the accent colour, its cover and "Starting" in the player bar; the controls are dimmed |
| The player was closed after a pause | The song in large, marked "Paused". Play, lyrics, queue and playlists work, the rest is dimmed |
| The sign-in window is open | A message with Cancel, the same screen as while Spotify's page is open. Closing the window goes back to the screen before |
| Google ended the session | A message with "Sign in again" in place of the playlists |
| YouTube changed its page | What cannot be read is hidden, such as the heart; playing and the controls come from Windows and stay |

### Safety

- The page gets none of the island's commands: the hidden window has no permission in `capabilities/`.
- The island runs its script on music.youtube.com alone, never on Google's sign-in page, and does not read the password.
- The session is kept by WebView2 in a folder of its own in the app's local data, not in Windows Credential Manager: the page
  needs its cookies. Signing out deletes the folder.

### Tried before the plan

On 2026-12-28, with a small app outside the repository:

- Playing in a hidden window, without a click; Windows shows its media session, with play, next, previous and seeking.
- Reading a queue of 50 songs and whether the song is liked.
- 449 to 461 MB while open. Three seconds after closing, no process was left; it played again after 2.1 s.
- Signing in with a real account. The session was still there after closing and opening, and the playlists and the liked songs came.

- YouTube Music's page tells no album, signed out. The cover of a recording is square, that of an ad wide.

Not tried yet: liking a song, playing one of the user's own playlists, going on from the same second, and skipping an ad.

## Actions

- Play, pause, previous, next, shuffle, repeat.
- Jump to a point: by the progress bar, by a lyric line, or by 10 s.
- Change the volume with the wheel.
- Play a pinned playlist.
- Add the playing song to Liked Songs, or remove it.
- Choose the playlists and their order.
- Connect and disconnect a Spotify account.

## Events

Two events, drawn on the Closed island page (`0:1`), in the Music group. Both leave a trace in the notch;
see [events.md](../systems/events.md) for how events and traces work.

| Event | Capsule | Time on screen | Trace in the notch |
|---|---|---|---|
| Music started | The cover with a progress ring, the title, the artist and moving bars in the accent colour | 4 s | A small cover, the time and the moving bars |
| Music paused | The cover with its ring, the title, "Paused" and a pause icon | 2 s | A small cover, the time and a pause icon |

- When the song changes, the "Music started" capsule shows again. When songs are skipped quickly, only the last one shows.
- A change is told once it has lasted 0.7 s, so the short pause some players make between two songs is not told.
- Nothing is told while the island is open, nor of what already played when the island started.
- The trace of a paused song goes after 5 minutes.
- Only music apps make a capsule and a trace. A video in a browser shows in the tab alone.
- They are not kept in the missed list, and do not show in quiet hours.
- The trace comes after every other trace and before the temperature.

## Settings

Inside the tab, behind the settings button:

| Setting | At first |
|---|---|
| Get lyrics from the internet; the row says what is sent to LRCLIB, and that this holds for videos too | On |
| Glow | On |
| Spotify: the account, and Connect, Connect again or Disconnect | Not connected |
| Playlists: opens the choice; only while connected | Liked Songs and the first five |

They are kept in `music.json`, the client ID and the chosen playlists in `spotify.json`, both in the app's local data
folder. The permission is in neither.

## Testing

- `music.rs`: which player is shown, music or video, the size of a cover, whose sound it is, what is told and when, the position, the last song.
- `lyrics.rs`: reading the times, what is sent, the artist in a title, the length, what is kept.
- `spotify.rs`: the sign-in address and its answer, reading Spotify's answers, the device, the chosen playlists, the secret.
- `music.test.ts`: the position, the lines and silences, the trace, how much a cover is dimmed. `queue.test.ts`: the two events.
- `views.test.ts`: which views are offered, when the song shows in large, the 10 s jump.
- By hand, with the real players and services: `cargo test --lib -- --ignored`.

## Known gaps

- YouTube Music has no official interface for this. A change of its page can break the heart, the queue and the playlists, and Google
  can close its sign-in to windows inside apps.
- Whether Liked Songs can be played as a whole is not known yet: the account it was tried with has none. With none,
  a click on it opens Liked Songs in the Spotify app.
- While the first 50 of Liked Songs play one by one, a song started in Spotify by itself still marks Liked Songs.
- What the moving bars cost is known only roughly: about 70 ms of processor time a second in 20 s during part of which the
  island was the thin line. As the thin line it costs nothing.
- A silence between two lines that LRCLIB does not mark shows the last line until the next one.
- The volume of a player that Windows cannot match to a program, and of one that is silent, cannot be turned.
- Playing a song from the queue: Spotify's API cannot.
