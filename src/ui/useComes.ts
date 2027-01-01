import { useLayoutEffect, useRef } from "react";
import { curve, isStill } from "./motion.ts";

/** How something comes and goes, in milliseconds. `from`: what it looks like before it has come and once it has gone, unless it goes another way, `to`. `fadeMs`: its opacity comes in another time. `waitMs`: how much later it comes. `curve`: of motion.css, for coming. */
export interface Comes {
  ms: number;
  fadeMs?: number;
  waitMs?: number;
  outMs: number;
  from: Keyframe;
  to?: Keyframe;
  curve?: string;
}

interface Drawn {
  /** Its opacity as it comes. */
  coming?: Animation;
  element: HTMLElement | null;
  parent: HTMLElement | null;
  /** Where a copy of it goes; `null` when its styles place it. */
  at: { left: string; top: string; width: string; height: string } | null;
}

/**
 * For something that is only there at times: with the returned ref on it, it comes when it is drawn, and a copy of it goes when it no longer is.
 * With another `key` it gives way to itself. What was there from the start does not move, and neither does what changes while `isQuiet`
 * (`useJustShown`). Something around it must be positioned.
 */
export function useComes<Element extends HTMLElement>({ ms, fadeMs, waitMs, outMs, from, to = from, curve: name }: Comes, isQuiet?: () => boolean) {
  const ref = useRef<Element>(null);
  const last = useRef<Drawn | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    const before = last.current;
    const same = before !== null && before.element === element;
    const style = element && getComputedStyle(element);
    // What it is anchored to may go together with it.
    const flows = style !== null && (same ? before.at !== null : style.position !== "absolute" || style.positionAnchor.startsWith("--"));
    // Words are a part of a pixel wider than they say, and would take another line.
    const at = element && flows
      ? { left: `${element.offsetLeft}px`, top: `${element.offsetTop}px`, width: `${element.offsetWidth + (style.display === "inline" ? 1 : 0)}px`, height: `${element.offsetHeight}px` }
      : null;
    last.current = { element, parent: element?.parentElement ?? null, at, coming: same ? before.coming : undefined };
    if (!before || same || isStill() || isQuiet?.()) return;

    if (before.element && before.parent?.isConnected) {
      const copy = before.element.cloneNode(true) as HTMLElement;
      copy.inert = true;
      copy.ariaHidden = "true";
      if (before.at) Object.assign(copy.style, { ...before.at, position: "absolute", margin: "0" });
      before.parent.append(copy);
      // It may not have fully come yet.
      const come = before.coming?.effect?.getComputedTiming().progress ?? 1;
      const leaving = copy.animate([...(come < 1 && to.opacity === 0 ? [{ opacity: come, offset: 0 }] : []), { ...to, offset: 1 }], { duration: outMs, easing: "ease-out", fill: "forwards" });
      leaving.onfinish = leaving.oncancel = () => copy.remove();
    }
    const { opacity, ...shape } = from;
    const first = fadeMs === undefined ? from : shape;
    const later = { delay: waitMs, fill: "backwards" as const };
    const coming = element?.animate([{ ...first, offset: 0 }], { duration: ms, easing: name ? curve(name) : "ease-out", ...later });
    const fading = fadeMs === undefined ? coming : element?.animate([{ opacity, offset: 0 }], { duration: fadeMs, easing: "ease-out", ...later });
    last.current.coming = fading;
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
  return ref;
}
