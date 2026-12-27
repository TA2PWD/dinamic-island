/** The notes as src-tauri/src/notes.rs tells them, and what is read from them. Pure. */

import { plain } from "../calendar/sentence.ts";

export const COLOURS = ["yellow", "orange", "green", "blue", "purple", "pink", "grey"] as const;
export type Colour = (typeof COLOURS)[number];

/** Days of the week count from Monday, 0. */
export type Repeat =
  | { every: "day" | "weekdays" }
  | { every: "week"; days: number[] }
  | { every: "month"; day: number }
  | { every: "year"; month: number; day: number };

export interface NoteFile {
  id: number;
  name: string;
  bytes: number;
}

export interface Tag {
  id: number;
  name: string;
  colour: Colour;
}

export interface Note {
  id: number;
  title: string;
  text: string;
  tag: number | null;
  /** What the clock on the wall shows then, in minutes since the start of 1970; see `wallOf`. */
  at: number | null;
  repeat: Repeat | null;
  /** When it was ticked, in milliseconds. */
  done: number | null;
  made: number;
  files: NoteFile[];
  snoozed: number | null;
  /** Reminded of, and not answered yet. */
  asks: boolean;
}

/** The same as `Shown` in notes.rs. */
export interface Notes {
  notes: Note[];
  tags: Tag[];
  /** The view open last. */
  folders: boolean;
  /** The title of the note deleted last, while it can be brought back. */
  deleted: string | null;
  /** The Google account where the notes live; `null`: only on this computer. */
  home: { account: string; synced: number | null; in_calendar: boolean } | null;
  /** On the way to another home. */
  moving: boolean;
  problem: "ended" | "permission" | "turned-off" | "full" | "service" | null;
  /** How many notes Google does not have the latest of. */
  unsent: number;
  /** Another program has the list open: only what was written since the start is here, and only that reminds. */
  locked: boolean;
}

/** The same as `Action` in notes.rs. */
export type NotesAction =
  | { do: "tick"; id: number; done: boolean }
  | { do: "snooze" | "answer" | "delete" | "delete-tag"; id: number }
  | { do: "seen" | "look" | "undo" | "stay" | "sync" }
  | { do: "add-files"; id: number; files: number[] }
  | { do: "remove-file"; id: number; file: number }
  | { do: "open-file"; file: number }
  | { do: "view"; folders: boolean }
  | { do: "live"; account: string | null }
  | { do: "in-calendar"; on: boolean };

/** The same as `Draft` in notes.rs. */
export interface NoteDraft {
  id: number | null;
  title: string;
  text: string;
  tag: number | null;
  /** The name of a tag that may not be there yet; goes before `tag`. */
  tag_name: string | null;
  at: number | null;
  repeat: Repeat | null;
  files: number[];
}

/** What was picked or dropped, with its files copied for a note; the same as in notes.rs. */
export interface Staged {
  files: NoteFile[];
  /** How many files were folders, too large or unreadable. */
  refused: number;
  /** A text or a link that was dropped. */
  text: string | null;
  /** The words of the link. */
  title: string | null;
}

export const NO_NOTES: Notes = {
  notes: [],
  tags: [],
  folders: false,
  deleted: null,
  home: null,
  moving: false,
  problem: null,
  unsent: 0,
  locked: false,
};

export const DAY = 24 * 60;
/** A note whose time is this near stands out, in minutes. */
const NEAR = 60;

/** What the clock shows at a moment, in minutes since the start of 1970. */
export const wallOf = (date: Date) =>
  Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes()) / 60_000);

/** The moment the clock shows that. */
export function dateOf(wall: number): Date {
  const utc = new Date(wall * 60_000);
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate(), utc.getUTCHours(), utc.getUTCMinutes());
}

/** When it reminds: at its time, or later once snoozed. */
export const timeOf = ({ at, snoozed }: Note) => snoozed ?? at;

export type Nearness = "past" | "near" | null;

export function nearnessOf(note: Note, now: number): Nearness {
  const at = timeOf(note);
  if (at === null || note.done !== null) return null;
  if (at <= now) return "past";
  return at - now <= NEAR ? "near" : null;
}

/** Overdue, then the next ones, then those without a time, the newest first; the done ones last. */
export function sorted(notes: readonly Note[]): Note[] {
  const place = (note: Note) => (note.done !== null ? 2 : note.at === null ? 1 : 0);
  return notes.toSorted((a, b) => {
    const by = place(a) - place(b);
    if (by) return by;
    if (a.done !== null) return (b.done ?? 0) - a.done;
    return a.at === null ? b.made - a.made : (timeOf(a) ?? 0) - (timeOf(b) ?? 0);
  });
}

export interface Folder {
  /** `null`: the notes without a tag. */
  tag: Tag | null;
  notes: Note[];
  /** The note whose time comes next, or came first if it is overdue. */
  next: Note | null;
}

/** One for each tag, and one for the notes without a tag if there are any. */
export function foldersOf({ notes, tags }: Pick<Notes, "notes" | "tags">): Folder[] {
  const all = sorted(notes);
  const folder = (tag: Tag | null): Folder => {
    const own = all.filter((note) => note.tag === (tag?.id ?? null));
    return { tag, notes: own, next: own.find((note) => note.at !== null && note.done === null) ?? null };
  };
  const untagged = folder(null);
  return [...tags.map(folder), ...(untagged.notes.length ? [untagged] : [])];
}

/** How two names of tags are compared; the same as `plain_name` in notes.rs. */
const sameName = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export const tagNamed = (tags: readonly Tag[], name: string) => tags.find((tag) => sameName(tag.name) === sameName(name));

/** The tags whose name has what was typed after the "#", those that start with it first. */
export function tagsLike(tags: readonly Tag[], typed: string): Tag[] {
  const bare = (name: string) => plain(name).replace(/[^\p{L}\p{N}]/gu, "");
  const wanted = bare(typed);
  const at = (tag: Tag) => bare(tag.name).indexOf(wanted);
  return tags.filter((tag) => at(tag) >= 0).toSorted((a, b) => Math.sign(at(a)) - Math.sign(at(b)));
}

/** A name as it stands in a sentence: "Ev işleri" is "#Ev_işleri". */
export const hashOf = ({ name }: Tag) => `#${name.replace(/[^\p{L}\p{N}]+/gu, "_")}`;

/** The first colour that no tag has, or the one used least. */
export function freeColour(tags: readonly Tag[]): Colour {
  const used = (colour: Colour) => tags.filter((tag) => tag.colour === colour).length;
  return COLOURS.toSorted((a, b) => used(a) - used(b))[0];
}

/** "PDF", for the tile of a file. */
export const endingOf = (name: string) => /[^.]\.([\p{L}\d]{1,4})$/u.exec(name)?.[1].toUpperCase() ?? null;

const PICTURES = new Set(["AVIF", "BMP", "GIF", "HEIC", "JFIF", "JPEG", "JPG", "PNG", "TIFF", "WEBP"]);
export const isPicture = (name: string) => PICTURES.has(/\.(\w+)$/.exec(name)?.[1].toUpperCase() ?? "");

/** The name of a file without its ending: the title of a note made by dropping it. */
export const titleOfFile = (name: string) => name.replace(/(?<=.)\.[^.]*$/, "");

/** The same as `LONGEST_TITLE` in notes.rs. */
const LONGEST_TITLE = 200;

/** A text copied elsewhere as a note: its first line is the title, unless it is too long for one. */
export function noteOfText(text: string): Pick<NoteDraft, "title" | "text"> {
  const [title, ...rest] = text.trim().split(/\r?\n/);
  return { title, text: title.length > LONGEST_TITLE ? text.trim() : rest.join("\n").trim() };
}

/** The new note that dropping it makes; `null` when nothing of it was taken. */
export function draftOf({ files, text, title }: Staged, tag: number | null = null): NoteDraft | null {
  let words = { title: files.length ? titleOfFile(files[0].name) : "", text: "" };
  if (text) words = title ? { title, text } : noteOfText(text);
  if (!files.length && !text) return null;
  return { ...words, id: null, tag, tag_name: null, at: null, repeat: null, files: files.map(({ id }) => id) };
}

/** Monday is 0. */
export const weekdayOf = (wall: number) => (((Math.floor(wall / DAY) + 3) % 7) + 7) % 7;

/** The same repeat from another first time: "every month" follows the day it starts on. */
export function repeatFrom(every: Repeat["every"], at: number, days: readonly number[] = []): Repeat {
  const date = dateOf(at);
  switch (every) {
    case "week":
      return { every, days: days.length ? days.toSorted((a, b) => a - b) : [weekdayOf(at)] };
    case "month":
      return { every, day: date.getDate() };
    case "year":
      return { every, month: date.getMonth() + 1, day: date.getDate() };
    default:
      return { every };
  }
}

function isOn(repeat: Repeat, wall: number): boolean {
  const date = dateOf(wall);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const falls = (day: number) => date.getDate() === Math.min(day, lastDay);
  switch (repeat.every) {
    case "day":
      return true;
    case "weekdays":
      return weekdayOf(wall) < 5;
    case "week":
      return repeat.days.includes(weekdayOf(wall));
    case "month":
      return falls(repeat.day);
    case "year":
      return date.getMonth() + 1 === repeat.month && falls(repeat.day);
  }
}

/** The first time of a repeat after `now`, not before the day of `from` and at its hour. */
export function firstOf(repeat: Repeat, from: number, now: number): number {
  for (let at = from; at < from + 367 * DAY; at += DAY) if (at > now && isOn(repeat, at)) return at;
  return from;
}
