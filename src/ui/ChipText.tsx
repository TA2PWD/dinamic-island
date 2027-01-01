import { useLayoutEffect, useRef } from "react";
import { curve, isStill } from "./motion.ts";

interface Drawn {
  text: string;
  /** Of the whole chip, in pixels. */
  width: number;
  /** Where the words begin in it. */
  left: number;
  gliding: Animation | null;
}

const widthOf = (chip: HTMLElement) => parseFloat(getComputedStyle(chip).width);

interface Props {
  text: string;
  /** In milliseconds: how long the words take, and the width if it takes another time. `curve`: of motion.css, for the width. */
  timing: { ms: number; widthMs?: number; curve?: string };
  /** What comes after the chip is moved by someone else, such as `useCardMoves`: it does not follow the width. */
  alone?: boolean;
}

/** The words of a chip, which must be positioned. Others fade in as these fade out, while the chip glides to its new width. */
export function ChipText({ text, timing: { ms, widthMs = ms, curve: name }, alone }: Props) {
  const words = useRef<HTMLSpanElement>(null);
  const drawn = useRef<Drawn | null>(null);

  useLayoutEffect(() => {
    const element = words.current;
    const chip = element?.parentElement;
    const before = drawn.current;
    if (!element || !chip || before?.text === text) return;
    // It may still be on its way to the width before.
    const from = before?.gliding?.playState === "running" ? widthOf(chip) : before?.width;
    before?.gliding?.cancel();
    const width = widthOf(chip);
    drawn.current = { text, width, left: element.offsetLeft, gliding: null };
    if (!before || from === undefined || isStill()) return;

    for (const old of chip.querySelectorAll(":scope > [inert]")) old.remove();
    const timing = { duration: ms, easing: "ease-out" };
    const copy = document.createElement("span");
    copy.textContent = before.text;
    copy.inert = true;
    copy.style.left = `${before.left}px`;
    chip.append(copy);
    const leaving = copy.animate({ opacity: [1, 0] }, { ...timing, fill: "forwards" });
    leaving.onfinish = leaving.oncancel = () => copy.remove();
    element.animate({ opacity: [0, 1] }, timing);
    const room = alone ? { marginInlineEnd: [`${width - from}px`, "0px"] } : {};
    drawn.current.gliding = chip.animate({ width: [`${from}px`, `${width}px`], ...room }, { duration: widthMs, easing: name ? curve(name) : "ease-out" });
  }, [text]);

  return <span ref={words}>{text}</span>;
}
