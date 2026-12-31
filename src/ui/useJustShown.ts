import { useLayoutEffect, useRef } from "react";
import { JUST_SHOWN_MS } from "../assets/theme/island.ts";

/**
 * Tells whether it has only just come on show, also from a tab that was hidden. What changed meanwhile is learned a moment
 * after that, and takes its place without moving. While it is hidden, and until its own effects have run, it counts as just
 * shown, so the effects of what is in it can ask too.
 */
export function useJustShown(): () => boolean {
  const since = useRef(Infinity);
  useLayoutEffect(() => {
    since.current = performance.now();
    return () => void (since.current = Infinity);
  }, []);
  return () => performance.now() - since.current < JUST_SHOWN_MS;
}
