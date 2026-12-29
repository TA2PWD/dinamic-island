/** The texts of times and lengths in the Search tab. */

import type { Entry } from "../calendar/state.ts";
import { startOf } from "../calendar/state.ts";
import { t, type Language } from "../i18n/index.ts";
import { clockLongDay, clockLongWeekday, clockSaid } from "../island/clock.ts";
import { digits } from "../timers/text.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const midnight = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
/** How many midnights lie between them; a day later is 1. */
const daysTo = (date: Date, now: Date) => Math.round((midnight(date) - midnight(now)) / (24 * HOUR));

export const capital = (text: string, language: Language) => text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
/** The title of something new: "kargoyu al" begins with a capital, "iPhone al" stays. */
export const titled = (text: string, language: Language) => (/^\p{Ll}(?!\p{Lu})/u.test(text) ? capital(text, language) : text);
const small = (text: string, language: Language) => text.charAt(0).toLocaleLowerCase(language) + text.slice(1);

/** "Bugün 17.30", "Yarın 09.00", "Çarşamba 10.00", "21 Ocak 10.00"; `inside` a line after a comma "bugün 17.30". */
export function whenText(date: Date, now: Date, language: Language, hour12: boolean, { timed = true, inside = false } = {}): string {
  const days = daysTo(date, now);
  const near = ({ [-1]: "search.yesterday", 0: "search.today", 1: "search.tomorrow" } as const)[days];
  let day = days > 1 && days < 7 ? clockLongWeekday(date, language) : clockLongDay(date, language);
  if (near) day = inside ? small(t(near), language) : t(near);
  return timed ? `${day} ${clockSaid(date, language, hour12)}` : day;
}

export function whenOfEvent({ when }: Entry, now: Date, language: Language, hour12: boolean): string {
  // One that has lasted for days stands under today.
  const start = new Date(when.kind === "days" ? Math.max(startOf(when), now.getTime()) : when.start);
  return whenText(start, now, language, hour12, { timed: when.kind === "timed" });
}

const relative = (language: Language) => new Intl.RelativeTimeFormat(language, { numeric: "auto" });

/** "bugün", "dün", "2 gün önce", "3 ay önce" */
export function dayAgo(at: number, now: Date, language: Language): string {
  const days = Math.max(0, -daysTo(new Date(at), now));
  // "2 gün önce" is plainer than "evvelsi gün".
  if (days > 1 && days < 30) return new Intl.RelativeTimeFormat(language).format(-days, "day");
  if (days < 2) return relative(language).format(-days, "day");
  return days < 365 ? relative(language).format(-Math.floor(days / 30), "month") : relative(language).format(-Math.floor(days / 365), "year");
}

/** "şimdi", "5 dakika önce", "2 saat önce", then as `dayAgo`. */
export function ago(at: number, now: Date, language: Language): string {
  const past = now.getTime() - at;
  if (past < MINUTE) return relative(language).format(0, "second");
  if (past < HOUR) return relative(language).format(-Math.floor(past / MINUTE), "minute");
  return past < 24 * HOUR ? relative(language).format(-Math.floor(past / HOUR), "hour") : dayAgo(at, now, language);
}

/** What a timer is and how long it lasts: "25 dakikalık odak", "1 saatlik zamanlayıcı", "05:30 çay". */
export function timerText(length: number, what: string): string {
  const minutes = length / MINUTE;
  if (minutes >= 60 && Number.isInteger(minutes / 60)) return t("search.timer.hours", { hours: minutes / 60, what });
  if (Number.isInteger(minutes) && minutes < 120) return t("search.timer.minutes", { minutes, what });
  return t("search.timer.other", { time: digits(Math.round(length / 1000)), what });
}

/** By its address; `null` for one that is not known. */
export function meetingOf(link: string): string | null {
  const host = URL.parse(link)?.hostname ?? "";
  if (host === "meet.google.com") return "Google Meet";
  if (/^teams\.(?:microsoft|live)\.com$/.test(host)) return "Microsoft Teams";
  return /(?:^|\.)zoom\.us$/.test(host) ? "Zoom" : null;
}
