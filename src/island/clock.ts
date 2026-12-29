import type { Language } from "../i18n/index.ts";

/** Whose manner of writing dates each language follows. British for English: the day before the month, as in the design. */
const LOCALES: Record<Language, string> = { tr: "tr-TR", en: "en-GB" };

function formatsOf(language: Language) {
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALES[language], options);
  return {
    time: format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    time12: format({ hour: "numeric", minute: "2-digit", hourCycle: "h12" }),
    hour: format({ hour: "2-digit", hourCycle: "h23" }),
    hour12: format({ hour: "numeric", hourCycle: "h12" }),
    weekday: format({ weekday: "short" }),
    longWeekday: format({ weekday: "long" }),
    day: format({ day: "numeric", month: "short" }),
    date: format({ weekday: "long", day: "numeric", month: "long" }),
    longDay: format({ day: "numeric", month: "long" }),
    shortDate: format({ weekday: "short", day: "numeric", month: "short" }),
    month: format({ month: "long" }),
    fullDate: format({ weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    yearDay: format({ day: "numeric", month: "long", year: "numeric" }),
  };
}

// Making a format is slow, using one is not.
const made = new Map<Language, ReturnType<typeof formatsOf>>();

function formats(language: Language) {
  let found = made.get(language);
  if (!found) made.set(language, (found = formatsOf(language)));
  return found;
}

/** "20:09"; with `hour12` "ÖS 8:09", "8:09 pm" */
export function clockTime(now: Date, language: Language, hour12: boolean): string {
  const { time, time12 } = formats(language);
  return (hour12 ? time12 : time).format(now);
}

/** The Turkish endings for "at" and "until", by the last number said: "20.22'de", "21.29'da", "20.40'ta"; "02.00'ye". */
const AT = { ones: ["da", "de", "de", "te", "te", "te", "da", "de", "de", "da"], tens: ["da", "da", "de", "da", "ta", "de"] };
const UNTIL = { ones: ["a", "e", "ye", "e", "e", "e", "ya", "ye", "e", "a"], tens: ["a", "a", "ye", "a", "a", "ye"] };

/** The time inside a sentence: "20.22", "20:22". */
export function clockSaid(now: Date, language: Language, hour12: boolean): string {
  const time = clockTime(now, language, hour12);
  return language === "tr" ? time.replace(":", ".") : time;
}

function withEnding(now: Date, language: Language, hour12: boolean, { ones, tens }: typeof AT): string {
  const time = clockSaid(now, language, hour12);
  if (language !== "tr") return time;
  const hour = hour12 ? now.getHours() % 12 || 12 : now.getHours();
  const said = now.getMinutes() || hour;
  return `${time}'${said % 10 ? ones[said % 10] : tens[said / 10]}`;
}

/** Something happens then: "20.22'de", "20:22". */
export const clockAt = (now: Date, language: Language, hour12: boolean) => withEnding(now, language, hour12, AT);

/** Something lasts until then: "02.00'ye", "02:00". */
export const clockUntil = (now: Date, language: Language, hour12: boolean) => withEnding(now, language, hour12, UNTIL);

/** Only the hour: "21"; with `hour12` "ÖS 9", "9 pm". */
export function clockHour(now: Date, language: Language, hour12: boolean): string {
  const { hour, hour12: half } = formats(language);
  return (hour12 ? half : hour).format(now);
}

/** The clock of 12 hours in pieces, for drawing the sign for the half of the day smaller: "ÖS" first, or "pm" last. */
export function clockPieces(now: Date, language: Language): { text: string; sign: boolean }[] {
  const pieces: { text: string; sign: boolean }[] = [];
  for (const { type, value } of formats(language).time12.formatToParts(now)) {
    const sign = type === "dayPeriod";
    const last = pieces.at(-1);
    if (last && last.sign === sign) last.text += value;
    else pieces.push({ text: value, sign });
  }
  // The space between them is left to the style sheet.
  return pieces.map(({ text, sign }) => ({ text: text.trim(), sign }));
}

/** "Pzt 21 Ara", "Mon 21 Dec". On its own, Turkish formatting puts the weekday last. */
export function clockDay(now: Date, language: Language): string {
  const { weekday, day } = formats(language);
  return `${weekday.format(now)} ${day.format(now)}`;
}

/** The seven days of the week `now` is in, from Monday, each at noon. */
export function weekOf(now: Date): Date[] {
  const monday = now.getDate() - ((now.getDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), monday + i, 12));
}

export const isWeekend = (day: Date) => day.getDay() % 6 === 0;

/** "21 Aralık Pazartesi", "Monday 21 December" */
export const clockDate = (now: Date, language: Language) => formats(language).date.format(now);

/** "Pzt", "Mon" */
export const clockWeekday = (now: Date, language: Language) => formats(language).weekday.format(now);

/** "Pazartesi", "Monday" */
export const clockLongWeekday = (now: Date, language: Language) => formats(language).longWeekday.format(now);

/** "21 Aralık", "21 December" */
export const clockLongDay = (now: Date, language: Language) => formats(language).longDay.format(now);

/** "22 Ara Sal", "Tue, 22 Dec" */
export const clockShortDate = (now: Date, language: Language) => formats(language).shortDate.format(now);

/** "5 Oca", "5 Jan" */
export const clockShortDay = (now: Date, language: Language) => formats(language).day.format(now);

/** "Aralık", "December" */
export const clockMonth = (now: Date, language: Language) => formats(language).month.format(now);

/** "22 Aralık 2026 Salı", "Tuesday 22 December 2026" */
export const clockFullDate = (now: Date, language: Language) => formats(language).fullDate.format(now);

/** "21 Aralık 2025", "21 December 2025" */
export const clockYearDay = (now: Date, language: Language) => formats(language).yearDay.format(now);
