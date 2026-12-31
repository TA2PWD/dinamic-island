import { isBreak, type Session, type Timer } from "../../timers/state.ts";

/** What the tab shows: a timer, or one of the screens with the mode picker. */
export type Mode = "timer" | "focus" | "stopwatch";
export const MODES: readonly Mode[] = ["timer", "focus", "stopwatch"];

/**
 * What the user chose to see, and when: a timer, the setting screen, whatever was started last, or the one that is being started.
 * That one is told by the last id before it, since the Rust side answers a moment later.
 */
export interface Pick {
  show: number | "setting" | "newest" | { after: number };
  at: number;
}

/** The timer in the large number; null for the setting screen. One whose time ran out after the choice comes first. */
export function frontOf(timers: readonly Timer[], { show, at }: Pick): Timer | null {
  const over = timers.findLast(({ run }) => run.state === "over" && run.at > at);
  if (over) return over;
  if (show === "setting") return null;
  if (typeof show === "object") return timers.findLast(({ id }) => id > show.after) ?? null;
  return timers.find(({ id }) => id === show) ?? timers.at(-1) ?? null;
}

/** What was shown last, so that a chosen timer and the one before it can change places. */
export interface Seen {
  front: number | null;
  /** The small chips, in their places. */
  chips: readonly number[];
  /** Counts how often a chip became the large number. */
  turn: number;
}

/** A timer that goes back to a chip takes the place of the one that was chosen. The same object as long as nothing changes. */
export function seenAfter(seen: Seen, timers: readonly Timer[], front: number | null): Seen {
  const others = timers.map(({ id }) => id).filter((id) => id !== front);
  const came = others.filter((id) => !seen.chips.includes(id));
  const chips = seen.chips.map((id) => (others.includes(id) ? id : came.shift())).filter((id) => id !== undefined);
  chips.push(...came);
  const chosen = front !== null && front !== seen.front && seen.chips.includes(front);
  if (front === seen.front && chips.length === seen.chips.length && chips.every((id, at) => id === seen.chips[at])) return seen;
  return { front, chips, turn: seen.turn + (chosen ? 1 : 0) };
}

/** The break is over and the next round waits: its time is shown, ready to start. */
export const readyOf = ({ focus, run }: Timer): Session | null => (run.state === "over" && focus?.phase === "shortBreak" ? focus : null);

/** Which buttons a timer has: while it runs or is paused, in a break, and once it is over. */
export function kindOf(timer: Timer): "run" | "break" | "over" | "ask" | "ready" {
  if (timer.run.state !== "over") return isBreak(timer) ? "break" : "run";
  if (readyOf(timer)) return "ready";
  return timer.focus?.phase === "work" ? "ask" : "over";
}

/** Where the texts of a timer stand beside the others, for the way they slide: after the modes, and each phase of a session after the one before. */
export function placeOf({ id, focus, run }: Timer): number {
  const phase = focus ? 2 * focus.round + (focus.phase === "work" ? 0 : 1) : 0;
  return MODES.length + 100 * id + phase + (run.state === "over" ? 0.5 : 0);
}
