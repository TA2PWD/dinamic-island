import { useLayoutEffect, useRef } from "react";
import { percent } from "../../sound/text.ts";
import { isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { turnWay } from "./turn.ts";

interface Props {
  level: number;
  /** It goes down in a meeting, or up after it. */
  turning?: boolean;
  /** The user turns it just now. */
  isByHand: () => boolean;
}

/** A volume in percent. It runs to another one together with the slider beside it. */
export function Volume({ level, turning = false, isByHand }: Props) {
  const number = useRef<HTMLSpanElement>(null);
  const shown = useRef(level);
  const isQuiet = useQuiet();
  useLayoutEffect(() => {
    const element = number.current;
    const from = shown.current;
    if (!element || from === level) return;
    const show = (value: number) => {
      shown.current = value;
      element.textContent = percent(value);
    };
    if (isStill() || isQuiet() || isByHand()) return show(level);
    show(from);
    // It moves nothing by itself: it tells how far along its way the slider is.
    const way = turnWay(element, turning);
    let frame = requestAnimationFrame(function step() {
      const part = way.effect?.getComputedTiming().progress ?? 1;
      show(from + (level - from) * part);
      if (part < 1) frame = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(frame);
      way.cancel();
    };
  }, [level, turning]);
  return (
    <span className="value" ref={number}>
      {percent(level)}
    </span>
  );
}
