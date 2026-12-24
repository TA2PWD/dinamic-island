/** Which view the Music tab shows. Pure. */

import { positionAt, type Music } from "../../music/state.ts";

export type View = "lyrics" | "queue" | "playlists";
export const VIEWS: readonly View[] = ["lyrics", "queue", "playlists"];

/** What can be opened over the song: a video has no lyrics, and only Spotify tells its queue. */
export function viewsOf({ here, isMusic, spotify }: Music): readonly View[] {
  if (!here || spotify) return VIEWS;
  return isMusic ? ["lyrics", "playlists"] : ["playlists"];
}

/** The view on show, or `null` for the song in large. What the user `chose` stays chosen while it cannot be shown. */
export function shownOf(chosen: View | null, offered: readonly View[], hasLyrics: boolean): View | null {
  if (!chosen || !offered.includes(chosen)) return null;
  return chosen === "lyrics" && !hasLyrics ? null : chosen;
}

export const SKIP_MS = 10_000;

/** Where a jump of `by` milliseconds ends, inside the song. */
export function skipTo(music: Music, now: number, by: number): number {
  const to = Math.max(0, positionAt(music, now) + by);
  return Math.round(music.song?.length ? Math.min(to, music.song.length) : to);
}
