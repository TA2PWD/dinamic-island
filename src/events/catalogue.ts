/** Every event the island can show, and the rules of each ("Kapalı ada" in Figma). */

import type { Kind as SoundDevice } from "../sound/state.ts";
import type { Timer } from "../timers/state.ts";

export type IslandEvent =
  | { kind: "offline" | "online" }
  | { kind: "battery-low" | "charging"; percent: number }
  | { kind: "caps-lock" | "num-lock"; on: boolean }
  | { kind: "timer-set"; id: number; timer: Timer }
  /** `late`: how long ago it ended, in milliseconds, if the computer slept or the app was closed then; else 0. */
  | { kind: "time-up" | "focus-over"; id: number; timer: Timer; late: number }
  /** By itself, as the user chose; and a timer that has a minute left. */
  | { kind: "break-began" | "round-began" | "last-minute"; id: number; timer: Timer }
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
  /** A session of Claude Code waits for a permission. The rest is as in src/claude/state.ts. */
  | { kind: "claude-permission"; request: number; project: string; tool: string; file: string | null; text: string; whole: boolean }
  /** It asks something that is answered only there. */
  | { kind: "claude-asks"; session: string; project: string; about: "question" | "plan" | "permission" }
  /** `files`: so many were changed. */
  | { kind: "claude-done"; session: string; project: string; files: number }
  /** A command in the background broke. */
  | { kind: "claude-stopped"; item: string; project: string; name: string; code: number | null }
  /** `resets`: in seconds since the Unix epoch. */
  | { kind: "claude-full"; resets: number | null }
  | { kind: "claude-renewed" }
  /** Runs of Actions on GitHub; `thing` is what tells two events of a kind apart. `took` is in milliseconds. */
  | { kind: "github-passed"; thing: string; name: string; repo: string; took: number }
  | { kind: "github-broken"; thing: string; run: number; name: string; repo: string; branch: string }
  | { kind: "github-review" | "github-merged"; thing: string; repo: string; number: number; title: string }
  | { kind: "github-mention"; thing: string; repo: string; number: number; who: string }
  /** `mine`: assigned to the user, and not only new. */
  | { kind: "github-issue"; thing: string; repo: string; number: number; title: string; mine: boolean }
  /** A command of a repo on the computer broke. `command`: what it is known by in src/repos/state.ts. */
  | { kind: "github-command"; command: number; name: string; project: string; code: number | null }
  /** `most`: the app that uses the most, with its bytes. */
  | { kind: "memory-full"; percent: number; most: string | null; bytes: number }
  /** `freeable`: so much could be deleted. */
  | { kind: "disk-full"; drive: string; free: number; freeable: number }
  /** `app`: what it is known by in src/system/state.ts. */
  | { kind: "app-hung"; app: string; name: string; seconds: number }
  /** One the user waited for answers again. */
  | { kind: "app-back"; app: string; name: string }
  | { kind: "music-started"; title: string; artist: string }
  | { kind: "music-paused"; title: string }
  /** Sound goes to another device. `percent`: how loud it is; `null` while it is muted. */
  | { kind: "sound-output"; name: string; device: SoundDevice; percent: number | null }
  /** `app`: the name of the one that uses it. */
  | { kind: "microphone-on"; app: string }
  /** In every app, from the island or by its shortcut. */
  | { kind: "microphone-off" }
  /** `device`: what it is known by in src/sound/state.ts. */
  | { kind: "headphones-loud"; device: string; percent: number }
  /** Made by the queue: what came while the island could not show it. */
  | { kind: "missed"; count: number };

/** Keeps the charge in the notch right between two events; no capsule of its own. */
export type Incoming = IslandEvent | { kind: "battery-level"; percent: number };

export type Kind = IslandEvent["kind"];

interface Rule {
  /** `Infinity`: until it is answered. It waits as long as it has to, and is never missed. */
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
  "break-began": { seconds: 4 },
  "round-began": { seconds: 4 },
  "last-minute": { seconds: 4, passing: true },
  rain: { seconds: 6, kept: true },
  "strong-wind": { seconds: 6, kept: true },
  frost: { seconds: 6, kept: true },
  "event-soon": { seconds: 5, kept: true },
  "note-due": { seconds: 30, kept: true },
  shelved: { seconds: 3 },
  "claude-permission": { seconds: Infinity },
  "claude-asks": { seconds: 8, kept: true },
  "claude-done": { seconds: 10, kept: true },
  "claude-stopped": { seconds: 8, kept: true },
  "claude-full": { seconds: 6, kept: true },
  "claude-renewed": { seconds: 4, kept: true, ends: "claude-full" },
  "github-passed": { seconds: 4, kept: true },
  "github-broken": { seconds: 10, kept: true },
  "github-review": { seconds: 8, kept: true },
  "github-mention": { seconds: 8, kept: true },
  "github-issue": { seconds: 6, kept: true },
  "github-merged": { seconds: 4, kept: true },
  "github-command": { seconds: 8, kept: true },
  "memory-full": { seconds: 8 },
  "disk-full": { seconds: 8, kept: true },
  "app-hung": { seconds: 8 },
  "app-back": { seconds: 4, ends: "app-hung" },
  "music-started": { seconds: 4, passing: true, ends: "music-paused" },
  "music-paused": { seconds: 2, passing: true, ends: "music-started" },
  "sound-output": { seconds: 3, instant: true },
  "microphone-on": { seconds: 3, instant: true },
  "microphone-off": { seconds: 2, instant: true, ends: "microphone-on" },
  "headphones-loud": { seconds: 6 },
  missed: { seconds: 8 },
};

/** The same as `CRITICAL_BATTERY` in src-tauri/src/signals.rs. */
export const CRITICAL_BATTERY = 10;

export const isLasting = (event: IslandEvent) => RULES[event.kind].seconds === Infinity;

const TIMER_KINDS = ["timer-set", "time-up", "focus-over", "break-began", "round-began", "last-minute"] as const satisfies Kind[];
const isTimer = (event: IslandEvent) => TIMER_KINDS.some((kind) => kind === event.kind);

/** Shown in quiet hours too. */
export function isImportant(event: IslandEvent): boolean {
  return isLasting(event) || event.kind === "claude-asks" || isTimer(event) || event.kind === "note-due" || event.kind === "event-soon" || event.kind === "offline" || (event.kind === "battery-low" && event.percent <= CRITICAL_BATTERY);
}

/** Lower goes first. */
export function rank(event: IslandEvent): number {
  switch (event.kind) {
    case "offline":
      return 0;
    case "battery-low":
      return isImportant(event) ? 1 : 4;
    case "claude-permission":
      return 1.5;
    case "timer-set":
    case "time-up":
    case "focus-over":
    case "break-began":
    case "round-began":
    case "last-minute":
    case "note-due":
      return 2;
    case "event-soon":
    case "claude-asks":
      return 3;
    case "claude-done":
    case "claude-stopped":
    case "github-command":
      return 3.4;
    case "claude-full":
    case "claude-renewed":
      return 3.6;
    case "disk-full":
      return 3.8;
    case "app-hung":
    case "app-back":
      return 4.8;
    case "memory-full":
      return 4.9;
    case "strong-wind":
    case "frost":
      return 5;
    case "github-passed":
    case "github-broken":
    case "github-review":
    case "github-mention":
    case "github-issue":
    case "github-merged":
      return 5.5;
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
  if (event.kind.startsWith("claude-")) return "claude-code";
  if (event.kind.startsWith("github-")) return "github";
  if (event.kind === "memory-full" || event.kind === "disk-full" || event.kind === "app-hung" || event.kind === "app-back") return "system";
  if (event.kind === "sound-output" || event.kind === "microphone-on" || event.kind === "microphone-off" || event.kind === "headphones-loud") return "sound";
  if (event.kind === "music-started" || event.kind === "music-paused") return "music";
  return event.kind === "rain" || event.kind === "strong-wind" || event.kind === "frost" ? "weather" : null;
}
