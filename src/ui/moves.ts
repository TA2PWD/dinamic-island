import { curve } from "./motion.ts";

/** For what fades. */
export const EASE = "ease-out";

/** Where something lies in a stage: an element that is positioned, and that holds what moves from one look to the next. */
export interface Spot {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where it lies in the stage, whatever moves it just now. What is scrolled around it is not counted. */
export function spotIn(stage: HTMLElement, element: HTMLElement): Spot {
  let [left, top] = [0, 0];
  for (let at: HTMLElement | null = element; at && at !== stage; at = at.offsetParent as HTMLElement | null) {
    left += at.offsetLeft;
    top += at.offsetTop;
  }
  return { left, top, width: element.offsetWidth, height: element.offsetHeight };
}

/** Where it is seen in the stage just now: also in a list that was scrolled, and in the middle of a movement. */
export function seenIn(stage: HTMLElement, element: Element): Spot {
  const [around, { left, top, width, height }] = [stage.getBoundingClientRect(), element.getBoundingClientRect()];
  return { left: left - around.left, top: top - around.top, width, height };
}

export const box = ({ left, top, width, height }: Spot) => ({ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });

/** Something that lies in the stage only while it moves. */
export function lay(stage: HTMLElement, element: HTMLElement) {
  element.inert = true;
  element.ariaHidden = "true";
  stage.append(element);
  return (animation: Animation) => {
    animation.onfinish = animation.oncancel = () => element.remove();
  };
}

export interface GroundWay {
  ms: number;
  /** Of motion.css. */
  curve: string;
  waitMs?: number;
  /** It comes within this time, when it does not stand for one that was there. */
  fadeMs?: number;
  /** The side on which it has just been cut, and how long that takes to become round. */
  cut?: "left" | "right";
  cornerMs?: number;
  /** What else changes on the way. */
  look?: PropertyIndexedKeyframes;
}

/** One ground goes from `from` to where the card stands, which has none of its own until then. */
export function glideGround(stage: HTMLElement, card: HTMLElement, from: Spot, { ms, curve: name, waitMs = 0, fadeMs, cut, cornerMs, look }: GroundWay) {
  const ground = document.createElement("span");
  ground.className = "moving-ground";
  const to = spotIn(stage, card);
  lay(stage, ground)(ground.animate([box(from), box(to)], { duration: ms, delay: waitMs, easing: curve(name), fill: "both" }));
  card.animate({ backgroundColor: ["transparent", "transparent"] }, { duration: ms + waitMs });
  if (look) ground.animate(look, { duration: ms, delay: waitMs, easing: curve(name), fill: "both" });
  if (fadeMs) ground.animate({ opacity: [0, 1] }, { duration: fadeMs, easing: EASE });
  if (cut) {
    const round = "var(--size-radius-lg)";
    ground.animate({ borderRadius: [cut === "right" ? `${round} 0 0 ${round}` : `0 ${round} ${round} 0`, round] }, { duration: cornerMs, easing: EASE });
  }
}

interface ComeWay {
  ms: number;
  fadeMs: number;
  /** Of motion.css. */
  curve: string;
  waitMs: number;
  /** How much later each comes than the one before it. */
  nextMs?: number;
  /** Where each slides in from, as in `translate`; without it they only fade. */
  from?: string;
}

/** They come one after the other. */
export function comeIn(parts: Iterable<Element>, { ms, fadeMs, curve: name, waitMs, nextMs = 0, from }: ComeWay) {
  for (const [i, part] of [...parts].entries()) {
    const delay = waitMs + i * nextMs;
    part.animate([{ opacity: 0, offset: 0 }], { duration: fadeMs, delay, easing: EASE, fill: "backwards" });
    if (from) part.animate({ translate: [from, "0px"] }, { duration: ms, delay, easing: curve(name), fill: "backwards" });
  }
}
