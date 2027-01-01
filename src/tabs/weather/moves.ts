import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { LOCKED, SWAP, WEATHER } from "../../assets/theme/island.ts";
import type { Weather } from "../../weather/state.ts";
import { curve, isStill } from "../../ui/motion.ts";
import type { View } from "./Forecasts.tsx";

const { part: PART } = WEATHER;
const EASE = "ease-out";
const NAME = "--motion-weather-curve";

interface Spot {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where it lies in the stage, which is positioned, whatever moves it just now. */
function spotIn(stage: HTMLElement, element: HTMLElement): Spot {
  let [left, top] = [0, 0];
  for (let at: HTMLElement | null = element; at && at !== stage; at = at.offsetParent as HTMLElement | null) {
    left += at.offsetLeft;
    top += at.offsetTop;
  }
  return { left, top, width: element.offsetWidth, height: element.offsetHeight };
}

const box = ({ left, top, width, height }: Spot) => ({ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });

/** Something that lies in the stage only while it moves. */
function lay(stage: HTMLElement, element: HTMLElement) {
  element.inert = true;
  element.ariaHidden = "true";
  stage.append(element);
  return (animation: Animation) => {
    animation.onfinish = animation.oncancel = () => element.remove();
  };
}

/** A copy of what was there fades away in its place. */
function leave(stage: HTMLElement, old: HTMLElement, spot: Spot, what: "view" | "places" | "message" | "whole", outMs: number) {
  const layer = document.createElement("div");
  layer.className = "weather leaving";
  layer.dataset.what = what;
  const copy = old.cloneNode(true) as HTMLElement;
  Object.assign(copy.style, { position: "absolute", ...box(spot) });
  layer.append(copy);
  lay(stage, layer)(layer.animate({ opacity: [1, 0] }, { duration: outMs, easing: EASE, fill: "forwards" }));
}

interface GroundWay {
  ms: number;
  waitMs?: number;
  /** It comes within this time, when it does not stand for one that was there. */
  fadeMs?: number;
  /** The side on which it has just been cut. */
  cut?: "left" | "right";
}

/** One ground goes from `from` to where the card stands, which has none of its own until then. */
function glideGround(stage: HTMLElement, card: HTMLElement, from: Spot, { ms, waitMs = 0, fadeMs, cut }: GroundWay) {
  const ground = document.createElement("span");
  ground.className = "moving-ground";
  const to = spotIn(stage, card);
  lay(stage, ground)(ground.animate([box(from), box(to)], { duration: ms, delay: waitMs, easing: curve(NAME), fill: "both" }));
  card.animate({ backgroundColor: ["transparent", "transparent"] }, { duration: ms + waitMs });
  if (fadeMs) ground.animate({ opacity: [0, 1] }, { duration: fadeMs, easing: EASE });
  if (cut) {
    const round = "var(--size-radius-lg)";
    ground.animate({ borderRadius: [cut === "right" ? `${round} 0 0 ${round}` : `0 ${round} ${round} 0`, round] }, { duration: WEATHER.arrive.cornerMs, easing: EASE });
  }
}

/** They come one after the other, `step` pixels from the right. */
function come(parts: Iterable<Element>, waitMs: number, nextMs = 0, step = 0) {
  for (const [i, part] of [...parts].entries()) {
    const delay = waitMs + i * nextMs;
    part.animate({ opacity: [0, 1] }, { duration: PART.fadeMs, delay, easing: EASE, fill: "backwards" });
    if (step) part.animate({ translate: [`${step}px`, "0px"] }, { duration: PART.ms, delay, easing: curve(NAME), fill: "backwards" });
  }
}

/** Those that can be seen; the rest of the 24 hours are there already. */
const columnsOf = (card: Element) => {
  const all = [...card.querySelectorAll<HTMLElement>(".hours > :first-child > li, .days > li")];
  const width = (card as HTMLElement).offsetWidth;
  return all.filter((column) => column.offsetLeft < width);
};
/** The columns of a card come in turn, and the ground of the first with it. */
function comeInTurn(card: Element, waitMs: number, nextMs: number, step: number) {
  come(columnsOf(card), waitMs, nextMs, step);
  card.querySelector(".hours:not([data-few])")?.animate({ opacity: [0, 1] }, { duration: PART.fadeMs, delay: waitMs, easing: EASE, fill: "backwards", pseudoElement: "::before" });
}
/** What a card of one of two places holds under its name, without the sentence of one that waits. */
const held = (card: Element) => [...card.querySelectorAll(".glance > div:first-child, .glance li, .days > li"), ...card.querySelectorAll(":scope > p:not(.waiting)")];

interface Home {
  /** The cards, or the message in their place. */
  element: HTMLElement;
  spot: Spot;
  /** Of each card. */
  spots: Spot[];
  view: View;
  ids: number[];
  ready: Set<number>;
}

/**
 * Moves the cards of the forecasts from one look to the next: Today and 7 days, the message while nothing is known and the first
 * forecast, one place and two. `stage` holds the screens of the tab, and `isHome` tells whether the forecasts or that message are the one shown.
 */
export function useHomeMoves(stage: RefObject<HTMLElement | null>, isHome: boolean, { places }: Weather, view: View, isQuiet: () => boolean) {
  const last = useRef<Home | null>(null);
  /** Since when they are there again after another screen. */
  const since = useRef(Infinity);

  useLayoutEffect(() => {
    const host = stage.current;
    if (!isHome) return void (since.current = Infinity);
    const element = host?.querySelector<HTMLElement>(":scope > .swap > :not([inert]) > :is(.cards, .message)");
    if (!host || !element) return;
    if (since.current === Infinity) since.current = last.current ? performance.now() : -Infinity;
    const fresh = performance.now() - since.current < SWAP.ms;
    const cards = [...element.querySelectorAll<HTMLElement>(":scope > .card")];
    const before = last.current;
    const now: Home = {
      element,
      spot: spotIn(host, element),
      spots: cards.map((card) => spotIn(host, card)),
      view,
      ids: places.map(({ id }) => id),
      ready: new Set(places.filter(({ forecast }) => forecast).map(({ id }) => id)),
    };
    last.current = now;
    if (!before || !cards.length || isStill() || isQuiet()) return;

    if (before.element.matches(".message")) {
      if (fresh) return;
      const { ms, outMs, waitMs, rowMs, lineMs, columnsMs, nextMs, step } = WEATHER.arrive;
      leave(host, before.element, before.spot, "message", outMs);
      const whole = before.spot;
      const [first, second] = now.spots;
      const middle = second ? (first.left + first.width + second.left) / 2 : whole.width;
      glideGround(host, cards[0], { ...whole, width: middle - whole.left }, { ms, cut: second && "right" });
      if (second) glideGround(host, cards[1], { ...whole, left: middle, width: whole.left + whole.width - middle }, { ms, cut: "left" });
      const head = element.parentElement?.querySelector(":scope > header");
      if (head) come([head], waitMs);
      for (const card of cards) {
        if (card.matches(".place")) {
          come([card.children[0]], waitMs);
          come(held(card), waitMs + rowMs, rowMs);
        } else if (card.matches(".now")) {
          come([...card.querySelectorAll(":scope > :not(dl), dl > *")], waitMs, rowMs);
        } else {
          come(card.querySelectorAll(":scope > .line"), lineMs);
          comeInTurn(card, columnsMs, nextMs, step);
        }
      }
      return;
    }

    if (before.ids.length === 1 && now.ids.length === 2 && now.ids.includes(before.ids[0])) {
      const { ms, waitMs, outMs, partsMs, nextMs, titleMs, saidMs } = WEATHER.second;
      // Right after the search there is nothing to be seen of the one card yet.
      if (!fresh) leave(host, before.element, before.spot, "whole", outMs);
      const stays = now.ids.indexOf(before.ids[0]);
      const [old, added] = [cards[stays], cards[1 - stays]];
      const spot = now.spots[1 - stays];
      const { left, width } = now.spot;
      const edge = stays === 0 ? left + width : left;
      glideGround(host, old, now.spot, { ms, waitMs, fadeMs: fresh ? outMs : undefined });
      glideGround(host, added, { ...spot, left: edge, width: 0 }, { ms, waitMs, fadeMs: waitMs + outMs });
      come([old.children[0]], partsMs);
      come(held(old), partsMs, nextMs);
      const title = added.children[0];
      come([title], titleMs);
      title.animate({ translate: [`${stays === 0 ? edge - spot.left : -spot.width}px`, "0px"] }, { duration: ms, delay: waitMs, easing: curve(NAME), fill: "backwards" });
      come(added.querySelectorAll(".waiting"), saidMs);
      come(held(added), saidMs, nextMs);
      return;
    }

    if (before.view !== view && before.ids.join() === now.ids.join()) {
      const { ms, outMs, nowWaitMs, waitMs, nextMs, step } = WEATHER.view;
      const isPlaces = cards.length === 2 && cards[0].matches(".place");
      leave(host, before.element, before.spot, isPlaces ? "places" : "view", outMs);
      if (!isPlaces) glideGround(host, cards[cards.length - 1], before.spots[before.spots.length - 1], { ms });
      for (const card of cards) {
        if (card.matches(".now")) {
          card.animate({ opacity: [0, 1] }, { duration: PART.fadeMs, delay: nowWaitMs, easing: EASE, fill: "backwards" });
          continue;
        }
        come(card.querySelectorAll(":scope > .line, .glance, :scope > p"), waitMs);
        if (!card.querySelector(".glance")) comeInTurn(card, waitMs, nextMs, step);
      }
      return;
    }

    if (now.ids.length !== 2) return;
    for (const [i, id] of now.ids.entries()) {
      if (!now.ready.has(id) || before.ready.has(id) || !before.ids.includes(id)) continue;
      come(held(cards[i]), WEATHER.tell.waitMs, WEATHER.tell.nextMs);
    }
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(
    () => () => {
      last.current = null;
      since.current = Infinity;
    },
    [],
  );
}

interface Line {
  isSearch: boolean;
  /** The button in the top row that opens the search, or the field. */
  element: HTMLElement | null;
  spot: Spot | null;
}

/** The button that opens the search becomes its field, which stretches to the left, and the field becomes the button again; unless `isOver`, when a place was added. */
export function useSearchStretch(stage: RefObject<HTMLElement | null>, isSearch: boolean, isOver: boolean) {
  const last = useRef<Line | null>(null);

  useLayoutEffect(() => {
    const host = stage.current;
    if (!host) return;
    const find = isSearch ? "header > .search" : "header [data-asks-text]";
    const element = host.querySelector<HTMLElement>(`:scope > .swap > :not([inert]) > ${find}`);
    const before = last.current;
    last.current = { isSearch, element, spot: element && spotIn(host, element) };
    if (!before || before.isSearch === isSearch || isOver || !element || !before.element || !before.spot || isStill()) return;

    const { ms, iconMs, backMs, wordsMs, wordsWaitMs, curve: name } = WEATHER.field;
    const moving = document.createElement("span");
    moving.className = "weather moving-field";
    const icons = [before.element, element].map((line) => {
      const icon = line.querySelector<SVGElement>(".icon")!;
      const copy = icon.cloneNode(true) as SVGElement;
      return [icon, copy] as const;
    });
    const way = { duration: ms, easing: curve(name) };
    const to = last.current.spot!;
    lay(host, moving)(moving.animate([box(before.spot), box(to)], { ...way, fill: "forwards" }));
    for (const [i, [, copy]] of icons.entries()) {
      copy.dataset.of = isSearch === (i === 1) ? "field" : "button";
      moving.append(copy);
      copy.animate({ opacity: i ? [0, 1] : [1, 0] }, { duration: iconMs, delay: isSearch ? 0 : backMs, easing: EASE, fill: "both" });
    }

    // The one that moves stands for both.
    const gone = host.querySelector<HTMLElement>(`:scope > .swap > [inert] > ${isSearch ? "header [data-asks-text]" : "header > .search"}`);
    gone?.style.setProperty("background", "none");
    gone?.querySelector<SVGElement>(".icon")?.style.setProperty("visibility", "hidden");
    element.animate({ backgroundColor: ["transparent", "transparent"] }, ms);
    icons[1][0].animate({ opacity: [0, 0] }, ms);
    if (isSearch) {
      element.querySelector("input")?.animate({ opacity: [0, 1] }, { duration: wordsMs, delay: wordsWaitMs, easing: EASE, fill: "backwards" });
      return;
    }
    const { color } = getComputedStyle(element);
    element.animate({ color: ["transparent", color] }, { duration: ms - backMs, delay: backMs, easing: EASE, fill: "backwards" });
  });

  useLayoutEffect(() => () => void (last.current = null), []);
}

/** Glides to where it stands now when what is above it, or before it, takes more or less room. */
export function useFollow<Element extends HTMLElement>(isQuiet: () => boolean, { ms, waitMs, curve: name }: { ms: number; waitMs: number; curve: string } = WEATHER.note) {
  const ref = useRef<Element>(null);
  const last = useRef<[left: number, top: number] | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    const before = last.current;
    last.current = element && [element.offsetLeft, element.offsetTop];
    if (!element || !before || !last.current) return;
    const [x, y] = [before[0] - last.current[0], before[1] - last.current[1]];
    if ((!x && !y) || isStill() || isQuiet()) return;
    element.animate({ translate: [`${x}px ${y}px`, "0px 0px"] }, { duration: ms, delay: waitMs, easing: curve(name), fill: "backwards" });
  });
  useLayoutEffect(() => () => void (last.current = null), []);
  return ref;
}

/** Shakes its head once when `is` has become true. */
export function useShake<Element extends HTMLElement>(is: boolean, isQuiet: () => boolean) {
  const ref = useRef<Element>(null);
  const last = useRef(is);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = is;
    if (!is || before || isStill() || isQuiet()) return;
    ref.current?.animate({ translate: LOCKED.shake.map((x) => `${x}px`) }, { duration: LOCKED.shakeMs, easing: "ease-in-out" });
  }, [is, isQuiet]);
  return ref;
}

/** The unit of the temperatures. One that was chosen in the settings is taken once the forecasts are on show again, so that they are seen to change. */
export function useUnit(chosen: boolean, isHome: boolean, isQuiet: () => boolean): boolean {
  const [unit, setUnit] = useState(chosen);
  useEffect(() => {
    if (!isHome || unit === chosen) return;
    const timer = setTimeout(() => setUnit(chosen), isStill() || isQuiet() ? 0 : WEATHER.unitMs);
    return () => clearTimeout(timer);
  });
  return unit;
}
