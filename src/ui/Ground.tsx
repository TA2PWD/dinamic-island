import { useLayoutEffect, useRef } from "react";
import { curve, isStill } from "./motion.ts";

const CHOSEN = ':scope > :is([aria-pressed="true"], [aria-checked="true"])';

interface Props {
  /** In milliseconds. `curve`: of motion.css. */
  timing: { ms: number; curve: string };
}

/**
 * The one background behind what is chosen among its neighbours, which it is the first of: it glides to what is chosen next, and is
 * as large as that. The element around them must be positioned, and they must lie over it.
 */
export function Ground({ timing }: Props) {
  const ground = useRef<HTMLSpanElement>(null);
  const last = useRef<Element | null>(null);

  // After every drawing: what is chosen may also have become wider, or moved.
  useLayoutEffect(() => {
    const element = ground.current;
    const chosen = element?.parentElement?.querySelector<HTMLElement>(CHOSEN) ?? null;
    const before = last.current;
    last.current = chosen;
    if (!element) return;
    element.hidden = !chosen;
    if (!chosen) return;
    // It may still be on its way.
    const { translate, width, height } = getComputedStyle(element);
    const place = { translate: `${chosen.offsetLeft}px ${chosen.offsetTop}px`, width: `${chosen.offsetWidth}px`, height: `${chosen.offsetHeight}px` };
    Object.assign(element.style, place);
    if (!before || before === chosen || isStill()) return;
    element.animate({ translate: [translate, place.translate], width: [width, place.width], height: [height, place.height] }, { duration: timing.ms, easing: curve(timing.curve) });
  });

  return <span className="ground" ref={ground} aria-hidden />;
}
