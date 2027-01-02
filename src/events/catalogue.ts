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
  /** The connection dropped by itself. */
  | { kind: "tailscale-lost" }
  /** The exit node in use does not answer: nothing reaches the internet. */
  | { kind: "tailscale-exit-down"; device: string }
  /** Files came with Taildrop. `arrival`, `name`: of the last one. */
  | { kind: "tailscale-files"; arrival: number; name: string; count: number; bytes: number }
  /** The key of this computer ends soon. `expires`: in milliseconds since the Unix epoch. */
  | { kind: "tailscale-key"; device: string; tailnet: string; expires: number }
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

/**
 * `battery-level` keeps the charge in the notch right between two events; no capsule of its own.
 * `told`: the number by which the Rust side takes an event back; see src-tauri/src/in_front.rs.
 */
export type Incoming = (IslandEvent | { kind: "battery-level"; percent: number }) & { told?: number };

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
  /** Waits for the user: seeing its tab is not enough. */
  asks?: true;
  /** Several of them make one capsule, "3 runs broke"; see `describeSeveral`. */
  joined?: true;
  /** What this event puts an end to. */
  ends?: Kind;
}

/** Those that several make one capsule of. */
export type Joined = "claude-done" | "claude-stopped" | Extract<Kind, `github-${string}`>;

export const RULES: Record<Kind, Rule> = {
  offline: { seconds: 3, kept: true },
  online: { seconds: 3, ends: "offline" },
  "battery-low": { seconds: 5, kept: true },
  charging: { seconds: 3, instant: true, ends: "battery-low" },
  "caps-lock": { seconds: 1, instant: true },
  "num-lock": { seconds: 1, instant: true },
  "timer-set": { seconds: 4 },
  "time-up": { seconds: 30, kept: true, asks: true },
  "focus-over": { seconds: 30, kept: true, asks: true },
  "break-began": { seconds: 4 },
  "round-began": { seconds: 4 },
  "last-minute": { seconds: 4, passing: true },
  rain: { seconds: 6, kept: true },
  "strong-wind": { seconds: 6, kept: true },
  frost: { seconds: 6, kept: true },
  "event-soon": { seconds: 5, kept: true, asks: true },
  "note-due": { seconds: 30, kept: true, asks: true },
  shelved: { seconds: 3 },
  "claude-permission": { seconds: Infinity, asks: true },
  "claude-asks": { seconds: 8, kept: true, asks: true },
  "claude-done": { seconds: 10, kept: true, joined: true },
  "claude-stopped": { seconds: 8, kept: true, joined: true },
  "claude-full": { seconds: 6, kept: true },
  "claude-renewed": { seconds: 4, kept: true, ends: "claude-full" },
  "github-passed": { seconds: 4, kept: true, joined: true },
  "github-broken": { seconds: 10, kept: true, joined: true },
  "github-review": { seconds: 8, kept: true, joined: true },
  "github-mention": { seconds: 8, kept: true, joined: true },
  "github-issue": { seconds: 6, kept: true, joined: true },
  "github-merged": { seconds: 4, kept: true, joined: true },
  "github-command": { seconds: 8, kept: true, joined: true },
  "memory-full": { seconds: 8 },
  "disk-full": { seconds: 8, kept: true },
  "app-hung": { seconds: 8 },
  "app-back": { seconds: 4, ends: "app-hung" },
  "tailscale-lost": { seconds: 15, kept: true },
  "tailscale-exit-down": { seconds: 15, kept: true },
  "tailscale-files": { seconds: 8, kept: true },
  "tailscale-key": { seconds: 10, kept: true },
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

/** Something the user counts on cannot be reached. */
const isCutOff = ({ kind }: IslandEvent) => kind === "offline" || kind === "tailscale-lost" || kind === "tailscale-exit-down";

/** Shown in quiet hours too. */
export function isImportant(event: IslandEvent): boolean {
  return isLasting(event) || isCutOff(event) || event.kind === "claude-asks" || isTimer(event) || event.kind === "note-due" || event.kind === "event-soon" || (event.kind === "battery-low" && event.percent <= CRITICAL_BATTERY);
}

/** Lower goes first. */
export function rank(event: IslandEvent): number {
  switch (event.kind) {
    case "offline":
      return 0;
    case "tailscale-lost":
      return 0.5;
    case "tailscale-exit-down":
      return 0.7;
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
    case "tailscale-files":
      return 3.2;
    case "claude-done":
    case "claude-stopped":
    case "github-command":
      return 3.4;
    case "tailscale-key":
      return 3.5;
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

/** What can be turned off by itself: every event, and the two traces that have no event. `missed` only says that others came. */
export type Switch = Exclude<Kind, "missed"> | "claude-running" | "github-running";

/** Those of the computer itself, which no tab is about. */
const COMPUTER = ["connection", "power", "keyboard"] as const;

/** Where each is listed among the switches: under the computer, or under the tab it is about. */
export const GROUP_OF: Record<Switch, string> = {
  offline: "connection",
  online: "connection",
  "battery-low": "power",
  charging: "power",
  "caps-lock": "keyboard",
  "num-lock": "keyboard",
  "timer-set": "timer",
  "time-up": "timer",
  "focus-over": "timer",
  "break-began": "timer",
  "round-began": "timer",
  "last-minute": "timer",
  rain: "weather",
  "strong-wind": "weather",
  frost: "weather",
  "event-soon": "calendar",
  "note-due": "notes",
  shelved: "shelf",
  "claude-permission": "claude-code",
  "claude-asks": "claude-code",
  "claude-done": "claude-code",
  "claude-stopped": "claude-code",
  "claude-full": "claude-code",
  "claude-renewed": "claude-code",
  "claude-running": "claude-code",
  "github-passed": "github",
  "github-broken": "github",
  "github-review": "github",
  "github-mention": "github",
  "github-issue": "github",
  "github-merged": "github",
  "github-command": "github",
  "github-running": "github",
  "tailscale-lost": "tailscale",
  "tailscale-exit-down": "tailscale",
  "tailscale-files": "tailscale",
  "tailscale-key": "tailscale",
  "memory-full": "system",
  "disk-full": "system",
  "app-hung": "system",
  "app-back": "system",
  "music-started": "music",
  "music-paused": "music",
  "sound-output": "sound",
  "microphone-on": "sound",
  "microphone-off": "sound",
  "headphones-loud": "sound",
};

/** The tab an event is about, which its capsule opens. */
export function tabOf(event: IslandEvent): string | null {
  if (event.kind === "missed") return null;
  const group = GROUP_OF[event.kind];
  return COMPUTER.some((name) => name === group) ? null : group;
}
