import { useLayoutEffect, useRef } from "react";
import { TOOLS } from "../../assets/theme/island.ts";
import { isStill } from "../../ui/motion.ts";
import { scrambled } from "./generate.ts";

/** A made value. When another takes its place, its signs run and settle from left to right. */
export function Scramble({ children: text }: { children: string }) {
  const place = useRef<HTMLElement>(null);
  const last = useRef(text);

  useLayoutEffect(() => {
    if (last.current === text || isStill()) return;
    last.current = text;
    const code = place.current!;
    const begun = performance.now();
    let frame = 0;
    let drawn = -Infinity;
    const step = (now: number) => {
      const part = (now - begun) / TOOLS.settleMs;
      if (part >= 1) {
        code.textContent = text;
        return;
      }
      if (now - drawn >= TOOLS.signMs) {
        drawn = now;
        code.textContent = scrambled(text, part);
      }
      frame = requestAnimationFrame(step);
    };
    step(begun);
    return () => {
      cancelAnimationFrame(frame);
      code.textContent = text;
    };
  }, [text]);

  return <code ref={place}>{text}</code>;
}
