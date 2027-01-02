import { useRef } from "react";
import { SOUND, TURN } from "../../assets/theme/island.ts";
import { curve } from "../../ui/motion.ts";

/**
 * The way of a volume to another one: with `turning` slowly, down in a meeting or up after it, and else as it was changed elsewhere. In code: a row
 * that takes a new place in the list loses a transition of the style sheet.
 */
export const turnWay = (element: Element, turning: boolean, frames: PropertyIndexedKeyframes | null = null): Animation =>
  element.animate(
    frames,
    turning ? { duration: TURN.ms, delay: TURN.waitMs, easing: curve("--motion-sound-curve"), fill: "both" } : { duration: SOUND.flowMs, easing: "ease-out", fill: "both" },
  );

/** Tells the number beside a slider whether the user turns it just now: then it follows the hand at once. */
export function useHand(onTurn: (level: number) => void) {
  const last = useRef(-Infinity);
  const turn = (level: number) => {
    last.current = performance.now();
    onTurn(level);
  };
  return [turn, () => performance.now() - last.current < SOUND.handMs] as const;
}
