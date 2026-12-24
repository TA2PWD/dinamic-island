/** The texts of notes. */

import { t, type Language } from "../i18n/index.ts";
import { clockSaid, clockShortDay, clockWeekday } from "../island/clock.ts";
import { span } from "../timers/text.ts";
import { DAY, dateOf, type Repeat } from "./state.ts";

/** "22.00", "Yarın 09.00", "Çar 10.00", "5 Oca 09.00"; `near`: "20 dk sonra" once it is that near. */
export function whenText(at: number, now: number, language: Language, hour12: boolean, near = false): string {
  if (near && at > now) return t("notes.in", { span: span((at - now) * 60_000) });
  const date = dateOf(at);
  const time = clockSaid(date, language, hour12);
  const days = Math.floor(at / DAY) - Math.floor(now / DAY);
  if (days === 0) return time;
  if (days === 1) return t("notes.tomorrow", { time });
  if (days === -1) return t("notes.yesterday", { time });
  return `${days > 1 && days < 7 ? clockWeekday(date, language) : clockShortDay(date, language)} ${time}`;
}

/** The first of these days was a Monday. */
const MONDAY = new Date(2026, 0, 5, 12);
/** "Pzt"; Monday is 0. */
export const dayName = (day: number, language: Language) =>
  clockWeekday(new Date(MONDAY.getFullYear(), MONDAY.getMonth(), MONDAY.getDate() + day, 12), language);

/** "Her gün", "Sal, Cum" */
export function repeatText(repeat: Repeat, language: Language): string {
  return repeat.every === "week" ? repeat.days.map((day) => dayName(day, language)).join(", ") : t(`notes.repeat.${repeat.every}`);
}
