import { useLayoutEffect, useRef } from "react";
import { SEARCH } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

interface Props {
  /** What is typed; the field itself draws it. */
  text: string;
  /** What the field says while it is empty. */
  words: string;
  /** Asked when they change: whether they take their place without moving (`useJustShown`). */
  isQuiet: () => boolean;
}

/** What the empty field says: it comes from a little below as the typed text, or what was said before, fades. */
export function FieldWords({ text, words, isQuiet }: Props) {
  const line = useRef<HTMLSpanElement>(null);
  const last = useRef<{ text: string; words: string } | null>(null);

  useLayoutEffect(() => {
    const before = last.current;
    last.current = { text, words };
    const element = line.current;
    if (!before || !element || (before.text === text && (text || before.words === words))) return;
    for (const old of element.parentElement!.querySelectorAll(":scope > [inert]")) old.remove();
    if (text || isStill() || isQuiet()) return;

    const { ms, outMs, waitMs, step } = SEARCH.words;
    const old = document.createElement("span");
    old.textContent = before.text || before.words;
    old.inert = true;
    if (before.text) old.dataset.typed = "";
    element.parentElement!.append(old);
    const leaving = old.animate({ opacity: [1, 0] }, { duration: outMs, easing: "ease-out", fill: "forwards" });
    leaving.onfinish = leaving.oncancel = () => old.remove();
    const later = { duration: ms, delay: waitMs, fill: "backwards" } as const;
    element.animate({ opacity: [0, 1] }, { ...later, easing: "ease-out" });
    element.animate({ translate: [`0px ${step}px`, "0px 0px"] }, { ...later, easing: curve("--motion-search-curve") });
  });

  return (
    <span className="field-words" aria-hidden>
      <span ref={line}>{text ? "" : words}</span>
    </span>
  );
}
