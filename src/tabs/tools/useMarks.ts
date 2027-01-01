import { useLayoutEffect, useRef, type RefObject } from "react";
import { TOOLS } from "../../assets/theme/island.ts";
import { isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";
import type { Part } from "./pattern.ts";

const colour = (on: boolean) => `var(${on ? "--color-accent-note" : "--color-text-primary"})`;

/** The parts of the sample that come into a match take its colour softly, and the others lose it. `marks` holds one `mark` for each part. */
export function useMarks(marks: RefObject<HTMLElement | null>, parts: Part[]) {
  const isQuiet = useQuiet();
  const running = useRef(new WeakMap<Element, Animation>());
  useLayoutEffect(() => {
    const changed = parts.filter(({ on, was }) => on !== was).length;
    if (!changed || changed > TOOLS.marks.most || isStill() || isQuiet()) return;
    const all = marks.current!.querySelectorAll("mark");
    parts.forEach(({ on, was }, i) => {
      if (on === was) return;
      const before = running.current.get(all[i]);
      // It may still be on its way.
      const from = before?.playState === "running" ? getComputedStyle(all[i]).color : colour(was);
      before?.cancel();
      running.current.set(all[i], all[i].animate({ color: [from, colour(on)] }, { duration: TOOLS.marks.ms, easing: "ease-out" }));
    });
  }, [marks, parts]);
}
