/** What only Spotify knows, as src-tauri/src/spotify.rs tells it. Pure. */

/** Stands for Liked Songs among the playlists; the same as `LIKED` in spotify.rs. */
export const LIKED = "liked";
/** The playlists shown in the tab; the same as `SHOWN` in spotify.rs. */
export const MOST_PLAYLISTS = 6;
/** The songs shown of the queue. Rust keeps a few more, to move up when the first ones have played. */
export const MOST_SONGS = 6;
/** What the user registers; the Rust side copies the same one. */
export const REDIRECT = "http://127.0.0.1:8000/callback";

export interface Playlist {
  id: string;
  /** Empty for Liked Songs. */
  name: string;
  count: number | null;
  picture: string | null;
}

export interface Track {
  title: string;
  artist: string;
  length: number;
  picture: string | null;
}

/** The same as `Spotify` in spotify.rs. */
export interface Spotify {
  client: string;
  link: "off" | "waiting" | "on" | "ended";
  account: string | null;
  problem: "refused" | "service" | "forbidden" | null;
  playlists: Playlist[];
  chosen: string[];
  queue: Track[];
  /** The id of the playlist that plays. */
  from: string | null;
  /** The title of the song that `liked` and the queue belong to. */
  song: string | null;
  liked: boolean | null;
}

/** The same as `Action` in spotify.rs. */
export type SpotifyAction =
  | { do: "open-dashboard" | "copy-address" | "cancel" | "disconnect" | "read-playlists" }
  | { do: "connect"; client: string }
  | { do: "look"; title: string }
  | { do: "like"; on: boolean }
  | { do: "play"; id: string }
  | { do: "choose"; chosen: string[] };

export const NO_SPOTIFY: Spotify = {
  client: "",
  link: "off",
  account: null,
  problem: null,
  playlists: [],
  chosen: [],
  queue: [],
  from: null,
  song: null,
  liked: null,
};

/** Spotify writes a client ID as 32 hexadecimal digits. */
export const isClient = (text: string) => /^[0-9a-f]{32}$/i.test(text.trim());

/** The list with the one at `from` moved to `to`. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const rest = list.toSpliced(from, 1);
  return rest.toSpliced(to, 0, list[from]);
}
