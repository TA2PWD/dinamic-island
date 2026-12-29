import { useLayoutEffect, useRef } from "react";
import { TOOLS } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

/** A word that gives way to another: the old one goes up, the new one comes from below, and the room for it follows. */
export function Roll({ children: text }: { children: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const last = useRef<{ text: string; width: number } | null>(null);

  useLayoutEffect(() => {
    const word = box.current!.firstElementChild!;
    const now = { text, width: word.getBoundingClientRect().width };
    const before = last.current;
    last.current = now;
    if (!before || before.text === text || isStill()) return;

    for (const old of box.current!.querySelectorAll("[inert]")) old.remove();
    const copy = document.createElement("span");
    Object.assign(copy, { textContent: before.text, inert: true, ariaHidden: "true" });
    box.current!.append(copy);
    const leaving = copy.animate({ opacity: [1, 0], translate: ["0 0", "0 -70%"] }, { duration: TOOLS.partOutMs, easing: "ease-out", fill: "forwards" });
    leaving.onfinish = leaving.oncancel = () => copy.remove();
    word.animate({ opacity: [0, 1], translate: ["0 70%", "0 0"] }, { duration: TOOLS.partMs, delay: TOOLS.waitMs, easing: "ease-out", fill: "backwards" });
    box.current!.animate({ width: [`${before.width}px`, `${now.width}px`] }, { duration: TOOLS.partMs, easing: curve("--motion-tools-curve") });
  }, [text]);
  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);

  return (
    <span className="roll" ref={box}>
      <span>{text}</span>
    </span>
  );
}
