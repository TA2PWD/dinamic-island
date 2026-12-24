import { useLayoutEffect, useRef } from "react";
import { QUEUE } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

interface Place {
  row: HTMLElement;
  left: number;
  top: number;
}

/**
 * Moves the rows of a list to their new places whenever it changes: those that stay slide, one that is gone
 * slides up and out, and a new one comes from below. `rows` is the list, each with a `data-key`; `gone` lies over it
 * and holds the rows on their way out. A row that goes to another column leaves the one and comes into the other.
 */
export function useMoves<List extends HTMLElement, Gone extends HTMLElement>() {
  const rows = useRef<List>(null);
  const gone = useRef<Gone>(null);
  const places = useRef(new Map<string, Place>());
  useLayoutEffect(() => {
    const before = places.current;
    const now = new Map<string, Place>();
    for (const row of (rows.current?.children ?? []) as Iterable<HTMLElement>) {
      now.set(row.dataset.key ?? "", { row, left: row.offsetLeft, top: row.offsetTop });
    }
    places.current = now;
    if (!before.size || isStill()) return;

    const timing = { duration: QUEUE.ms, easing: curve("--motion-spring") };
    const stays = (key: string) => before.get(key)?.left === now.get(key)?.left;
    const another = ![...now.keys()].some((key) => before.has(key));
    for (const [key, { row, left, top }] of before) {
      if (stays(key) || !gone.current) continue;
      const copy = row.cloneNode(true) as HTMLElement;
      Object.assign(copy.style, { position: "absolute", left: `${left}px`, top: `${top}px` });
      gone.current.append(copy);
      const up = another ? 0 : -row.offsetHeight || -QUEUE.step;
      const leaving = copy.animate({ opacity: [1, 0], translate: ["0", `0 ${up}px`] }, { duration: QUEUE.ms / 2, easing: "ease-out", fill: "forwards" });
      leaving.onfinish = leaving.oncancel = () => copy.remove();
    }
    let count = 0;
    for (const [key, { row, top }] of now) {
      const old = before.get(key);
      if (old && stays(key)) {
        if (old.top !== top) row.animate({ translate: [`0 ${old.top - top}px`, "0"] }, timing);
        continue;
      }
      const delay = another ? 90 + QUEUE.step * count++ : 0;
      row.animate({ opacity: [0, 1], translate: [`0 ${row.offsetHeight / (another ? 3 : 1)}px`, "0"] }, { ...timing, delay, fill: "backwards" });
    }
  });
  return [rows, gone] as const;
}
