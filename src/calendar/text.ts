/** The texts of calendars and events. */

import type { Account } from "../google/state.ts";
import { t, type Language } from "../i18n/index.ts";
import { clockDate, clockLongWeekday, clockSaid } from "../island/clock.ts";
import { span } from "../timers/text.ts";
import { dayOf, isSameDay, later, startOf, type Calendar, type When } from "./state.ts";

const MINUTE = 60_000;

/** "20.20 – 21.20", or that it lasts all day. */
export function hoursText(when: When, language: Language, hour12: boolean): string {
  if (when.kind === "days") return t("calendar.allDay");
  return `${clockSaid(new Date(when.start), language, hour12)} – ${clockSaid(new Date(when.end), language, hour12)}`;
}

/** "21 Aralık Pazartesi, 20.20 – 21.20"; both days when it ends on another one. */
export function whenText(when: When, language: Language, hour12: boolean): string {
  const date = (day: Date) => clockDate(day, language);
  if (when.kind === "days") {
    const [first, last] = [dayOf(when.first), later(dayOf(when.until), -1)];
    return isSameDay(first, last) ? `${date(first)}, ${t("calendar.allDay")}` : `${date(first)} – ${date(last)}`;
  }
  const [start, end] = [new Date(when.start), new Date(when.end)];
  if (isSameDay(start, end)) return `${date(start)}, ${hoursText(when, language, hour12)}`;
  const time = (at: Date) => clockSaid(at, language, hour12);
  return `${date(start)}, ${time(start)} – ${date(end)}, ${time(end)}`;
}

/** An event seen from a day of the week: "Perşembe 14.00", or only the day. */
export function whenOnDay(when: When, day: Date, language: Language, hour12: boolean): string {
  const weekday = clockLongWeekday(day, language);
  const starts = when.kind === "timed" && isSameDay(new Date(when.start), day);
  return starts ? `${weekday} ${clockSaid(new Date(when.start), language, hour12)}` : weekday;
}

const minutesUntil = (when: When, now: number) => Math.ceil((startOf(when) - now) / MINUTE);

/** "10 dk sonra" */
export const until = (when: When, now: number) => t("calendar.in", { span: span(Math.max(1, minutesUntil(when, now)) * MINUTE) });

/** The time left on the row of an event that is about to start: "10 dk", or that it is now. */
export function leftText(when: When, now: number): string {
  const minutes = minutesUntil(when, now);
  return minutes > 0 ? t("calendar.minutes", { minutes }) : t("calendar.now");
}

/** "10 dk önce"; `null`: no reminder. */
export function reminderText(minutes: number | null): string {
  if (minutes === null) return t("calendar.form.noReminder");
  if (minutes === 0) return t("calendar.form.atStart");
  return minutes === 24 * 60 ? t("calendar.form.dayBefore") : t("calendar.form.before", { span: span(minutes * MINUTE) });
}

export const accountName = ({ work }: Account) => t(work ? "calendar.workAccount" : "calendar.personalAccount");

/** Google names the main calendar after the address; here it is named by what it is for, unless two would be the same. */
export function calendarName(calendar: Calendar, accounts: readonly Account[]): string {
  if (calendar.account === null) return t("calendar.computer");
  const account = accounts.find(({ id }) => id === calendar.account);
  if (!calendar.primary || !account || calendar.name !== account.address) return calendar.name;
  if (accounts.filter(({ work }) => work === account.work).length > 1) return account.address;
  return t(account.work ? "calendar.work" : "calendar.personal");
}

/** "2 dk önce eşitlendi" */
export function syncedText(synced: number, now: number): string {
  const minutes = Math.floor((now - synced) / MINUTE);
  return minutes < 1 ? t("calendar.accounts.syncedNow") : t("calendar.accounts.synced", { age: span(minutes * MINUTE) });
}

