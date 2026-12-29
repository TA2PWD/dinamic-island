import { TURN } from "../../assets/theme/island.ts";
import { curve } from "../../ui/motion.ts";

/** The way of a volume that goes down in a meeting or up after it. In code: a row that takes a new place in the list loses a transition of the style sheet. */
export const turnWay = (element: Element, frames: PropertyIndexedKeyframes | null = null): Animation =>
  element.animate(frames, { duration: TURN.ms, delay: TURN.waitMs, easing: curve("--motion-sound-curve"), fill: "both" });
