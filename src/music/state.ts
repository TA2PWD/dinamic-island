/** What is playing, as src-tauri/src/music.rs tells it, and what follows from it and the time. Pure. */

import type { ServiceName } from "./services.ts";

export type Repeat = "off" | "one" | "all";

export interface Song {
  title: string;
  artist: string;
  album: string;
  /** In milliseconds; 0 when it is not known. */
  length: number;
}

export interface Choices {
  lyrics: boolean;
  glow: boolean;
}

/** The same as `Music` in music.rs. */
export interface Music {
  /** Without a player, the last one played. */
  song: Song | null;
  /** Its player is there. */
  here: boolean;
  playing: boolean;
  pausedAt: number | null;
  /** In milliseconds, as it was at `at`, in milliseconds since the Unix epoch. */
  position: number;
  at: number;
  rate: number;
  shuffle: boolean;
  repeat: Repeat;
  can: Record<"toggle" | "next" | "previous" | "seek" | "shuffle" | "repeat", boolean>;
  /** Not a video, as far as Windows can tell, and not an advertisement. A clip may have lyrics all the same. */
  isMusic: boolean;
  /** An advertisement in the island's own player: `song` is the one after it, with the length of the advertisement. */
  ad: boolean;
  /** The service whose player it is, or was. */
  service: ServiceName | null;
  /** Names the cover; `null` without one. */
  cover: number | null;
  choices: Choices;
}

/** The same as `Action` in music.rs. */
export type Action =
  | { do: "play" | "pause" | "next" | "previous" }
  | { do: "seek"; to: number }
  | { do: "shuffle"; on: boolean }
  | { do: "repeat"; mode: Repeat }
  | { do: "choose"; choices: Choices };

/** The same as `Volume` in music.rs, in percent. By 0 only asks how loud it is. */
export type VolumeChange = { by: number } | { to: number };

export interface Line {
  at: number;
  /** Empty while nobody sings. */
  text: string;
}

export const NONE: Music = {
  song: null,
  here: false,
  playing: false,
  pausedAt: null,
  position: 0,
  at: 0,
  rate: 1,
  shuffle: false,
  repeat: "off",
  can: { toggle: false, next: false, previous: false, seek: false, shuffle: false, repeat: false },
  isMusic: true,
  ad: false,
  service: null,
  cover: null,
  choices: { lyrics: true, glow: true },
};

/** Where the song is, counted on from the last time its player told. */
export function positionAt({ song, position, at, rate, playing }: Music, now: number): number {
  const counted = playing ? position + Math.max(0, now - at) * rate : position;
  return song?.length ? Math.min(counted, song.length) : counted;
}

/** How much of the song has been played, from 0 to 1. */
export const shareOf = (music: Music, now: number) => (music.song?.length ? positionAt(music, now) / music.song.length : 0);

/** "1:32", "1:02:03". */
export function digits(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const two = (value: number) => String(value).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

export const nextRepeat: Record<Repeat, Repeat> = { off: "all", all: "one", one: "off" };

/** The trace of a paused song leaves the notch after this long. */
export const PAUSED_TRACE_MS = 5 * 60_000;

/** What the notch shows of the music. A video leaves no trace. */
export function musicTrace(music: Music, now: number): "playing" | "paused" | null {
  if (!music.here || !music.isMusic || !music.song) return null;
  if (music.playing) return "playing";
  return music.pausedAt !== null && now - music.pausedAt < PAUSED_TRACE_MS ? "paused" : null;
}

/** A silence shorter than this shows no dots. */
export const GAP_MS = 4_000;

/** A row of the strip of lyrics: a line, or the dots of a silence. */
export interface Row {
  at: number;
  /** `null` for a silence. */
  text: string | null;
  /** When the next row begins; `null` for the last line. */
  until: number | null;
}

/** The rows of a song. A short silence keeps the line before it. `length`: of the song, 0 when it is not known. */
export function rowsOf(lines: readonly Line[], length: number): Row[] {
  const rows: Row[] = [];
  const add = (at: number, text: string | null) => {
    const last = rows.at(-1);
    if (last) last.until = at;
    rows.push({ at, text, until: null });
  };
  let silence: number | null = 0;
  const sing = (until: number) => {
    if (silence !== null && until - silence >= GAP_MS) add(silence, null);
    silence = null;
  };
  for (const { at, text } of lines) {
    if (!text) silence ??= at;
    else {
      sing(at);
      add(at, text);
    }
  }
  sing(length);
  const last = rows.at(-1);
  if (last?.text === null) last.until = length;
  return rows;
}

/** Which row plays. The first one comes a little early. */
export const rowAt = (rows: readonly Row[], position: number) => Math.max(0, rows.findLastIndex((row) => row.at <= position));

/** White words must stay readable on the light of a cover, whatever its colours. */
const BRIGHTEST = 0.6;

/** Colours are gathered in this many parts of the colour circle. */
const HUES = 24;
/** Less colour than this, and a picture counts as grey. */
const GREY = 0.002;
/** The lightness a line needs to be seen on the dark card. */
const LIGHTEST = 0.82;
const DARKEST = 0.6;

/**
 * The colour that stands out most in a picture, light enough for a thin line; `null` for a grey one. A little of a vivid
 * colour counts more than much of a dull or a dark one. `pixels` is RGBA.
 */
export function tintOf(pixels: ArrayLike<number>): string | null {
  const parts = Array.from({ length: HUES }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const [r, g, b] = [pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255];
    const most = Math.max(r, g, b);
    const chroma = most - Math.min(r, g, b);
    if (!chroma) continue;
    const sixth = most === r ? (g - b) / chroma + 6 : most === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
    const part = parts[Math.floor(((sixth % 6) / 6) * HUES)];
    const weight = (chroma * most) ** 2;
    part.weight += weight;
    part.r += r * weight;
    part.g += g * weight;
    part.b += b * weight;
  }
  const best = parts.reduce((a, b) => (b.weight > a.weight ? b : a));
  if (best.weight <= (GREY * pixels.length) / 4) return null;
  const colour = [best.r, best.g, best.b].map((sum) => sum / best.weight);
  const light = (Math.max(...colour) + Math.min(...colour)) / 2;
  const wanted = Math.min(LIGHTEST, Math.max(DARKEST, light));
  // As bright as it goes without fading, or darker; what is still missing comes from white.
  const scale = Math.min(wanted / light, 1 / Math.max(...colour));
  const white = Math.max(0, (wanted - light * scale) / (1 - light * scale));
  const shown = colour.map((value) => value * scale * (1 - white) + white);
  return `rgb(${shown.map((value) => Math.round(value * 255)).join(" ")})`;
}

/** How much of its light a picture keeps behind the words, from 0 to 1. `pixels` is RGBA. */
export function dimOf(pixels: ArrayLike<number>): number {
  let brightest = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    brightest = Math.max(brightest, (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255);
  }
  return brightest > BRIGHTEST ? BRIGHTEST / brightest : 1;
}
