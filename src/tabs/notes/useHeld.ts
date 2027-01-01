import { useEffect, useState } from "react";
import { NOTES } from "../../assets/theme/island.ts";
import type { Note } from "../../notes/state.ts";
import { isStill } from "../../ui/motion.ts";
import { heldList, type Held } from "./held.ts";

/**
 * The notes as the cards show them. One that was just ticked stays where it was for a moment, so that its tick is seen before it goes,
 * and so does one deleted in its own screen, until that has become its card again. `hold` is called with the note as it is before the change; `null`: no longer.
 */
export function useHeld(notes: Note[]) {
  const [held, setHeld] = useState<Held[]>([]);
  useEffect(() => {
    if (!held.length) return;
    const now = performance.now();
    const next = Math.min(...held.map(({ until }) => until));
    const timer = setTimeout(() => setHeld((held) => held.filter(({ until }) => until > next)), Math.max(0, next - now));
    return () => clearTimeout(timer);
  }, [held]);
  const hold = (note: Note, why: Held["why"] | null) => {
    if (isStill()) return;
    const until = performance.now() + (why === "ticked" ? NOTES.holdMs : NOTES.goneMs);
    setHeld((held) => [...held.filter((one) => one.note.id !== note.id), ...(why ? [{ note, why, until }] : [])]);
  };
  return [heldList(notes, held), hold] as const;
}
