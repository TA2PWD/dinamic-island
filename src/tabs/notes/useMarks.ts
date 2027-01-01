import { useLayoutEffect, useRef } from "react";
import { NOTES } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

/** As far as the ground reaches out of the word: `box-shadow` of `mark` in notes.css. */
const OUT = "calc(-1 * var(--size-space-xs))";

/** The ground of each word that was understood opens from its left. The returned ref is on the line with the marks. */
export function useMarks<Line extends HTMLElement>() {
  const line = useRef<Line>(null);
  const known = useRef<Set<Element> | null>(null);
  useLayoutEffect(() => {
    const before = known.current;
    const marks = [...(line.current?.querySelectorAll("mark") ?? [])];
    known.current = new Set(marks);
    if (!before || isStill()) return;
    for (const mark of marks)
      if (!before.has(mark))
        mark.animate({ clipPath: [`inset(${OUT} 100% ${OUT} ${OUT})`, `inset(${OUT})`] }, { duration: NOTES.mark.ms, easing: curve("--motion-notes-curve") });
  });
  // What was written while the tab was hidden is there at once.
  useLayoutEffect(() => () => void (known.current = null), []);
  return line;
}
