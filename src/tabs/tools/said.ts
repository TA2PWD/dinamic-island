import { t, type Language, type TextKey } from "../../i18n/index.ts";
import { clockFullDate, clockLongDay, clockSaid, clockYearDay } from "../../island/clock.ts";
import { distance } from "./read.ts";

/** "15 sa 51 dk sonra", "12 dk önce" */
export function awaySaid(ms: number, now: number): string {
  const { future, days, hours, minutes } = distance(ms, now);
  if (!days && !hours && !minutes) return t(future ? "tools.when.soon" : "tools.when.justNow");
  let time: string;
  if (days >= 730) time = t("tools.when.years", { count: Math.floor(days / 365.25) });
  else if (days) time = t("tools.when.days", { count: days });
  else if (hours && minutes) time = t("tools.when.hoursMinutes", { hours, minutes });
  else time = hours ? t("tools.when.hours", { hours }) : t("tools.when.minutes", { minutes });
  return t(future ? "tools.when.future" : "tools.when.past", { time });
}

/** "22 Aralık 2026 Salı, 12.00" */
export const dateSaid = (ms: number, language: Language, hour12: boolean) => `${clockFullDate(new Date(ms), language)}, ${clockSaid(new Date(ms), language, hour12)}`;

/** "21 Aralık 18.57", and with the year when it is another one. */
export function shortDateSaid(ms: number, now: number, language: Language, hour12: boolean): string {
  const date = new Date(ms);
  const day = date.getFullYear() === new Date(now).getFullYear() ? clockLongDay(date, language) : clockYearDay(date, language);
  return `${day} ${clockSaid(date, language, hour12)}`;
}

export const numberSaid = (number: number, language: Language) => number.toLocaleString(language);

/** A text with a `count`, whose thousands are set apart: "20.000 öğe". */
export const countSaid = (key: TextKey, count: number, language: Language, values: Record<string, string> = {}) =>
  t(key, { count, ...values }).replace(String(count), numberSaid(count, language));
