/** Which view the Music tab shows. Pure. */

import { positionAt, type Music, type VolumeChange } from "../../music/state.ts";
import type { YouTube } from "../../music/youtube.ts";

export type View = "lyrics" | "queue" | "playlists";
export const VIEWS: readonly View[] = ["lyrics", "queue", "playlists"];

/** Whether it is shown as a video. One with lyrics is a song. */
export const isVideo = ({ song, isMusic, ad }: Music, hasLyrics: boolean) => song !== null && !isMusic && !ad && !hasLyrics;

/** What can be opened over the song: a video has no lyrics, and only the services tell their queues. */
export function viewsOf(music: Music, hasLyrics: boolean): readonly View[] {
  if (!music.here || music.service) return VIEWS;
  return isVideo(music, hasLyrics) ? ["playlists"] : ["lyrics", "playlists"];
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

/** Two changes of the volume in one: the second after the first. */
export function joined(first: VolumeChange | null, then: VolumeChange): VolumeChange {
  if (!first || "to" in then) return then;
  return "to" in first ? { to: Math.min(100, Math.max(0, first.to + then.by)) } : { by: first.by + then.by };
}

/** What the player shows in place of the song that plays; `null` when it is that song. */
export type Stage = "starting" | "failed" | "ad" | "resumes" | "last" | "nothing" | null;

/** `resumes`: the song can go on in the island's own player. */
export function stageOf({ song, here, ad }: Music, player: YouTube["player"], resumes: boolean): Stage {
  if (player === "opening") return "starting";
  if (player === "failed") return "failed";
  if (!song) return "nothing";
  if (here) return ad ? "ad" : null;
  return resumes ? "resumes" : "last";
}
