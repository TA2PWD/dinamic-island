# Music

Music is the open island's player. The player bar always stays at the bottom; the area above it switches
between three views: the playing song's lyrics, the queue, and the pinned playlists.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- Control the playing song without leaving what you are doing: play, pause, skip, seek, shuffle, repeat.
- Follow the lyrics as the song plays.
- See what comes next, and start a pinned playlist with one click.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Music, `27:703`.
- **Tab icon:** a note; it fills when selected. See the Tab icons page (`135:1670`), number 2.
- **Accent colour:** `color/accent/music` (`--color-accent-music` in [`dark.css`](../../src/assets/theme/themes/dark.css)).
  It colours the played part of the progress bar, the shuffle button when it is on, and the playing
  playlist's name.

## Screens

Every scene keeps the same layout: the view on top, the progress bar, then the player bar. The height
never changes, in any scene or state.

### Player bar

From left to right: the cover, the song's title and artist, the heart, shuffle, previous, play or pause,
next, repeat, the time as `1:32 / 3:58`, and three view buttons: lyrics, queue and playlists. The selected
view's button has a filled circle behind it. Shuffle shows a dot under it when it is on.

### Lyrics

Shown first when the tab opens.

- Four lines: the line before, the playing line, the next line and the one after it.
- The playing line is the largest; the next line is a step smaller; the other two are dim.
- A glow sits behind the content. It takes its colour from the cover.

### Queue

- A header: "Queue", then the playlist the songs come from.
- The next six songs in two columns of three. Each row is a song row: the cover, the title, the artist
  and the length.

### Playlists

- The six pinned playlists in one row. Each card has a large cover, the name and the number of songs.
- The playing playlist's name is in the accent colour, and its cover has a small playing badge.

### With the pointer

Everything is one click or the wheel.

| Interaction | Result |
|---|---|
| Click a lyric line | The song jumps to that line. Hovering a line shows its time next to it |
| Click a playlist | It plays at once and the view returns to the lyrics. The playing playlist stays coloured |
| Hover a playlist | A play button shows over its cover |
| Click the heart | The song is added to the Liked Songs playlist; the heart fills |
| Click the progress bar | The bar thickens, shows a knob, and the song jumps to that point |
| Turn the wheel | The volume shows in place of the time |

### Special states

| State | What shows |
|---|---|
| Long lyric line | The playing line wraps onto two lines, and the bottom line hides to make room |
| Instrumental section | Three dots in place of the playing line fill one by one; they go when the lyrics start |
| No lyrics found | The queue opens by itself, and the lyrics button is dimmed |
| Nothing playing | The playlists open, and the last played song waits in the player bar |
| Spotify not connected | A connect message replaces the queue and the playlists, and the heart is hidden |
| Glow turned off | The background stays flat |

The connect message says the user's playlists will show here, and that the controls and lyrics work
without connecting an account. Under it is a "Connect Spotify" button.

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Player Bar` | Lyrics, queue or playlists selected |
| `Player Controls` | Playing; paused |
| `Progress Bar` | Normal; hovered |
| `Lyrics` | Normal; a line hovered; a long line; an instrumental section |
| `Playlist Card` | Normal; hovered; playing |
| `Song Row` | One state |
| `Glow` | One state |

With them are the tab's icons (shuffle, repeat, lyrics, queue, playlists, heart, heart filled, play) and
six sample covers.

## Data

What the tab shows. Where it is read is not decided.

| Shows | Notes |
|---|---|
| The playing song: title, artist, cover, length, position | Also used by Home's music card and by the events |
| Play state, shuffle, repeat, volume | |
| Lyrics with the time of each line | Timed lines are needed to follow the song and to jump to a line |
| The queue: the next six songs and their playlist | Needs a Spotify account |
| The six pinned playlists: cover, name, number of songs | Needs a Spotify account |
| Whether the song is in Liked Songs | Needs a Spotify account |
| The last played song | For the "nothing playing" state |

The design separates two levels: the controls and the lyrics work without an account; the queue, the
playlists and the heart need Spotify to be connected.

## Actions

- Play, pause, previous, next, shuffle, repeat.
- Jump to a point: by the progress bar or by a lyric line.
- Change the volume with the wheel.
- Play a pinned playlist.
- Add the playing song to Liked Songs.
- Connect a Spotify account.

## Events

Two events, drawn on the Closed island page (`0:1`), in the Music group. Both leave a trace in the notch;
see [events.md](../systems/events.md) for how events and traces work. Neither is in the event catalogue
yet.

| Event | Capsule | Time on screen | Trace in the notch |
|---|---|---|---|
| Music started | The cover with a progress ring, the title, the artist and moving bars in the accent colour | 4 s | A small cover, the time and the moving bars |
| Music paused | The cover with its ring, the title, "Paused" and a pause icon | 2 s | A small cover, the time and a pause icon |

When the song changes, the "Music started" capsule shows again.

## Settings

The design names one setting: the glow behind the lyrics can be turned off. Connecting Spotify is also an
account setting. Neither is drawn on the Settings page (`146:1589`) yet.

## Open questions

- Where the player is read and controlled: the Windows media session, the Spotify API, or both. Whether
  players other than Spotify are supported.
- Where the lyrics come from, and what happens when they have no times.
- How often the position, the queue and the playlists are read.
- How the six pinned playlists are chosen, and where that choice is made.
- What the queue shows when the songs come from more than one playlist, or from no playlist.
- How the Spotify token is stored: in Windows Credential Manager, as [CLAUDE.md](../../CLAUDE.md) requires.
  How the connect flow works without an endpoint open to the outside.
- How the glow's colour is taken from the cover.
- What the wheel changes: the player's volume or the system's, and in what steps.
- Whether a click on a song row in the queue plays it.
- What "Liked Songs" is for players other than Spotify, and whether a second click on the heart removes the
  song.
- The tab's folder name in `src/tabs/`.
