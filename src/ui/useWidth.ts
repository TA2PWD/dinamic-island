import { useLayoutEffect, useRef } from "react";
import { curve, isStill } from "./motion.ts";

/** Glides to its new width whenever it has become another one. Held at its right end, it grows to the left. `curve`: of motion.css. */
export function useWidth<Element extends HTMLElement>({ ms, curve: name }: { ms: number; curve: string }, isQuiet: () => boolean) {
  const ref = useRef<Element>(null);
  const last = useRef<{ width: number; gliding: Animation | null } | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    const before = last.current;
    if (!element) return void (last.current = null);
    const gliding = before?.gliding?.playState === "running" ? before.gliding : null;
    // It comes from the button before it (in the System tab), and is not yet as wide as it will be.
    const coming = element.getAnimations().find((animation) => animation !== gliding && !(animation instanceof CSSTransition));
    if (coming) {
      const settle = () => void (last.current = { width: element.offsetWidth, gliding: null });
      return void coming.finished.then(settle, () => {});
    }
    const from = gliding ? element.offsetWidth : before?.width;
    const rest = ms - Number(gliding?.currentTime ?? 0);
    gliding?.cancel();
    const width = element.offsetWidth;
    last.current = { width, gliding: null };
    if (from === undefined || from === width || isStill() || isQuiet()) return;
    last.current.gliding = element.animate({ width: [`${from}px`, `${width}px`] }, { duration: before?.width === width ? rest : ms, easing: curve(name) });
  });
  useLayoutEffect(() => () => void (last.current = null), []);
  return ref;
}
