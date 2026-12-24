import type { BatteryRing } from "../../batteries/state.ts";
import { PAUSED_TRACE_MS, type Music } from "../../music/state.ts";

/**
 * What the lower card shows: the player while something plays, a video too, and for a while after a pause; then the
 * batteries; without any, the last song.
 */
export function lowerCard(music: Music, rings: readonly BatteryRing[], now: number): "music" | "batteries" | "nothing" {
  const { song, here, playing, pausedAt } = music;
  if (song && here && (playing || (pausedAt !== null && now - pausedAt < PAUSED_TRACE_MS))) return "music";
  if (rings.length) return "batteries";
  return song ? "music" : "nothing";
}
