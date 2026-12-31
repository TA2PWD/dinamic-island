import { useLayoutEffect, useRef } from "react";
import { SONG } from "../assets/theme/island.ts";
import { curve, isStill } from "../ui/motion.ts";
import { useJustShown } from "../ui/useJustShown.ts";

type Way = "cover" | "words" | "liked" | "unliked";

const FADE = { opacity: [0, 1] };

function comes(element: HTMLElement, way: Way): Animation {
  const wait = { delay: SONG.waitMs, fill: "backwards" } as const;
  switch (way) {
    case "cover":
      return element.animate({ ...FADE, scale: [SONG.small, "1"] }, { ...wait, duration: SONG.ms, easing: curve("--motion-spring") });
    case "liked":
      return element.animate({ opacity: [0, 1, 1], scale: [SONG.small, SONG.heart, "1"] }, { duration: SONG.ms, easing: "ease-out" });
    case "words":
      return element.animate(FADE, { ...wait, duration: SONG.wordsMs, easing: "ease-out" });
    case "unliked":
      return element.animate(FADE, { duration: SONG.wordsMs, easing: "ease-out" });
  }
}

/** How it looks now, to lie in the same place once it is something else. */
function copyOf(element: HTMLElement): HTMLElement {
  const copy = element.cloneNode(true) as HTMLElement;
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = element;
  Object.assign(copy.style, {
    position: "absolute",
    left: `${offsetLeft}px`,
    top: `${offsetTop}px`,
    width: `${offsetWidth}px`,
    height: `${offsetHeight}px`,
    color: getComputedStyle(element).color,
  });
  copy.inert = true;
  copy.ariaHidden = "true";
  return copy;
}

/**
 * Whenever the `id` of what an element shows changes, how it looked before fades out over it, and it comes in anew. The
 * element itself stays, so `useGlide` can move it meanwhile. Nothing moves when `of` changed too, the first time, or while
 * the tab is hidden. The parent has to be positioned.
 */
export function useGiveWay<Element extends HTMLElement>(id: string | number, way: Way, of = "") {
  const shown = useRef<Element>(null);
  const last = useRef<{ id: string | number; of: string; copy: HTMLElement; coming: Animation | null } | null>(null);
  const isJustShown = useJustShown();

  useLayoutEffect(() => {
    const element = shown.current;
    if (!element) return void (last.current = null);
    const before = last.current;
    if (before?.id === id && before.of === of) return;
    const now = { id, of, copy: copyOf(element), coming: null as Animation | null };
    last.current = now;
    if (!before || before.of !== of || isJustShown() || isStill()) return;

    // It may not have fully come yet.
    const come = before.coming?.effect?.getComputedTiming().progress ?? 1;
    before.coming?.cancel();
    element.parentElement?.append(before.copy);
    const small = way === "cover" ? SONG.small : "1";
    const leaving = before.copy.animate(
      { opacity: [Math.min(1, come), 0], scale: ["1", small] },
      { duration: SONG.outMs, easing: "ease-out", fill: "forwards" },
    );
    leaving.onfinish = leaving.oncancel = () => before.copy.remove();
    now.coming = comes(element, way);
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
  return shown;
}
