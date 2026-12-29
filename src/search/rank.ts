/** What fits the typed text among everything that is searched, and in which order it stands. Pure. */

import type { Entry } from "../calendar/state.ts";
import { isOver, startOf } from "../calendar/state.ts";
import type { Copy } from "../clipboard/state.ts";
import { fold } from "../fold.ts";
import type { Note } from "../notes/state.ts";
import { SETTINGS, SETTINGS_PAGES, type SettingsPage } from "./commands.ts";
import type { FoundApp, FoundFile, Rank } from "./state.ts";

/** The five of the search field, and all of them together. */
export const FILTERS = ["app", "file", "note", "copy", "event"] as const;
export type Filter = (typeof FILTERS)[number] | "all";

export type Found = { key: string; rank: Rank; opens: number } & (
  | { is: "app"; app: FoundApp }
  | { is: "file"; file: FoundFile }
  | { is: "note"; note: Note }
  | { is: "event"; event: Entry }
  | { is: "copy"; copy: Copy }
  | { is: "setting"; page: SettingsPage }
);

/** Between equals. */
const ORDER: Found["is"][] = ["app", "file", "note", "event", "setting", "copy"];

const beginsAWord = (name: string, word: string) => {
  for (let at = name.indexOf(word); at >= 0; at = name.indexOf(word, at + 1)) if (at === 0 || !/[\p{L}\p{N}]/u.test(name[at - 1])) return true;
  return false;
};

/**
 * How well a name fits: 0 is the name itself, 1 begins with what was typed, 2 has every word at the beginning of one of
 * its own, 3 only contains them. The same as in src-tauri/src/index.rs.
 */
export function rankOf(name: string, typed: string): Rank | null {
  const words = fold(typed).split(/\s+/).filter(Boolean);
  const all = fold(name);
  if (!words.length || !words.every((word) => all.includes(word))) return null;
  const whole = words.join(" ");
  if (all.startsWith(whole)) return /^(?:\.[^. ]{1,4})?$/.test(all.slice(whole.length)) ? 0 : 1;
  return words.every((word) => beginsAWord(all, word)) ? 2 : 3;
}

const nearer = (a: Rank, b: Rank | null): Rank => (b !== null && b < a ? b : a);

/** The open notes; what is only in their text comes last. */
export function findNotes(notes: readonly Note[], typed: string): Found[] {
  return notes.flatMap((note) => {
    const [title, whole] = [rankOf(note.title, typed), rankOf(`${note.title}\n${note.text}`, typed)];
    return whole === null || note.done !== null ? [] : [{ key: `note ${note.id}`, is: "note", note, rank: nearer(3, title), opens: 0 }];
  });
}

/** Those still to come, the next one first; one that repeats is there once. */
export function findEvents(entries: readonly Entry[], typed: string, now: number): Found[] {
  const seen = new Set<string>();
  return entries
    .filter(({ when }) => !isOver(when, now))
    .toSorted((a, b) => startOf(a.when) - startOf(b.when))
    .flatMap((event) => {
      const rank = rankOf(event.title, typed);
      if (rank === null || seen.has(event.title)) return [];
      seen.add(event.title);
      return [{ key: `event ${event.id}`, is: "event", event, rank, opens: 0 }];
    });
}

/** The newest first. What starts with the typed text by chance is no better than what contains it as a word. */
export function findCopies(copies: readonly Copy[], typed: string): Found[] {
  return copies.flatMap((copy) => {
    const rank = rankOf([copy.name, copy.title, copy.text].filter(Boolean).join("\n"), typed);
    return rank === null ? [] : [{ key: `copy ${copy.id}`, is: "copy", copy, rank: rank < 2 ? 2 : rank, opens: 0 }];
  });
}

/** The pages of the Windows settings, by their name in the interface or another word for them. */
export function findSettings(typed: string, nameOf: (page: SettingsPage) => string): Found[] {
  // One or two letters would fit half of them.
  if (typed.trim().length < 3) return [];
  return SETTINGS_PAGES.flatMap((page) => {
    const rank = rankOf(nameOf(page), typed) ?? (rankOf(`- ${SETTINGS[page]}`, typed) === 2 ? 2 : null);
    return rank === null || rank === 3 ? [] : [{ key: `setting ${page}`, is: "setting", page, rank, opens: 0 }];
  });
}

export function inOrder(all: readonly Found[]): Found[] {
  // Those of one kind keep their order: `toSorted` leaves equals as they are.
  return all.toSorted((a, b) => a.rank - b.rank || b.opens - a.opens || ORDER.indexOf(a.is) - ORDER.indexOf(b.is));
}

const kindOf = (found: Found) => (found.is === "file" && found.file.folder ? "folder" : found.is);

/** The best `room` of them. One of each kind comes before a second one of the same, unless it fits only by chance. */
export function varied(all: readonly Found[], room: number): Found[] {
  const ordered = inOrder(all);
  const [best] = ordered;
  if (!best) return [];
  const kinds = new Set([kindOf(best)]);
  const taken = new Set([best]);
  for (const found of ordered) {
    if (taken.size === room) break;
    if (found.rank === 3 || kinds.has(kindOf(found))) continue;
    kinds.add(kindOf(found));
    taken.add(found);
  }
  for (const found of ordered) if (taken.size < room) taken.add(found);
  return ordered.filter((found) => taken.has(found));
}
