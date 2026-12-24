import type { Timer } from "../../timers/state.ts";

/** What the user chose to see, and when: a timer, the setting screen, or whatever was started last. */
export interface Pick {
  show: number | "setting" | "newest";
  at: number;
}

/** The timer in the large number; null for the setting screen. One whose time ran out after the choice comes first. */
export function frontOf(timers: readonly Timer[], { show, at }: Pick): Timer | null {
  const over = timers.findLast(({ run }) => run.state === "over" && run.at > at);
  if (over) return over;
  if (show === "setting") return null;
  return timers.find(({ id }) => id === show) ?? timers.at(-1) ?? null;
}
