/** What Spotify and YouTube Music share in the Music tab, and which of them it shows. Pure. */

/** The same as `Service` in music.rs. */
export type ServiceName = "spotify" | "youtube";
export const SERVICES: readonly ServiceName[] = ["spotify", "youtube"];

/** Stands for the liked songs among the playlists; the same as `LIKED` in playlists.rs. */
export const LIKED = "liked";
/** The playlists shown in the tab; the same as `SHOWN` in playlists.rs. */
export const MOST_PLAYLISTS = 6;
/** The songs shown of the queue. Rust keeps a few more, to move up when the first ones have played. */
export const MOST_SONGS = 6;

/** The same as `Playlist` in playlists.rs. */
export interface Playlist {
  id: string;
  /** Empty for the liked songs. */
  name: string;
  count: number | null;
  picture: string | null;
}

/** The same as `Track` in playlists.rs. */
export interface Track {
  /** Only where a song of the queue can be played by its row. */
  id: string | null;
  title: string;
  artist: string;
  length: number;
  picture: string | null;
}

/** `ended`: the permission or the session has run out. */
export type Link = "off" | "waiting" | "on" | "ended";

/** What both of them tell. */
export interface ServiceState {
  link: Link;
  account: string | null;
  playlists: Playlist[];
  chosen: string[];
  queue: Track[];
  /** The id of the playlist that plays. */
  from: string | null;
  /** The title of the song that `liked` and the queue belong to. */
  song: string | null;
  liked: boolean | null;
}

/** Signed in once, even when that has run out. */
export const isLinked = (link: Link) => link === "on" || link === "ended";

/**
 * The service whose queue and playlists show: the one the user `picked`, or the one that plays or played last, or
 * whichever is connected. `null` with neither.
 */
export function serviceOf(links: Record<ServiceName, Link>, plays: ServiceName | null, picked: ServiceName | null): ServiceName | null {
  const wanted = [picked, plays, ...SERVICES.filter((name) => links[name] === "on"), ...SERVICES];
  return wanted.find((name) => name !== null && isLinked(links[name])) ?? null;
}

/** The list with the one at `from` moved to `to`. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const rest = list.toSpliced(from, 1);
  return rest.toSpliced(to, 0, list[from]);
}
