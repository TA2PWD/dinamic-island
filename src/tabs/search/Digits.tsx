import { useLayoutEffect, useRef } from "react";
import { SEARCH } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

interface Drawn {
  text: string;
  long: string | undefined;
  /** Of each letter: where it stands, and how it came if it has not yet. */
  places: { left: number; coming: Animation | null }[];
}

/** An answer in large. When it becomes another one, only the letters that change are renewed: the old one leaves upwards and the new one comes from below. */
export function Digits({ text, long }: { text: string; long: string | undefined }) {
  const line = useRef<HTMLElement>(null);
  const drawn = useRef<Drawn | null>(null);
  const letters = [...text];

  useLayoutEffect(() => {
    const element = line.current;
    if (!element) return;
    const now = [...element.querySelectorAll<HTMLElement>(":scope > :not([inert])")];
    const before = drawn.current;
    const places: Drawn["places"] = now.map((letter) => ({ left: letter.offsetLeft, coming: null }));
    drawn.current = { text, long, places };
    if (!before || before.text === text || isStill()) return;

    for (const old of element.querySelectorAll(":scope > [inert]")) old.remove();
    const easing = curve("--motion-search-curve");
    const way = { duration: SEARCH.digitMs, easing };
    // In letters of another size nothing stays where it was.
    if (before.long !== long) {
      element.animate({ opacity: [0, 1] }, { duration: SEARCH.digitMs, easing: "ease-out" });
      return;
    }
    const was = [...before.text];
    for (let at = 0; at < Math.max(was.length, letters.length); at++) {
      const [old, place] = [before.places[at], places[at]];
      if (was[at] === letters[at]) {
        place.coming = old.coming;
        const by = old.left - place.left;
        if (by && old.coming?.playState !== "running") now[at].animate({ translate: [`${by}px`, "0px"] }, way);
        continue;
      }
      if (old && was[at].trim()) {
        const copy = document.createElement("span");
        copy.textContent = was[at];
        copy.inert = true;
        copy.style.left = `${old.left}px`;
        element.append(copy);
        // It may not have fully come yet.
        const come = old.coming?.effect?.getComputedTiming().progress ?? 1;
        const leaving = copy.animate({ opacity: [come, 0], translate: [`0px ${100 * (1 - come)}%`, "0px -100%"] }, { ...way, fill: "forwards" });
        leaving.onfinish = leaving.oncancel = () => copy.remove();
      }
      old?.coming?.cancel();
      if (place) place.coming = now[at].animate({ opacity: [0, 1], translate: ["0px 100%", "0px 0%"] }, way);
    }
  });

  return (
    <strong ref={line} role="img" aria-label={text} data-long={long}>
      {letters.map((letter, at) => (
        <span key={at}>{letter}</span>
      ))}
    </strong>
  );
}
