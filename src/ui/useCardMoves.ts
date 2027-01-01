import { useLayoutEffect, useRef } from "react";
import { CARDS } from "../assets/theme/island.ts";
import { curve, isStill } from "./motion.ts";

interface Place {
  card: HTMLElement;
  left: number;
  /** From the top of what can be seen, not of the whole list. */
  top: number;
  /** On its way there, and from how far. */
  moving: { animation: Animation; x: number; y: number } | null;
}

interface Ways {
  /** The new ones come one after the other, also when there was none before; see `useCameBack`. Those that go do so too, and then the others move. */
  oneByOne?: boolean;
  /** The first card of a list that was seen empty comes too. */
  fromNone?: boolean;
  /** "1" for rows, which only fade. */
  small?: string;
  /** Where a new one slides in from, such as "-40px", when others are there already, or with `fromNone`; it does not grow then, and one that goes only fades. */
  slide?: string;
  /**
   * For a list with a movement of its own, in which the one that goes the farthest passes over the others, or the one going up of two that change places; with `waitMs` its new ones
   * come after so long, and all is over in `ms`.
   */
  glide?: { ms: number; curve: string; outMs?: number; waitMs?: number };
  /** Asked at every change: whether the cards take their places without moving (`useJustShown`). */
  isQuiet?: () => boolean;
}

/** Where a card is seen now, also in the middle of a movement. */
function seenAt({ left, top, moving }: Place): [number, number] {
  if (!moving || moving.animation.playState !== "running") return [left, top];
  const rest = 1 - (moving.animation.effect?.getComputedTiming().progress ?? 1);
  return [left + moving.x * rest, top + moving.y * rest];
}

/**
 * Moves the cards of a grid whenever it changes: those that stay glide to their new places, one that is gone shrinks away
 * and a new one grows in. `cards` is the grid that scrolls, each card with a `data-key`; `gone` lies over it and holds
 * those on their way out. Another `list`, such as another filter, starts from the top.
 */
export function useCardMoves<Cards extends HTMLElement, Gone extends HTMLElement>(list: string, { oneByOne = false, fromNone = false, small = CARDS.small, slide, glide, isQuiet }: Ways = {}) {
  const cards = useRef<Cards>(null);
  const gone = useRef<Gone>(null);
  const places = useRef(new Map<string, Place>());
  const shown = useRef(list);
  const seen = useRef(false);
  /** How high it was: a list may be as high as its cards, and one that goes lay in the higher one. */
  const height = useRef(0);
  /** How far the list was scrolled when the places were taken, and how far it was since. */
  const scrolled = useRef({ taken: 0, now: 0 });

  useLayoutEffect(() => {
    const grid = cards.current;
    if (!grid) return;
    // What the user scrolled away has moved already.
    const by = scrolled.current.now - scrolled.current.taken;
    if (by) for (const place of places.current.values()) place.top -= by;
    if (shown.current !== list) grid.scrollTop = 0;
    shown.current = list;
    scrolled.current = { taken: grid.scrollTop, now: grid.scrollTop };
    grid.onscroll = () => void (scrolled.current.now = grid.scrollTop);
    const before = places.current;
    const now = new Map<string, Place>();
    for (const card of grid.children as Iterable<HTMLElement>) {
      const key = card.dataset.key ?? "";
      now.set(key, { card, left: card.offsetLeft, top: card.offsetTop - grid.scrollTop, moving: null });
    }
    places.current = now;
    const first = !before.size && !(fromNone && seen.current);
    seen.current = true;
    const high = Math.max(height.current, grid.clientHeight);
    height.current = grid.clientHeight;
    if ((first && !oneByOne) || isStill() || isQuiet?.()) return;

    const canBeSeen = (top: number, card: HTMLElement) => top < high && top + (card.offsetHeight || CARDS.step) > 0;
    let went = 0;
    for (const [key, place] of before) {
      const [left, top] = seenAt(place);
      if (now.has(key) || !gone.current || !canBeSeen(top, place.card)) continue;
      const copy = place.card.cloneNode(true) as HTMLElement;
      Object.assign(copy.style, { position: "absolute", left: `${left}px`, top: `${top}px` });
      gone.current.append(copy);
      // From how it looks: one that is dragged is small and dim already.
      const size = Number.parseFloat(getComputedStyle(copy).scale) || 1;
      const leaving = copy.animate({ opacity: [0], scale: [slide ? size : size * Number(small)].map(String) }, { duration: glide?.outMs ?? CARDS.outMs, delay: oneByOne ? went++ * CARDS.nextMs : 0, easing: "ease-out", fill: "forwards" });
      leaving.onfinish = leaving.oncancel = () => copy.remove();
    }
    const easing = curve("--motion-spring");
    const room = went > 1 ? { delay: CARDS.roomMs, fill: "backwards" as const } : {};
    const way = glide ? { duration: glide.ms, easing: curve(glide.curve) } : { duration: CARDS.ms, easing, ...room };
    const coming = glide?.waitMs === undefined ? { duration: CARDS.ms, easing } : { duration: glide.ms - glide.waitMs, easing: "ease-out" };
    const far = [...now].map(([key, { top }]) => ({ key, by: (before.get(key)?.top ?? top) - top }));
    const most = Math.max(...far.map(({ by }) => Math.abs(by)));
    const farthest = far.filter(({ by }) => Math.abs(by) === most);
    // Of two that change places, the one going up.
    const passes = !glide || !most ? undefined : farthest.length === 2 && farthest[0].by === -farthest[1].by ? farthest.find(({ by }) => by > 0) : farthest.length === 1 ? farthest[0] : undefined;
    // Lower than it was, it would cut off those still on their way up.
    if (high > grid.clientHeight && grid.scrollHeight <= grid.clientHeight) grid.animate({ overflow: ["visible", "visible"] }, way.duration);
    let come = 0;
    for (const [key, place] of now) {
      const { card, left, top } = place;
      const old = before.get(key);
      if (!old) {
        if (!canBeSeen(top, card)) continue;
        const delay = (glide?.waitMs ?? 0) + (oneByOne ? come++ * CARDS.nextMs : 0);
        const from = slide && (before.size || fromNone) ? { translate: [slide, "0px"] } : { scale: [small, "1"] };
        card.animate({ opacity: [0, 1], ...from }, { ...coming, delay, fill: "backwards" });
        continue;
      }
      if (old.left === left && old.top === top) {
        // Nothing new for it: a movement goes on.
        place.moving = old.moving;
        continue;
      }
      const [fromLeft, fromTop] = seenAt(old);
      if (!canBeSeen(top, card) && !canBeSeen(fromTop, card)) continue;
      old.moving?.animation.cancel();
      const [x, y] = [fromLeft - left, fromTop - top];
      // It needs a background of its own, or the others would be read through it.
      const over = key === passes?.key ? { zIndex: ["1", "1"], backgroundColor: Array(2).fill("var(--color-background-surface)") } : {};
      place.moving = { animation: card.animate({ translate: [`${x}px ${y}px`, "0px 0px"], ...over }, way), x, y };
    }
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(
    () => () => {
      places.current.clear();
      seen.current = false;
      height.current = 0;
      scrolled.current = { taken: 0, now: 0 };
    },
    [],
  );
  return [cards, gone] as const;
}
