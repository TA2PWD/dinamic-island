/**
 * Reads the time, the repeat and the tag out of a note such as "her salı ve cuma 9'da çöpü çıkar #ev", in the language
 * of the interface. The day and the time are read by the Calendar tab's reader. Pure. See docs/tabs/notes.md#the-sentence.
 */

import { TR_DAYS, TR_WEEKDAY, plain, readSentence } from "../calendar/sentence.ts";
import type { Language } from "../i18n/index.ts";
import { DAY, firstOf, repeatFrom, wallOf, type Repeat } from "./state.ts";

export interface Mark {
  from: number;
  until: number;
  kind: "time" | "tag";
}

export interface NoteRead {
  /** What is left without the time and the tag. */
  title: string;
  at: number | null;
  repeat: Repeat | null;
  tag: string | null;
  marks: Mark[];
}

const MORNING = 9 * 60;

type Found =
  | { every: "day" | "weekdays" | "year" }
  /** Without days: the one of the first time. */
  | { every: "week"; days: number[] }
  | { every: "month"; day: number | null };

type Rule = [pattern: string, read: (found: Record<string, string | undefined>) => Found | null];

const daysIn = (text: string, names: readonly string[], numbers: readonly number[]) => {
  const found = [...text.matchAll(new RegExp(names.join("|"), "g"))].map(([name]) => numbers[names.indexOf(name)]);
  return [...new Set(found)].toSorted((a, b) => a - b);
};

const monthly = (day: string | undefined): Found | null =>
  day === undefined ? { every: "month", day: null } : Number(day) >= 1 && Number(day) <= 31 ? { every: "month", day: Number(day) } : null;

const listOf = (day: string, and: string) => `${day}(?:(?:, ?|,? ${and} | )${day})*`;

const TR_NAME = `(?:${TR_DAYS.join("|")})`;
const TR: Rule[] = [
  ["(?:her )?hafta ?ici(?: her gun)?|her is gunu", () => ({ every: "weekdays" })],
  ["her hafta ?sonu|hafta ?sonlari", () => ({ every: "week", days: [5, 6] })],
  [`her (?<days>${listOf(TR_NAME, "ve")})(?: gunu| gunleri)?`, ({ days }) => ({ every: "week", days: daysIn(days!, TR_DAYS, TR_WEEKDAY) })],
  [`(?<days>${listOf(`${TR_NAME}l[ae]ri`, "ve")})`, ({ days }) => ({ every: "week", days: daysIn(days!, TR_DAYS, TR_WEEKDAY) })],
  [String.raw`her ay(?:in)? (?<day>\d{1,2})(?:'?[su]?[iu]n?(?:d[ae])?|'?[iu]nc[iu] gunu)`, ({ day }) => monthly(day)],
  // "her sabah 8'de": the reader of times needs the part of the day.
  ["her gun|her(?= (?:sabah|oglen?|aksam|gece)(?![a-z]))", () => ({ every: "day" })],
  ["her hafta", () => ({ every: "week", days: [] })],
  ["her ay", () => ({ every: "month", day: null })],
  ["her (?:yil|sene)", () => ({ every: "year" })],
];

const EN_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const EN_NAME = "(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)";
const EN_NUMBERS = [0, 1, 2, 3, 4, 5, 6];
const EN: Rule[] = [
  ["every weekday|(?:on )?weekdays", () => ({ every: "weekdays" })],
  ["every weekend|(?:on )?weekends", () => ({ every: "week", days: [5, 6] })],
  [`every (?<days>${listOf(EN_NAME, "and")})`, ({ days }) => ({ every: "week", days: daysIn(days!, EN_DAYS, EN_NUMBERS) })],
  [
    `(?:on )?(?<days>${listOf("(?:mon|tues|wednes|thurs|fri|satur|sun)days", "and")})`,
    ({ days }) => ({ every: "week", days: daysIn(days!, EN_DAYS, EN_NUMBERS) }),
  ],
  [String.raw`(?:every month|monthly) on (?:the )?(?<day>\d{1,2})(?:st|nd|rd|th)?`, ({ day }) => monthly(day)],
  [String.raw`every (?<day>\d{1,2})(?:st|nd|rd|th) of the month`, ({ day }) => monthly(day)],
  ["every day|daily", () => ({ every: "day" })],
  ["every week|weekly", () => ({ every: "week", days: [] })],
  ["every month|monthly", () => ({ every: "month", day: null })],
  ["every year|yearly", () => ({ every: "year" })],
];

const RULES = Object.fromEntries(
  Object.entries({ tr: TR, en: EN }).map(([language, rules]) => [
    language,
    rules.map(([pattern, read]) => ({ pattern: new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${pattern})(?![\p{L}\p{N}])`, "u"), read })),
  ]),
) as Record<Language, { pattern: RegExp; read: Rule[1] }[]>;

const TAG = /(?<![\p{L}\p{N}#&/])#([\p{L}\p{N}][\p{L}\p{N}_-]*)/u;

const blank = (text: string, from: number, until: number) => text.slice(0, from) + "\n".repeat(until - from) + text.slice(until);

/** The same or the next hour that begins, for a note of today without a time. */
const soon = (now: number) => Math.min((Math.floor(now / 60) + 1) * 60, (Math.floor(now / DAY) + 1) * DAY - 1);

export function readNote(text: string, now: Date, language: Language): NoteRead {
  const wall = wallOf(now);
  const marks: Mark[] = [];
  let rest = text;

  const tag = TAG.exec(rest);
  if (tag) {
    marks.push({ from: tag.index, until: tag.index + tag[0].length, kind: "tag" });
    rest = blank(rest, tag.index, tag.index + tag[0].length);
  }

  let found: Found | null = null;
  for (const { pattern, read } of RULES[language]) {
    const match = pattern.exec(plain(rest));
    found = match && read(match.groups ?? {});
    if (!match || !found) continue;
    const until = match.index + match[0].length;
    marks.push({ from: match.index, until, kind: "time" });
    rest = blank(rest, match.index, until);
    break;
  }

  const sentence = readSentence(rest, now, language);
  for (const [from, until] of sentence.marks) marks.push({ from, until, kind: "time" });
  const time = sentence.hours ? sentence.hours.from : null;
  const today = Math.floor(wall / DAY) * DAY;
  const day = sentence.day && Math.floor(wallOf(sentence.day) / DAY) * DAY;

  let at: number | null = null;
  let repeat: Repeat | null = null;
  if (found) {
    let from = (day ?? today) + (time ?? MORNING);
    if (found.every === "month" && found.day !== null) {
      repeat = { every: "month", day: found.day };
    } else {
      // Without a day of its own it starts with the first time that comes.
      if (day === null && from <= wall) from += DAY;
      repeat = repeatFrom(found.every, from, found.every === "week" ? found.days : []);
    }
    at = firstOf(repeat, from, wall);
  } else if (time !== null) {
    at = (day ?? today) + time;
    if (day === null && at <= wall) at += DAY;
  } else if (day !== null) {
    at = day + MORNING;
    if (day === today && at <= wall) at = soon(wall);
  }

  return { title: sentence.title, at, repeat, tag: tag?.[1] ?? null, marks: joined(text, marks) };
}

/** Marks of one kind with only a space between them are one: "yarın 9'da". */
function joined(text: string, marks: Mark[]): Mark[] {
  const all: Mark[] = [];
  for (const mark of marks.toSorted((a, b) => a.from - b.from)) {
    const last = all.at(-1);
    if (last?.kind === mark.kind && !text.slice(last.until, mark.from).trim()) last.until = mark.until;
    else all.push({ ...mark });
  }
  return all;
}

/** The tag being written just before the caret: "#ar" while its name goes on. */
export function typedTag(text: string, caret: number): { from: number; name: string } | null {
  const found = /(?:^|\s)#([\p{L}\p{N}_-]*)$/u.exec(text.slice(0, caret));
  return found && { from: caret - found[1].length - 1, name: found[1] };
}
