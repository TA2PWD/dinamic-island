/**
 * Reads the day and the time out of a sentence such as "Diş randevusu yarın 14.00", in the language of the
 * interface. Pure. See docs/tabs/calendar.md#the-sentence.
 */

import type { Language } from "../i18n/index.ts";
import { later, type Hours } from "./state.ts";

export interface Sentence {
  /** What is left without the day and the time. */
  title: string;
  /** Where the day and the time are written: from, until. */
  marks: [number, number][];
  day: Date | null;
  /** `undefined` when nothing is said, `null` for the whole day. */
  hours: Hours | undefined;
}

const DAY = 24 * 60;
const HALF = DAY / 2;
const HOUR = 60;

/** Letters without their marks, one for one, so that "yarin" is read too and the places stay the same. */
const PLAIN: Record<string, string> = { ı: "i", İ: "i", ş: "s", ç: "c", ğ: "g", ö: "o", ü: "u", â: "a", î: "i", "’": "'" };
export function plain(text: string): string {
  return text.replace(/[^]/g, (letter) => {
    const small = letter.toLowerCase();
    return PLAIN[letter] ?? PLAIN[small] ?? (small.length === 1 ? small : letter);
  });
}

type Groups = Record<string, string | undefined>;
/** `false`: it only looked like one. */
type Rule = [pattern: string, read: (found: Groups, reading: Reading) => boolean | void];

/** What was found so far. */
interface Reading {
  now: Date;
  day: Date | null;
  /** A weekday that may be today: the next one, if its time has passed. */
  repeats: boolean;
  from: number | null;
  to: number | null;
  length: number | null;
  allDay: boolean;
}

/** The time of day a word says: after noon, before it, or nothing. */
type Half = "am" | "pm" | "night" | null;

/** Minutes after midnight, or `null` if it is no time. An hour from 1 to 6 alone is in the afternoon; "03" is not. */
function clock(hour: string, minute: string | undefined, half: Half): number | null {
  let hours = Number(hour);
  const minutes = Number(minute ?? 0);
  if (hours > 23 || minutes > 59) return null;
  if (half === "pm" && hours < 12) hours += 12;
  else if (half === "am" && hours === 12) hours = 0;
  else if (half === "night" && hours >= 6 && hours <= 12) hours = (hours + 12) % 24;
  else if (half === null && hours >= 1 && hours <= 6 && hour[0] !== "0") hours += 12;
  return hours * HOUR + minutes;
}

/** The end of "9-5" or "22-02": the first such time after the start. */
function endAfter(start: number, hour: string, minute: string | undefined, half: Half): number | null {
  const hours = Number(hour);
  const minutes = Number(minute ?? 0);
  if (hours > 24 || minutes > 59) return null;
  const said = half ? clock(hour, minute, half) : hours * HOUR + minutes;
  if (said === null) return null;
  const ways = half || hours > 12 ? [said, said + DAY] : [said, said + HALF, said + DAY];
  return ways.find((way) => way > start) ?? null;
}

function setTime(reading: Reading, from: number | null, to: number | null = null): boolean {
  if (from === null || reading.from !== null) return false;
  reading.from = from;
  reading.to = to;
  return true;
}

function setDay(reading: Reading, day: Date | null): boolean {
  if (!day || reading.day) return false;
  reading.day = day;
  return true;
}

/** A date of this year, or of the next one if it has passed. */
function dateOf(now: Date, day: number, month: number, year?: string): Date | null {
  const given = year ? Number(year.length === 2 ? `20${year}` : year) : now.getFullYear();
  const found = new Date(given, month, day, 12);
  if (found.getMonth() !== month || found.getDate() !== day) return null;
  return !year && found < later(now, 0) ? dateOf(now, day, month, String(given + 1)) : found;
}

/** The weekday (0 is Monday) in the week `weeks` after this one. */
const inWeek = (now: Date, weekday: number, weeks: number) => later(now, weekday - ((now.getDay() + 6) % 7) + 7 * weeks);

/** The next such weekday; today counts. Beside a date, as in "Cuma 25 Aralık", it only says the same again. */
function nextWeekday(reading: Reading, weekday: number): boolean {
  if (reading.day) return !reading.repeats && (reading.day.getDay() + 6) % 7 === weekday;
  const ahead = (weekday - ((reading.now.getDay() + 6) % 7) + 7) % 7;
  if (!setDay(reading, later(reading.now, ahead))) return false;
  reading.repeats = ahead === 0;
  return true;
}

/** So long from now, on the clock. */
function fromNow(reading: Reading, minutes: number): boolean {
  if (reading.day || reading.from !== null) return false;
  const at = new Date(reading.now.getTime() + minutes * 60_000);
  reading.day = later(at, 0);
  reading.from = at.getHours() * HOUR + at.getMinutes();
  return true;
}

const lasts = (reading: Reading, minutes: number) => {
  if (reading.length !== null || minutes <= 0) return false;
  reading.length = minutes;
  return true;
};

/** "25/12", "25.12.2026". "14.30" is a time, so points alone need a number that is none. */
const NUMBERS: Rule = [
  String.raw`(?<day>\d{1,2})(?<sign>[./])(?<month>\d{1,2})(?:\k<sign>(?<year>\d{4}|\d{2}))?`,
  ({ day, sign, month, year }, reading) => {
    if (sign === "." && !year && Number(day) < 24 && Number(month) < 60) return false;
    return Number(month) >= 1 && Number(month) <= 12 && setDay(reading, dateOf(reading.now, Number(day), Number(month) - 1, year));
  },
];

const indexIn = (names: readonly string[], found: string | undefined) => names.findIndex((name) => found?.startsWith(name));

// Turkish, without the marks of its letters. What starts like another one comes after it: "cumartesi", "cuma".
export const TR_DAYS = ["pazartesi", "sali", "carsamba", "persembe", "cumartesi", "cuma", "pazar"];
export const TR_WEEKDAY = [0, 1, 2, 3, 5, 4, 6];
const TR_MONTHS = ["ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik"];
const TR_DAY = `(?<weekday>${TR_DAYS.join("|")})(?:y?[ea])?(?: gunu(?:ne)?)?`;
const TR_PART = "(?<part>sabah|ogleden sonra|ogleden once|oglen|ogle|aksamustu|aksam|gece|oo|os)";
const TR_AT = "(?:'?[dt][ea])";
const TR_TO = "(?:'?(?:y?[ea]))";
// "ÖÖ" and "ÖS" are how the clock of 12 hours writes the halves of the day.
const TR_HALVES: Record<string, Half> = { sabah: "am", oo: "am", "ogleden once": "am", gece: "night" };
const trHalf = (part: string | undefined): Half => (part ? (TR_HALVES[part] ?? "pm") : null);
const trWeekday = (found: string | undefined) => TR_WEEKDAY[indexIn(TR_DAYS, found)];
/** "9 bucuk" is half past nine. */
const minutesOf = (minute: string | undefined, half: string | undefined) => minute ?? (half ? "30" : undefined);

const TR: Rule[] = [
  [String.raw`(?:tum|butun) gun(?: boyu)?`, (_, reading) => void (reading.allDay = true)],
  [
    String.raw`(?<day>\d{1,2}) (?<month>${TR_MONTHS.join("|")})(?: (?<year>\d{4}))?(?:${TR_AT}|${TR_TO})?`,
    ({ day, month, year }, r) => setDay(r, dateOf(r.now, Number(day), indexIn(TR_MONTHS, month), year)),
  ],
  NUMBERS,
  [String.raw`(?<count>\d{1,3}) gun sonra`, ({ count }, r) => setDay(r, later(r.now, Number(count)))],
  [String.raw`(?<count>\d{1,2}) hafta sonra`, ({ count }, r) => setDay(r, later(r.now, 7 * Number(count)))],
  [String.raw`(?<count>\d{1,3}) (?<unit>saat|dk|dakika) sonra`, ({ count, unit }, r) => fromNow(r, Number(count) * (unit === "saat" ? HOUR : 1))],
  ["bugun", (_, r) => setDay(r, later(r.now, 0))],
  ["yarin", (_, r) => setDay(r, later(r.now, 1))],
  ["obur gun", (_, r) => setDay(r, later(r.now, 2))],
  [`(?:haftaya|gelecek hafta|onumuzdeki hafta) ${TR_DAY}`, ({ weekday }, r) => setDay(r, inWeek(r.now, trWeekday(weekday), 1))],
  ["haftaya(?: bugun)?|gelecek hafta|onumuzdeki hafta", (_, r) => setDay(r, later(r.now, 7))],
  [`(?:bu |gelecek |onumuzdeki )?${TR_DAY}`, ({ weekday }, r) => nextWeekday(r, trWeekday(weekday))],
  [
    String.raw`(?:${TR_PART} )?(?:saat )?(?<h>\d{1,2})(?:[.:](?<m>\d{2}))?(?: ?[-–—] ?|'?[dt][ea]n )(?:o[os] )?(?<h2>\d{1,2})(?:[.:](?<m2>\d{2}))?(?:${TR_AT}|${TR_TO})?(?: (?:arasi(?:nda)?|kadar))?`,
    ({ part, h, m, h2, m2 }, r) => {
      const start = clock(h!, m, trHalf(part));
      const end = start === null ? null : endAfter(start, h2!, m2, null);
      return end !== null && setTime(r, start, end);
    },
  ],
  [
    String.raw`(?:${TR_PART} )?(?:saat )?(?<h>\d{1,2})[.:](?<m>\d{2})${TR_AT}?`,
    ({ part, h, m }, r) => setTime(r, clock(h!, m, trHalf(part))),
  ],
  [
    String.raw`(?:${TR_PART} )?saat (?<h>\d{1,2})(?<half> bucuk)?${TR_AT}?`,
    ({ part, h, half }, r) => setTime(r, clock(h!, minutesOf(undefined, half), trHalf(part))),
  ],
  [
    String.raw`${TR_PART} (?<h>\d{1,2})(?<half> bucuk)?${TR_AT}?(?! (?:kisi|saat|dk|dakika|gun))`,
    ({ part, h, half }, r) => setTime(r, clock(h!, minutesOf(undefined, half), trHalf(part))),
  ],
  [
    String.raw`(?<h>\d{1,2})(?<half> bucuk)?${TR_AT}`,
    ({ h, half }, r) => setTime(r, clock(h!, minutesOf(undefined, half), null)),
  ],
  ["oglen", (_, r) => setTime(r, HALF)],
  ["(?<half>yarim|bir) saat", ({ half }, r) => lasts(r, half === "bir" ? HOUR : HOUR / 2)],
  [
    String.raw`(?<h>\d{1,2})(?<half> bucuk|[.,]5)? saat(?: (?<m>\d{1,2}) (?:dk|dakika))?(?! (?:sonra|once))`,
    ({ h, half, m }, r) => lasts(r, Number(h) * HOUR + (half ? HOUR / 2 : 0) + Number(m ?? 0)),
  ],
  [String.raw`(?<m>\d{1,3}) (?:dk|dakika)(?! (?:sonra|once))`, ({ m }, r) => lasts(r, Number(m))],
];

const EN_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const EN_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
// "sat" and "sun" alone are words too.
const EN_DAY = "(?<weekday>mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|saturday|sunday)";
const EN_MONTH =
  "(?<month>jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const EN_HALF = (name: string) => String.raw`(?: ?(?<${name}>[ap])\.?m\.?)`;
const enHalf = (sign: string | undefined): Half => (sign === "a" ? "am" : sign === "p" ? "pm" : null);
const UNIT = "(?<unit>h(?:ou)?rs?|hours?|h|min(?:ute)?s?)";
const unitOf = (unit: string | undefined) => (unit?.startsWith("h") ? HOUR : 1);
const enDate: Rule[1] = ({ day, month, year }, r) => setDay(r, dateOf(r.now, Number(day), indexIn(EN_MONTHS, month), year));

const EN: Rule[] = [
  ["all[ -]day|the whole day", (_, reading) => void (reading.allDay = true)],
  [String.raw`(?:on )?(?:the )?(?<day>\d{1,2})(?:st|nd|rd|th)?(?: of)? ${EN_MONTH}(?:,? (?<year>\d{4}))?`, enDate],
  [String.raw`(?:on )?${EN_MONTH} (?<day>\d{1,2})(?:st|nd|rd|th)?(?:,? (?<year>\d{4}))?`, enDate],
  NUMBERS,
  [String.raw`in (?<count>\d{1,3}) days?`, ({ count }, r) => setDay(r, later(r.now, Number(count)))],
  [String.raw`in (?<count>\d{1,2}) weeks?`, ({ count }, r) => setDay(r, later(r.now, 7 * Number(count)))],
  [String.raw`in (?<count>\d{1,3}) ?${UNIT}`, ({ count, unit }, r) => fromNow(r, Number(count) * unitOf(unit))],
  ["(?:the )?day after tomorrow", (_, r) => setDay(r, later(r.now, 2))],
  ["today|tonight", (_, r) => setDay(r, later(r.now, 0))],
  ["tomorrow", (_, r) => setDay(r, later(r.now, 1))],
  [`next ${EN_DAY}|${EN_DAY.replace("weekday", "other")} next week`, ({ weekday, other }, r) => setDay(r, inWeek(r.now, indexIn(EN_DAYS, weekday ?? other), 1))],
  ["next week", (_, r) => setDay(r, later(r.now, 7))],
  [`(?:on |this )?${EN_DAY}`, ({ weekday }, r) => nextWeekday(r, indexIn(EN_DAYS, weekday))],
  [
    String.raw`(?<lead>from |at )?(?<h>\d{1,2})(?:[.:](?<m>\d{2}))?${EN_HALF("half")}?(?: ?(?<dash>[-–—]) ?| (?:to|until|till) )(?<h2>\d{1,2})(?:[.:](?<m2>\d{2}))?${EN_HALF("half2")}?`,
    ({ lead, h, m, half, dash, h2, m2, half2 }, r) => {
      // "9 to 10" may be a number of people.
      if (!dash && !lead && !m && !half && !half2) return false;
      const end = enHalf(half2);
      // "2-3pm": both are; "11-1pm": only the end is.
      const shared = !half && end ? clock(h!, m, end) : null;
      const last = shared === null ? null : clock(h2!, m2, end);
      let start = shared !== null && last !== null && shared < last ? shared : clock(h!, m, enHalf(half) ?? (end ? "am" : null));
      if (start === null) start = clock(h!, m, null);
      const until = start === null ? null : endAfter(start, h2!, m2, end);
      return until !== null && setTime(r, start, until);
    },
  ],
  [String.raw`(?:at )?(?<h>\d{1,2})[.:](?<m>\d{2})${EN_HALF("half")}?`, ({ h, m, half }, r) => setTime(r, clock(h!, m, enHalf(half)))],
  [String.raw`(?:at )?(?<h>\d{1,2})${EN_HALF("half")}`, ({ h, half }, r) => setTime(r, clock(h!, undefined, enHalf(half)))],
  [String.raw`at (?<h>\d{1,2})`, ({ h }, r) => setTime(r, clock(h!, undefined, null))],
  ["(?:at )?noon", (_, r) => setTime(r, HALF)],
  ["for (?<half>half an|an) hour", ({ half }, r) => lasts(r, half === "an" ? HOUR : HOUR / 2)],
  [String.raw`for (?<count>\d{1,3})(?<half>\.5)? ?${UNIT}`, ({ count, half, unit }, r) => lasts(r, (Number(count) + (half ? 0.5 : 0)) * unitOf(unit))],
];

const RULES = Object.fromEntries(
  Object.entries({ tr: TR, en: EN }).map(([language, rules]) => [
    language,
    rules.map(([pattern, read]) => ({ pattern: new RegExp(String.raw`(?<![\p{L}\p{N}.:/])(?:${pattern})(?![\p{L}\p{N}])`, "gu"), read })),
  ]),
) as Record<Language, { pattern: RegExp; read: Rule[1] }[]>;

export function readSentence(text: string, now: Date, language: Language): Sentence {
  const reading: Reading = { now, day: null, repeats: false, from: null, to: null, length: null, allDay: false };
  let rest = plain(text);
  let marks: { at: [number, number]; length: boolean }[] = [];
  for (const { pattern, read } of RULES[language]) {
    for (const found of rest.matchAll(pattern)) {
      const before = reading.length;
      if (read(found.groups ?? {}, reading) === false) continue;
      const end = found.index + found[0].length;
      marks.push({ at: [found.index, end], length: reading.length !== before });
      // Read once: what comes later does not see it any more.
      rest = rest.slice(0, found.index) + "\n".repeat(found[0].length) + rest.slice(end);
    }
  }
  // How long something lasts says nothing without its start.
  if (reading.from === null) marks = marks.filter(({ length }) => !length);

  let hours: Hours | undefined;
  if (reading.from !== null) hours = { from: reading.from, to: reading.to ?? reading.from + (reading.length ?? HOUR) };
  else if (reading.allDay) hours = null;
  if (reading.repeats && hours && hours.from <= now.getHours() * HOUR + now.getMinutes()) reading.day = later(now, 7);

  const places = marks.map(({ at }) => at).sort((a, b) => a[0] - b[0]);
  let title = "";
  let last = 0;
  for (const [from, until] of [...places, [text.length, text.length]]) {
    title += `${text.slice(last, from)} `;
    last = until;
  }
  return { title: title.replace(/\s+/g, " ").replace(/^[\s,–-]+|[\s,–-]+$/g, ""), marks: places, day: reading.day, hours };
}

/** A day typed on its own; a number alone is a day of this month, or of the next one. */
export function readDay(text: string, now: Date, language: Language): Date | null {
  // "22 Ara Sal", as the chip itself writes it.
  const short = language === "tr" && /^\s*(\d{1,2}) (\p{L}{3})(?!\p{L})/u.exec(plain(text));
  const month = short ? TR_MONTHS.findIndex((name) => name.startsWith(short[2])) : -1;
  if (short && month >= 0) return dateOf(now, Number(short[1]), month);
  const only = /^\s*(\d{1,2})\s*$/.exec(text);
  if (!only) return readSentence(text, now, language).day;
  const day = Number(only[1]);
  const found = new Date(now.getFullYear(), now.getMonth() + (day < now.getDate() ? 1 : 0), day, 12);
  return found.getDate() === day ? found : null;
}

/** A time typed on its own; a number alone is an hour. `undefined` when it is none. */
export function readHours(text: string, now: Date, language: Language): Hours | undefined {
  const only = /^\s*(\d{1,2})\s*$/.exec(text);
  if (!only) return readSentence(text, now, language).hours;
  const from = clock(only[1], undefined, null);
  return from === null ? undefined : { from, to: from + HOUR };
}
