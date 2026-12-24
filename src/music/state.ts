/** What is playing, as src-tauri/src/music.rs tells it, and what follows from it and the time. Pure. */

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
  /** Not a video. */
  isMusic: boolean;
  spotify: boolean;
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
  spotify: false,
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

/** How much of its light a picture keeps behind the words, from 0 to 1. `pixels` is RGBA. */
export function dimOf(pixels: ArrayLike<number>): number {
  let brightest = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    brightest = Math.max(brightest, (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255);
  }
  return brightest > BRIGHTEST ? BRIGHTEST / brightest : 1;
}
