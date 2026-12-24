import { useLayoutEffect, useRef } from "react";
import { GLIDE_MS } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

/** What both the song in large and the player bar have. The heart fades: on its way it would cross the other buttons. */
const PARTS = {
  cover: ".cover",
  name: ".words > strong",
  artist: ".words > strong + span",
  controls: ".controls",
  views: ".views",
  progress: ".progress",
} as const;
type Part = keyof typeof PARTS;

interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: string;
  /** The height of its letters as they are seen. */
  letters: number;
}

/** Where the parts of the one that goes were, for the one that takes its place in the same drawing. */
let left: Map<Part, Place> | null = null;

function* partsOf(root: HTMLElement): Generator<[Part, HTMLElement]> {
  for (const [part, selector] of Object.entries(PARTS) as [Part, string][]) {
    const element = root.querySelector<HTMLElement>(selector);
    if (element) yield [part, element];
  }
}

function placeOf(element: HTMLElement): Place {
  const { left, top, width, height } = element.getBoundingClientRect();
  const { fontSize, borderTopLeftRadius: radius } = getComputedStyle(element);
  return { left, top, width, height, radius, letters: (parseFloat(fontSize) * height) / (element.offsetHeight || 1) };
}

function framesOf(part: Part, from: Place, to: Place): PropertyIndexedKeyframes {
  const translate = [`${from.left - to.left}px ${from.top - to.top}px`, "0px 0px"];
  switch (part) {
    case "cover":
      // Its real size and not a scale, so that a wide picture is not pressed together. The margins keep its room.
      return {
        translate,
        width: [`${from.width}px`, `${to.width}px`],
        height: [`${from.height}px`, `${to.height}px`],
        marginRight: [`${to.width - from.width}px`, "0px"],
        marginBottom: [`${to.height - from.height}px`, "0px"],
        borderRadius: [from.radius, to.radius],
      };
    case "name":
    case "artist":
      return { translate, scale: [`${from.letters / to.letters}`, "1"], transformOrigin: ["0 0", "0 0"] };
    case "progress":
      return { translate, scale: [`${from.width / to.width} 1`, "1 1"], transformOrigin: ["0 0", "0 0"] };
    default:
      return { translate };
  }
}

/**
 * The song in large and the player bar take each other's place: the cover, the words and the buttons glide from where they
 * were in the one to where they are in the other, also from the middle of a movement. Give the ref to both.
 */
export function useGlide<Root extends HTMLElement>() {
  const root = useRef<Root>(null);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const running: Animation[] = [];
    if (left && !isStill()) {
      const timing = { duration: GLIDE_MS, easing: curve("--motion-spring") };
      // All are measured before the first one moves.
      const moves = [...partsOf(element)].map(([part, moved]) => ({ part, moved, from: left?.get(part), to: placeOf(moved) }));
      for (const { part, moved, from, to } of moves) if (from) running.push(moved.animate(framesOf(part, from, to), timing));
    }
    return () => {
      left = new Map([...partsOf(element)].map(([part, moved]) => [part, placeOf(moved)]));
      for (const animation of running) animation.cancel();
      // Only for the same drawing: the tab may as well be hidden, or show its settings.
      queueMicrotask(() => (left = null));
    };
  }, []);
  return root;
}
