/** The timers as the Rust side keeps them, the same as in src-tauri/src/timers.rs, and what can be read from them. */

/** Minutes; as far as the ruler goes. */
export const LONGEST = 180;
export const MOST_TIMERS = 3;
export const MOST_PRESETS = 5;
export const MOST_ROUNDS = 8;

const MINUTE = 60_000;

/** The lengths are in minutes. */
export interface FocusSetup {
  focus: number;
  shortBreak: number;
  longBreak: number;
  rounds: number;
}

export interface Session {
  phase: "work" | "shortBreak" | "longBreak";
  /** From 1. */
  round: number;
  setup: FocusSetup;
}

/** Times are milliseconds since the Unix epoch, lengths milliseconds. */
export interface Timer {
  id: number;
  name: string | null;
  set: number;
  /** With the minutes added since it was set. */
  length: number;
  run: { state: "running"; ends: number } | { state: "paused"; left: number } | { state: "over"; at: number };
  /** Null for a plain timer. */
  focus: Session | null;
}

export interface Stopwatch {
  since: number | null;
  before: number;
  /** What it showed at the end of each lap. */
  laps: number[];
}

export interface Preset {
  id: number;
  name: string | null;
  minutes: number;
}

/** What the timers do by themselves. The first two are for focus rounds, as is the island's own quiet, which is in the settings. */
export interface Choices {
  hushWindows: boolean;
  pauseMusic: boolean;
  autoBreak: boolean;
  autoRound: boolean;
  lastMinute: boolean;
}

export interface Timers {
  timers: Timer[];
  stopwatch: Stopwatch;
  presets: Preset[];
  focus: FocusSetup;
  sound: boolean;
  choices: Choices;
  /** Whether the notifications of this Windows can be silenced; known once it was tried. */
  canHush: boolean;
}

export type Action =
  | { do: "start"; name: string | null; length: number }
  | { do: "add"; id: number; minutes: number }
  | { do: "pause" | "resume" | "restart" | "stop" | "take-break" | "end-break" | "next-round" | "delete-preset"; id: number }
  | { do: "start-focus" | "start-stopwatch" | "pause-stopwatch" | "reset-stopwatch" | "lap" }
  | { do: "save-preset"; name: string | null; minutes: number }
  | { do: "set-focus"; setup: FocusSetup }
  | { do: "set-sound"; on: boolean }
  | { do: "choose"; choices: Choices };

/** Until the Rust side has told, and in a plain browser. */
export const NONE: Timers = {
  timers: [],
  stopwatch: { since: null, before: 0, laps: [] },
  presets: [],
  focus: { focus: 25, shortBreak: 5, longBreak: 15, rounds: 4 },
  sound: true,
  choices: { hushWindows: true, pauseMusic: false, autoBreak: false, autoRound: false, lastMinute: false },
  canHush: true,
};

export function leftOf({ run }: Timer, now: number): number {
  if (run.state === "running") return Math.max(0, run.ends - now);
  return run.state === "paused" ? run.left : 0;
}

export const isBreak = ({ focus }: Timer) => focus !== null && focus.phase !== "work";

/** A focus round is over and the break is asked about. */
export const asksForBreak = ({ focus, run }: Timer) => focus?.phase === "work" && run.state === "over";

export const isLastRound = ({ round, setup }: Session) => round >= setup.rounds;

export const isFocusing = (timers: readonly Timer[]) => timers.some(({ focus, run }) => focus?.phase === "work" && run.state === "running");

/** The running one that ends first. */
export function soonest(timers: readonly Timer[]): Timer | null {
  let first: { timer: Timer; ends: number } | null = null;
  for (const timer of timers)
    if (timer.run.state === "running" && (!first || timer.run.ends < first.ends)) first = { timer, ends: timer.run.ends };
  return first?.timer ?? null;
}

export const stopwatchAt = ({ since, before }: Stopwatch, now: number) => before + (since === null ? 0 : Math.max(0, now - since));

/** The last three laps, the running one first. */
export function lastLaps(stopwatch: Stopwatch, now: number): { lap: number; time: number; running: boolean }[] {
  const { laps } = stopwatch;
  const ends = [...laps, stopwatchAt(stopwatch, now)];
  if (!ends.at(-1)) return [];
  return ends
    .map((end, i) => ({ lap: i + 1, time: end - (ends[i - 1] ?? 0), running: i === laps.length }))
    .slice(-3)
    .reverse();
}

/** How full each of the round's bars is, from 0 to 1. */
export function roundBars({ focus, length, run }: Timer, now: number): number[] {
  if (!focus) return [];
  const current = focus.phase === "work" ? 1 - leftOf({ focus, length, run } as Timer, now) / length : 1;
  return Array.from({ length: focus.setup.rounds }, (_, i) => (i + 1 < focus.round ? 1 : i + 1 === focus.round ? current : 0));
}

/** How long a text stays true that shows minutes, or under a minute seconds. */
export function untilNextText(left: number): number {
  const step = left > MINUTE ? MINUTE : 1000;
  return left % step || step;
}
