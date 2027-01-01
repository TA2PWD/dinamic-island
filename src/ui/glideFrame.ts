import { curve, isStill } from "./motion.ts";

interface Look {
  ms: number;
  /** Of motion.css. */
  curve: string;
  /** What draws the frame of a card itself, such as "::after"; its outline when not given. */
  pseudo?: string;
}

/**
 * With the arrow keys one frame goes from card to card; those of the cards themselves are not seen meanwhile. `layer` lies over `grid`,
 * the list that scrolls, and has the style of the `.frame`.
 */
export function glideFrame(layer: HTMLElement | null, grid: HTMLElement | null, from: HTMLElement, to: HTMLElement, { ms, curve: name, pseudo }: Look) {
  if (!layer || isStill()) return;
  const top = grid?.scrollTop ?? 0;
  // It may still be on its way to the card before.
  const old = layer.querySelector<HTMLElement>(".frame");
  const look = old && getComputedStyle(old);
  const seen = look && { translate: look.translate, width: look.width, height: look.height };
  old?.remove();
  const spot = ({ offsetLeft, offsetTop }: HTMLElement) => `${offsetLeft}px ${offsetTop - top}px`;
  const frame = document.createElement("span");
  frame.className = "frame";
  const size = ({ offsetWidth, offsetHeight }: HTMLElement) => ({ width: `${offsetWidth}px`, height: `${offsetHeight}px` });
  Object.assign(frame.style, size(to));
  layer.append(frame);
  for (const card of [from, to]) {
    for (const animation of card.getAnimations({ subtree: true })) if (animation.id === "frame") animation.cancel();
    const unseen = pseudo ? { opacity: [0, 0] } : { outlineColor: ["transparent", "transparent"] };
    card.animate(unseen, { id: "frame", duration: ms, pseudoElement: pseudo });
  }
  const gliding = frame.animate([seen ?? { translate: spot(from), ...size(from) }, { translate: spot(to), ...size(to) }], { duration: ms, easing: curve(name) });
  gliding.onfinish = gliding.oncancel = () => frame.remove();
}
