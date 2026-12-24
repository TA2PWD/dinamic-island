import { t } from "../i18n/index.ts";
import { isBreak, type Timer } from "./state.ts";

const two = (value: number) => String(value).padStart(2, "0");

/** "25:00", "1:20:00". */
export function digits(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return h ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

/** A time that runs down shows a second until it is over, so that it reads 00:00 only at the end. */
export const countdown = (ms: number) => digits(Math.ceil(ms / 1000));

/** "25 min", "60 min", "1 h 20 min"; under a minute "45 s". */
export function span(ms: number): string {
  if (ms < 60_000) return t("timer.seconds", { seconds: Math.ceil(ms / 1000) });
  const all = Math.ceil(ms / 60_000);
  if (all <= 60) return t("timer.minutes", { minutes: all });
  const [hours, minutes] = [Math.floor(all / 60), all % 60];
  return minutes ? t("timer.hoursMinutes", { hours, minutes }) : t("timer.hours", { hours });
}

/** What the timer is called: its phase in a focus session, else its own name. */
export function nameOf(timer: Timer): string {
  if (timer.focus?.phase === "longBreak") return t("timer.longBreak");
  if (isBreak(timer)) return t("timer.break");
  return timer.focus ? t("timer.modes.focus") : (timer.name ?? t("timer.modes.timer"));
}
