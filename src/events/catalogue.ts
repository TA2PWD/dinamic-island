/** Every event the island can show, and the rules of each ("Kapalı ada" in Figma). */

import type { Timer } from "../timers/state.ts";

export type IslandEvent =
  | { kind: "offline" | "online" }
  | { kind: "battery-low" | "charging"; percent: number }
  | { kind: "caps-lock" | "num-lock"; on: boolean }
  | { kind: "timer-set"; id: number; timer: Timer }
  /** `late`: how long ago it ended, in milliseconds, if the computer slept or the app was closed then; else 0. */
  | { kind: "time-up" | "focus-over"; id: number; timer: Timer; late: number }
  /** Of the primary place, whose name may be unknown. Times are in seconds since the Unix epoch, `offset` is the place's. */
  | { kind: "rain"; place: string | null; offset: number; snow: boolean; start: number; end: number | null }
  | { kind: "strong-wind"; place: string | null; offset: number; at: number; speed: number }
  | { kind: "frost"; place: string | null; offset: number; at: number; temperature: number; fahrenheit: boolean }
  /** `minutes`: until it starts, when it was told. `join`: it has a meeting. */
  | { kind: "event-soon"; key: string; title: string; start: number; minutes: number; join: boolean }
  /** `at`: what the clock on the wall shows then; see src/notes/state.ts. */
  | { kind: "note-due"; note: number; title: string; at: number }
  /** `bytes`: of the files among them; 0 with only texts and links. */
  | { kind: "shelved"; count: number; bytes: number }
  | { kind: "music-started"; title: string; artist: string }
  | { kind: "music-paused"; title: string }
  /** Made by the queue: what came while the island could not show it. */
  | { kind: "missed"; count: number };

/** Keeps the charge in the notch right between two events; no capsule of its own. */
export type Incoming = IslandEvent | { kind: "battery-level"; percent: number };

export type Kind = IslandEvent["kind"];

interface Rule {
  seconds: number;
  /** The answer to something the user just did: shown at once, never queued. */
  instant?: true;
  /** Goes to the missed list when it cannot be shown. */
  kept?: true;
  /** Not worth telling once the island closes: dropped while it is open. */
  passing?: true;
  /** What this event puts an end to. */
  ends?: Kind;
}

export const RULES: Record<Kind, Rule> = {
  offline: { seconds: 3, kept: true },
  online: { seconds: 3, ends: "offline" },
  "battery-low": { seconds: 5, kept: true },
  charging: { seconds: 3, instant: true, ends: "battery-low" },
  "caps-lock": { seconds: 1, instant: true },
  "num-lock": { seconds: 1, instant: true },
  "timer-set": { seconds: 4 },
  "time-up": { seconds: 30, kept: true },
  "focus-over": { seconds: 30, kept: true },
  rain: { seconds: 6, kept: true },
  "strong-wind": { seconds: 6, kept: true },
  frost: { seconds: 6, kept: true },
  "event-soon": { seconds: 5, kept: true },
  "note-due": { seconds: 30, kept: true },
  shelved: { seconds: 3 },
  "music-started": { seconds: 4, passing: true, ends: "music-paused" },
  "music-paused": { seconds: 2, passing: true, ends: "music-started" },
  missed: { seconds: 8 },
};

/** The same as `CRITICAL_BATTERY` in src-tauri/src/signals.rs. */
export const CRITICAL_BATTERY = 10;

const isTimer = (event: IslandEvent) => event.kind === "timer-set" || event.kind === "time-up" || event.kind === "focus-over";

/** Shown in quiet hours too. */
export function isImportant(event: IslandEvent): boolean {
  return isTimer(event) || event.kind === "note-due" || event.kind === "event-soon" || event.kind === "offline" || (event.kind === "battery-low" && event.percent <= CRITICAL_BATTERY);
}

/** Lower goes first. */
export function rank(event: IslandEvent): number {
  switch (event.kind) {
    case "offline":
      return 0;
    case "battery-low":
      return isImportant(event) ? 1 : 4;
    case "timer-set":
    case "time-up":
    case "focus-over":
    case "note-due":
      return 2;
    case "event-soon":
      return 3;
    case "strong-wind":
    case "frost":
      return 5;
    case "online":
      return 6;
    default:
      return 7;
  }
}

/** The tab an event is about, which a press on its capsule opens. */
export function tabOf(event: IslandEvent): string | null {
  if (isTimer(event)) return "timer";
  if (event.kind === "event-soon") return "calendar";
  if (event.kind === "note-due") return "notes";
  if (event.kind === "shelved") return "shelf";
  if (event.kind === "music-started" || event.kind === "music-paused") return "music";
  return event.kind === "rain" || event.kind === "strong-wind" || event.kind === "frost" ? "weather" : null;
}
