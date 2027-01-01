import { sorted, type Note } from "../../notes/state.ts";

/** A note that is shown as it was for a moment longer. `until`: on the clock of `performance.now`. */
export interface Held {
  note: Note;
  why: "ticked" | "deleted";
  until: number;
}

/** A note as its card shows it. */
export interface Shown {
  note: Note;
  /** Its box has its tick, also while the next time of a repeat is already known. */
  ticked: boolean;
}

/** The notes in order; those held in the places they had. */
export function heldList(notes: readonly Note[], held: readonly Held[]): Shown[] {
  const was = new Map(held.map((one) => [one.note.id, one]));
  const now = new Map(notes.map((note) => [note.id, note]));
  const before = notes.map((note) => was.get(note.id)?.note ?? note);
  for (const { note, why } of held) if (why === "deleted" && !now.has(note.id)) before.push(note);
  return sorted(before).map((old) => {
    const note = now.get(old.id) ?? old;
    const ticked = was.get(old.id)?.why === "ticked";
    // A repeat goes on to its next time, which shows once its tick has been seen.
    return ticked && note.done === null ? { note: old, ticked } : { note, ticked: note.done !== null };
  });
}
