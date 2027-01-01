import { useLayoutEffect, useRef } from "react";
import { curve, isStill } from "./motion.ts";

interface Drawn {
  text: string;
  long: string | undefined;
  /** Where the line starts: one that is aligned to its end starts elsewhere with fewer letters. */
  start: number;
  /** What `start` is counted from. An ancestor is that too while it moves, as a row that comes. */
  from: Element | null;
  /** Of each letter: where it stands, and how it came if it has not yet. */
  places: { left: number; coming: Animation | null }[];
}

interface Props {
  text: string;
  /** Another one draws the letters in another size. */
  long?: string;
  /** In milliseconds: how long a letter takes, and how much later the next one that changes starts. */
  timing: { ms: number; nextMs?: number };
  /** Letters are compared from the end, as in a time whose hour gets a second digit, and the last one starts. */
  fromEnd?: boolean;
  /** Asked when the text changes: whether it takes its place without moving (`useJustShown`). */
  isQuiet?: () => boolean;
}

/** A number in large. When it becomes another one, only the letters that change are renewed: the old one leaves upwards and the new one comes from below. */
export function Digits({ text, long, timing, fromEnd = false, isQuiet }: Props) {
  const line = useRef<HTMLElement>(null);
  const drawn = useRef<Drawn | null>(null);
  const letters = [...text];
  const inOrder = <Item,>(items: Item[]) => (fromEnd ? items.reverse() : items);

  useLayoutEffect(() => {
    const element = line.current;
    if (!element) return;
    const now = inOrder([...element.querySelectorAll<HTMLElement>(":scope > :not([inert])")]);
    const before = drawn.current;
    const places: Drawn["places"] = now.map((letter) => ({ left: letter.offsetLeft, coming: null }));
    const [start, from] = [element.offsetLeft, element.offsetParent];
    drawn.current = { text, long, start, from, places };
    if (!before || before.text === text || isStill()) return;

    for (const old of element.querySelectorAll(":scope > [inert]")) old.remove();
    if (isQuiet?.()) {
      for (const { coming } of before.places) coming?.cancel();
      return;
    }
    const easing = curve("--motion-digits-curve");
    const way = { duration: timing.ms, easing };
    // In letters of another size nothing stays where it was.
    if (before.long !== long) {
      element.animate({ opacity: [0, 1] }, { duration: timing.ms, easing: "ease-out" });
      return;
    }
    const was = inOrder([...before.text]);
    const is = inOrder([...text]);
    const moved = before.from === from ? before.start - start : 0;
    let delay = 0;
    for (let at = 0; at < Math.max(was.length, is.length); at++) {
      const [old, place] = [before.places[at], places[at]];
      if (was[at] === is[at]) {
        place.coming = old.coming;
        const by = old.left + moved - place.left;
        if (by && old.coming?.playState !== "running") now[at].animate({ translate: [`${by}px`, "0px"] }, way);
        continue;
      }
      if (old && was[at].trim()) {
        const copy = document.createElement("span");
        copy.textContent = was[at];
        copy.inert = true;
        copy.style.left = `${old.left + moved}px`;
        element.append(copy);
        // It may not have fully come yet.
        const come = old.coming?.effect?.getComputedTiming().progress ?? 1;
        const leaving = copy.animate({ opacity: [come, 0], translate: [`0px ${100 * (1 - come)}%`, "0px -100%"] }, { ...way, delay, fill: "both" });
        leaving.onfinish = leaving.oncancel = () => copy.remove();
      }
      old?.coming?.cancel();
      if (place) place.coming = now[at].animate({ opacity: [0, 1], translate: ["0px 100%", "0px 0%"] }, { ...way, delay, fill: "backwards" });
      delay += timing.nextMs ?? 0;
    }
  });

  return (
    <strong className="digits" ref={line} role="img" aria-label={text} data-long={long}>
      {letters.map((letter, at) => (
        <span key={fromEnd ? letters.length - at : at}>{letter}</span>
      ))}
    </strong>
  );
}
