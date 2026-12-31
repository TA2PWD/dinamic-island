import { useLayoutEffect, useRef } from "react";
import { CALENDAR } from "../../assets/theme/island.ts";
import { isStill } from "../../ui/motion.ts";

interface Drawn {
  text: string;
  /** Of the whole chip, in pixels. */
  width: number;
  gliding: Animation | null;
}

const widthOf = (chip: HTMLElement) => parseFloat(getComputedStyle(chip).width);

/** The words of a chip. Others fade in as these fade out, while the chip glides to its new width. */
export function ChipText({ text }: { text: string }) {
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
    drawn.current = { text, width, gliding: null };
    if (!before || from === undefined || isStill()) return;

    for (const old of chip.querySelectorAll(":scope > [inert]")) old.remove();
    const timing = { duration: CALENDAR.chipMs, easing: "ease-out" };
    const copy = document.createElement("span");
    copy.textContent = before.text;
    copy.inert = true;
    copy.style.left = `${element.offsetLeft}px`;
    chip.append(copy);
    const leaving = copy.animate({ opacity: [1, 0] }, { ...timing, fill: "forwards" });
    leaving.onfinish = leaving.oncancel = () => copy.remove();
    element.animate({ opacity: [0, 1] }, timing);
    drawn.current.gliding = chip.animate({ width: [`${from}px`, `${width}px`] }, timing);
  }, [text]);

  return <span ref={words}>{text}</span>;
}
