import type { Language } from "../i18n/index.ts";

/** Whose manner of writing dates each language follows. British for English: the day before the month, as in the design. */
const LOCALES: Record<Language, string> = { tr: "tr-TR", en: "en-GB" };

function formatsOf(language: Language) {
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALES[language], options);
  return {
    time: format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    time12: format({ hour: "numeric", minute: "2-digit", hourCycle: "h12" }),
    weekday: format({ weekday: "short" }),
    day: format({ day: "numeric", month: "short" }),
    date: format({ weekday: "long", day: "numeric", month: "long" }),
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

/** The Turkish ending for "at", by the last number said: "20.22'de", "21.29'da", "20.40'ta". */
const ONES = ["da", "de", "de", "te", "te", "te", "da", "de", "de", "da"];
const TENS = ["da", "da", "de", "da", "ta", "de"];

/** The time as it is written inside a sentence: "20.22'de", "20:22". */
export function clockAt(now: Date, language: Language, hour12: boolean): string {
  const time = clockTime(now, language, hour12);
  if (language !== "tr") return time;
  const hour = hour12 ? now.getHours() % 12 || 12 : now.getHours();
  const said = now.getMinutes() || hour;
  return `${time.replace(":", ".")}'${said % 10 ? ONES[said % 10] : TENS[said / 10]}`;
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

/** "21 Aralık Pazartesi", "Monday 21 December" */
export const clockDate = (now: Date, language: Language) => formats(language).date.format(now);
