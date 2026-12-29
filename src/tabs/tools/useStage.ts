import { useLayoutEffect, useRef } from "react";
import { SWAP, TOOLS } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

export interface Scene {
  /** Another one makes it move. */
  id: string;
  is: "cards" | "tool" | "settings";
  /** The card a tool belongs to: it shrinks back into it. */
  card: string | null;
  /** That card was pressed, and grows into the tool. */
  grows: boolean;
}

interface Spot {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Shown extends Scene {
  header: HTMLElement | null;
  body: HTMLElement | null;
  spot: Spot;
}

/** What comes one after the other in a tool, from the top. */
const PARTS = ".head > *, .result, .lines li, pre, .card > small, .sample, .actions > *, .under, .hint, .choices, .qr > div > :not(.actions)";

const spotOf = ({ offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height }: HTMLElement): Spot => ({ left, top, width, height });

/** Of a large card, only the part where a small one is. */
function clipTo(small: Spot, large: Spot): string {
  const [top, left] = [small.top - large.top, small.left - large.left];
  return `inset(${top}px ${large.width - left - small.width}px ${large.height - top - small.height}px ${left}px round var(--size-radius-lg))`;
}
const WHOLE = "inset(0px 0px 0px 0px round var(--size-radius-lg))";

function comeParts(body: HTMLElement, wait: number) {
  const parts = [...body.querySelectorAll<HTMLElement>(PARTS)].slice(0, TOOLS.most);
  parts.forEach((part, i) =>
    part.animate({ opacity: [0, 1], translate: [`0 ${TOOLS.step}px`, "0 0"] }, { duration: TOOLS.partMs, delay: wait + i * TOOLS.nextMs, easing: "ease-out", fill: "backwards" }),
  );
}

/**
 * Moves the tab from one screen to the next. A pressed card grows into its tool, and the tool shrinks back into it; the parts of
 * a tool come one after the other; the settings slide in. The element it is given holds a `header` and one screen under it.
 */
export function useStage(scene: Scene) {
  const stage = useRef<HTMLDivElement>(null);
  const last = useRef<Shown | null>(null);
  /** Where the cards are, known while they are seen. */
  const spots = useRef(new Map<string, Spot>());
  /** The list scrolled last: once it is gone from the page it no longer knows how far. */
  const scrolled = useRef<{ list: Element; top: number } | null>(null);

  useLayoutEffect(() => {
    const root = stage.current;
    const header = root?.querySelector<HTMLElement>(":scope > header:not([inert])") ?? null;
    const body = root?.querySelector<HTMLElement>(":scope > :not(header, [inert])") ?? null;
    if (!root || !body) return;
    if (scene.is === "cards") for (const card of body.children as Iterable<HTMLElement>) spots.current.set(card.dataset.card ?? "", spotOf(card));
    const before = last.current;
    const spot = spotOf(body);
    last.current = { ...scene, header, body, spot };
    if (!before || before.id === scene.id || !before.body || isStill()) return;

    for (const old of root.querySelectorAll(":scope > [inert]")) old.remove();
    const easing = curve("--motion-tools-curve");

    /** A copy of what was there, in its old place, until its movement ends. */
    function leave(element: HTMLElement, { left, top, width, height }: Spot, frames: PropertyIndexedKeyframes, timing: KeyframeAnimationOptions): HTMLElement {
      const copy = element.cloneNode(true) as HTMLElement;
      copy.inert = true;
      copy.ariaHidden = "true";
      Object.assign(copy.style, { position: "absolute", left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, margin: "0", pointerEvents: "none" });
      root!.append(copy);
      const list = scrolled.current ? [...element.querySelectorAll("*")].indexOf(scrolled.current.list) : -1;
      if (list >= 0) copy.querySelectorAll("*")[list].scrollTop = scrolled.current!.top;
      const leaving = copy.animate(frames, { fill: "forwards", ...timing });
      leaving.onfinish = leaving.oncancel = () => copy.remove();
      return copy;
    }

    if (before.header && header && before.header !== header) {
      const side = scene.is === "cards" || before.is === "settings" ? -SWAP.step : SWAP.step;
      leave(before.header, spotOf(header), { opacity: [1, 0], translate: ["0px", `${-side}px`] }, { duration: SWAP.outMs, easing: "ease-out" });
      header.animate({ opacity: [0, 1], translate: [`${side}px`, "0px"] }, { duration: SWAP.ms, easing: "ease-out" });
    }

    if (scene.is === "settings" || before.is === "settings") {
      const side = scene.is === "settings" ? SWAP.step : -SWAP.step;
      leave(before.body, before.spot, { opacity: [1, 0], translate: ["0px", `${-side}px`] }, { duration: SWAP.outMs, easing: "ease-out" });
      body.animate({ opacity: [0, 1], translate: [`${side}px`, "0px"] }, { duration: SWAP.ms, easing: "ease-out" });
      return;
    }

    const small = spots.current.get((scene.is === "tool" ? scene.card : before.card) ?? "");
    if (scene.is === "cards") {
      body.animate({ opacity: [0, 1] }, { duration: TOOLS.fadeMs, delay: TOOLS.shrinkMs / 3, easing: "ease-out", fill: "backwards" });
      if (!small) return void leave(before.body, before.spot, { opacity: [1, 0] }, { duration: SWAP.outMs, easing: "ease-out" });
      const copy = leave(before.body, before.spot, { clipPath: [WHOLE, clipTo(small, before.spot)], opacity: [1, 1, 0] }, { duration: TOOLS.shrinkMs, easing });
      for (const part of copy.children) part.animate({ opacity: [1, 0] }, { duration: TOOLS.partOutMs, easing: "ease-out", fill: "forwards" });
      return;
    }

    const grows = before.is === "cards" && scene.grows && small;
    const copy = leave(before.body, before.spot, { opacity: [1, 0] }, { duration: before.is === "cards" ? SWAP.outMs : TOOLS.partOutMs, easing: "ease-out" });
    // The new card is there at once, and two of them would be lighter than one.
    if (before.is === "tool") copy.style.background = "none";
    if (grows) {
      const pressed = copy.querySelector<HTMLElement>(`[data-card="${scene.card}"]`);
      if (pressed) pressed.style.background = "none";
      body.animate({ clipPath: [clipTo(small, spot), WHOLE] }, { duration: TOOLS.growMs, easing: curve("--motion-spring") });
    } else if (before.is === "cards") body.animate({ opacity: [0, 1] }, { duration: TOOLS.fadeMs, easing: "ease-out" });
    comeParts(body, grows ? TOOLS.growMs / 4 : TOOLS.waitMs);
  });

  useLayoutEffect(() => {
    const root = stage.current;
    const scroll = ({ target }: Event) => {
      const list = target as Element;
      scrolled.current = { list, top: list.scrollTop };
    };
    root?.addEventListener("scroll", scroll, true);
    return () => {
      root?.removeEventListener("scroll", scroll, true);
      // What changes while the tab is hidden does not move once it shows.
      last.current = null;
    };
  }, []);
  return stage;
}
