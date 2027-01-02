import { useLayoutEffect, useRef, type RefObject } from "react";
import { LOCKED, TAILSCALE } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";
import { box, comeIn, EASE, glideGround, lay, seenIn, spotIn, type Spot } from "../../ui/moves.ts";
import { useQuiet } from "../../ui/quiet.ts";

const CURVE = "--motion-tailscale-curve";

/** A place on the map. */
export interface Point {
  x: number;
  y: number;
}

const { centre, spots } = TAILSCALE.map;

/** The line from this computer to a device, as an SVG path. */
export const lineTo = ({ x, y }: Point) => `M${centre.x} ${centre.y}L${x} ${y}`;
const drawn = (to: Point) => `path("${lineTo(to)}")`;

const NODES = ":scope > .node:not([inert])";
const LINES = ":scope > svg > path";

/** How a line grows from the middle: by its own length, as a dashed one cannot by its dashes. */
function growLine(line: Element, waitMs: number, ms: number, id = "") {
  const way = { duration: ms, delay: waitMs, easing: curve(CURVE), fill: "backwards" } as const;
  line.animate([{ d: drawn(centre), offset: 0 }], { ...way, id });
  // Its round end would be seen in the middle before.
  line.animate([{ opacity: 0, offset: 0 }], { duration: 1, delay: waitMs, fill: "backwards" });
}

/** A device with its circle, or the ring around one. */
function growNode(node: Element, waitMs: number, circle = node.querySelector(".circle")) {
  const { circleMs, fadeMs, small } = TAILSCALE.grow;
  const fade = { duration: fadeMs, delay: waitMs, easing: EASE, fill: "backwards" } as const;
  node.animate([{ opacity: 0, offset: 0 }], fade);
  circle?.animate([{ scale: small, offset: 0 }], { duration: circleMs, delay: waitMs, easing: curve("--motion-spring"), fill: "backwards" });
}

/** The map opens: the lines grow from this computer, and each device comes at the end of its own. The first `flown` circles, this computer's before the others, are there already. */
export function growMap(map: HTMLElement, startMs = 0, flown = 0) {
  if (isStill()) return;
  const { ownMs, waitMs, nextMs, lineMs, circleWaitMs, moreWaitMs, moreMs, small } = TAILSCALE.grow;
  const own = map.querySelector(`${NODES}[data-own]`);
  const nodes = [...map.querySelectorAll(`${NODES}:not([data-own])`)];
  const spring = curve("--motion-spring");
  if (own && !flown) own.querySelector(".circle")?.animate([{ scale: small, offset: 0 }], { duration: ownMs, delay: startMs, easing: spring, fill: "backwards" });
  for (const [i, line] of map.querySelectorAll(LINES).entries()) growLine(line, startMs + waitMs + i * nextMs, lineMs, "grow");
  for (const [i, node] of nodes.entries()) if (i + 1 >= flown) growNode(node, startMs + waitMs + i * nextMs + circleWaitMs);
  const at = nodes.findIndex((node) => node.ariaPressed === "true");
  const ring = map.querySelector(".picked");
  if (ring) growNode(ring, at < 0 ? startMs : startMs + waitMs + at * nextMs + circleWaitMs, ring);
  map.querySelector(".more")?.animate([{ opacity: 0, offset: 0 }], { duration: moreMs, delay: startMs + moreWaitMs, easing: EASE, fill: "backwards" });
}

interface Place {
  at: Point;
  node: HTMLElement;
  line: Element | undefined;
}

/** How far it is from its place just now. */
function offsetOf(element: Element): [number, number] {
  const [x = 0, y = 0] = getComputedStyle(element).translate.split(" ").map((part) => Number.parseFloat(part) || 0);
  return [x, y];
}

const cancel = (element: Element, id: string) => {
  for (const animation of element.getAnimations()) if (animation.id === id) animation.cancel();
};

const isGrowing = (line: Element) => line.getAnimations().some(({ id, playState }) => id === "grow" && playState === "running");

/** A device goes to another spot, and its line with it. */
function glide(from: Point, { at, node, line }: Place) {
  const { ms, curve: name } = TAILSCALE.glide;
  const [x, y] = offsetOf(node);
  const seen = { x: from.x + x, y: from.y + y };
  const way = { id: "glide", duration: ms, easing: curve(name) };
  cancel(node, "glide");
  node.animate({ translate: [`${seen.x - at.x}px ${seen.y - at.y}px`, "0px 0px"] }, way);
  if (!line || isGrowing(line)) return;
  cancel(line, "glide");
  line.animate([{ d: drawn(seen), offset: 0 }], way);
}

/** Lies on the map only until it has faded. */
function fadeOut(layer: Element, old: Element) {
  const copy = old.cloneNode(true) as HTMLElement;
  copy.inert = true;
  copy.ariaHidden = "true";
  layer.append(copy);
  const fading = copy.animate({ opacity: [0] }, { duration: TAILSCALE.glide.outMs, easing: EASE, fill: "forwards" });
  fading.onfinish = fading.oncancel = () => copy.remove();
}

/**
 * The map whenever it changes: the devices glide to their spots, a new one grows at the end of its line and one that is gone fades, and the
 * one ring goes to the chosen one. `at`: where each device stands, by its id. When the tab comes on show, the whole map grows.
 */
export function useMapMoves(map: RefObject<HTMLElement | null>, at: ReadonlyMap<string, Point>, chosen: string | undefined) {
  const isQuiet = useQuiet();
  const last = useRef<{ places: Map<string, Place>; chosen: string | undefined; ring: string } | null>(null);

  useLayoutEffect(() => {
    const host = map.current;
    const ring = host?.querySelector<HTMLElement>(":scope > .picked");
    const over = host?.querySelector(":scope > svg > .over");
    if (!host || !ring || !over) return;
    const before = last.current;
    const lines = new Map([...host.querySelectorAll<SVGElement>(LINES)].map((line) => [line.dataset.id, line]));
    const places = new Map<string, Place>();
    for (const node of host.querySelectorAll<HTMLElement>(NODES)) {
      const id = node.dataset.id ?? "";
      places.set(id, { at: at.get(id) ?? centre, node, line: lines.get(id) });
    }
    const moves = before !== null && !isStill() && !isQuiet();

    const picked = chosen === undefined ? undefined : places.get(chosen);
    const size = picked?.node.querySelector<HTMLElement>(".circle")?.offsetWidth ?? 0;
    const place = picked ? box({ left: picked.at.x - size / 2, top: picked.at.y - size / 2, width: size, height: size }) : null;
    const key = JSON.stringify(place);
    ring.hidden = !place;
    if (place && before?.ring !== key) {
      // It may still be on its way.
      const { left, top, width, height } = getComputedStyle(ring);
      cancel(ring, "glide");
      Object.assign(ring.style, place);
      const { ms, curve: name } = before?.chosen === chosen ? TAILSCALE.glide : TAILSCALE.ring;
      if (moves && before.ring !== "null") ring.animate([{ left, top, width, height }, place], { id: "glide", duration: ms, easing: curve(name) });
    }
    last.current = { places, chosen, ring: key };
    if (!before) return;

    // One that is learned of while the map opens comes with the others.
    const opens = !moves && [...lines.values()].some(isGrowing);
    for (const [id, place] of places) {
      const old = before.places.get(id);
      if (!old) {
        if (!moves && !opens) continue;
        if (place.line) growLine(place.line, 0, TAILSCALE.grow.lineMs, "grow");
        growNode(place.node, TAILSCALE.grow.circleWaitMs);
      } else if (moves && (old.at.x !== place.at.x || old.at.y !== place.at.y)) glide(old.at, place);
    }
    if (!moves) return;
    for (const [id, { node, line }] of before.places) {
      if (places.has(id)) continue;
      fadeOut(host, node);
      if (line) fadeOut(over, line);
    }
  });

  useLayoutEffect(() => {
    if (map.current && isQuiet()) growMap(map.current);
    return () => void (last.current = null);
  }, []);
}

/** The exit node in use is always on the first spot. */
const EXIT = spots[0];

/** The colour of the exit node runs along its line, over what the line was: its `data-line`. */
export function runToExit(map: HTMLElement, id: string, was: string) {
  const line = [...map.querySelectorAll<SVGElement>(LINES)].find((one) => one.dataset.id === id);
  const under = map.querySelector(":scope > svg > .under");
  if (!line || !under) return;
  const { waitMs, ms } = TAILSCALE.exit;
  const copy = line.cloneNode() as SVGElement;
  copy.dataset.line = was;
  under.append(copy);
  const gliding = line.getAnimations().find((animation) => animation.id === "glide")?.effect as KeyframeEffect | undefined;
  if (gliding) copy.animate(gliding.getKeyframes() as Keyframe[], { duration: TAILSCALE.glide.ms, easing: curve(TAILSCALE.glide.curve) });
  const standing = copy.animate({ opacity: [1, 1] }, waitMs + ms);
  standing.onfinish = standing.oncancel = () => copy.remove();
  growLine(line, waitMs, ms);
}

/** And back to this computer, once none or another one is used. */
export function runFromExit(map: HTMLElement) {
  const over = map.querySelector(":scope > svg > .over");
  if (!over) return;
  // The line below has its own colour at once.
  for (const line of map.querySelectorAll(LINES)) for (const animation of line.getAnimations()) if (animation instanceof CSSTransition) animation.cancel();
  const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  line.setAttribute("d", lineTo(EXIT));
  line.dataset.line = "exit";
  over.append(line);
  const going = line.animate({ d: [drawn(EXIT), drawn(centre)] }, { duration: TAILSCALE.exit.backMs, easing: curve(CURVE), fill: "forwards" });
  going.onfinish = going.oncancel = () => line.remove();
}

/** What is there fades in its place, after so long. */
const fadeIn = (parts: Iterable<Element>, waitMs: number) => comeIn(parts, { ms: 0, fadeMs: TAILSCALE.connect.fadeMs, curve: CURVE, waitMs });

/** The card that said there is no connection splits into the map and the card beside it, and the three dots of its icon fly to the first circles. */
export function connect(stage: HTMLElement) {
  const next = stage.querySelector<HTMLElement>(":scope > .swap > :not([inert])");
  const old = stage.querySelector<HTMLElement>(":scope > .swap > [inert] .message");
  const [map, about] = next?.querySelectorAll<HTMLElement>(".devices > .card") ?? [];
  if (!next) return;
  if (!old || !map || !about) return fadeIn([next], 0);
  const { waitMs, ms, cornerMs, flyMs, dot, dots, headMs, wordsMs, linesMs } = TAILSCALE.connect;

  const whole = seenIn(stage, old);
  const left = (whole.width * map.offsetWidth) / (map.offsetWidth + about.offsetWidth);
  const way = { ms, curve: CURVE, waitMs, cornerMs };
  glideGround(stage, map, { ...whole, width: left }, { ...way, cut: "right" });
  glideGround(stage, about, { ...whole, left: whole.left + left, width: whole.width - left }, { ...way, cut: "left" });
  old.style.background = "none";

  const icon = old.querySelector<SVGElement>('.tile[data-icon="nodes"] .icon');
  const circles = [map.querySelector(`${NODES}[data-own]`), ...[...map.querySelectorAll(`${NODES}:not([data-own])`)].slice(0, dots.length - 1)]
    .map((node) => node?.querySelector<HTMLElement>(".circle"))
    .filter((circle) => circle !== null && circle !== undefined);
  if (icon) {
    const [from, { color }] = [seenIn(stage, icon), getComputedStyle(icon)];
    const unit = from.width / 16;
    const fly = { duration: flyMs, delay: waitMs, easing: curve("--motion-spring"), fill: "backwards" } as const;
    for (const [i, circle] of circles.entries()) {
      const to = spotIn(stage, circle);
      const x = from.left + dots[i].x * unit - to.left - to.width / 2;
      const y = from.top + dots[i].y * unit - to.top - to.height / 2;
      circle.animate([{ translate: `${x}px ${y}px`, scale: String((2 * dot * unit) / to.width), backgroundColor: color, offset: 0 }], fly);
      fadeIn([...circle.children, ...circle.parentElement!.querySelectorAll(".name")], wordsMs);
    }
    // They come from outside the map.
    map.animate({ overflow: ["visible", "visible"] }, waitMs + flyMs);
  }
  growMap(map, linesMs, icon ? circles.length : 0);
  fadeIn(next.querySelectorAll(":scope > header"), headMs);
  fadeIn(about.children, wordsMs);
}

/** How a file that is sent ends: its bar shrinks into the tick, or the row shakes. `end`: what stands at the end of the row. */
export function useSendEnds(end: RefObject<HTMLElement | null>, is: string) {
  const isQuiet = useQuiet();
  const last = useRef<{ is: string; bar: Spot | null } | null>(null);
  useLayoutEffect(() => {
    const row = end.current?.closest<HTMLElement>(".row");
    if (!row) return;
    const bar = row.querySelector<HTMLElement>("progress");
    const before = last.current;
    last.current = { is, bar: bar && spotIn(row, bar) };
    if (!before || before.is === is || isStill() || isQuiet()) return;
    const { ms, tickWaitMs, tickMs, fadeMs, small } = TAILSCALE.sent;
    if (bar) bar.animate({ opacity: [0, 1] }, { duration: TAILSCALE.there.ms, easing: EASE });
    if (is === "failed") row.animate({ translate: LOCKED.shake.map((x) => `${x}px`) }, { duration: LOCKED.shakeMs, easing: "ease-in-out" });
    const tick = row.querySelector<HTMLElement>(".done");
    if (!tick) return;
    const later = { delay: tickWaitMs, fill: "backwards" } as const;
    tick.animate([{ scale: small, offset: 0 }], { duration: tickMs, easing: curve("--motion-spring"), ...later });
    tick.animate([{ opacity: 0, offset: 0 }], { duration: fadeMs, easing: EASE, ...later });
    if (!before.bar) return;
    const { left, width } = spotIn(row, tick);
    const { height } = before.bar;
    const line = document.createElement("span");
    line.className = "bar";
    const to = box({ ...before.bar, left: left + (width - height) / 2, width: height });
    lay(row, line)(line.animate([box(before.bar), to], { duration: ms, easing: curve(CURVE), fill: "forwards" }));
    line.animate({ opacity: [1, 0] }, { duration: ms - tickWaitMs, delay: tickWaitMs, easing: EASE, fill: "forwards" });
  });
  useLayoutEffect(() => () => void (last.current = null), []);
}

/** The address of a port that was just shared is written from left to right. */
export function write(line: HTMLElement) {
  const { writeWaitMs, writeMs } = TAILSCALE.share;
  line.animate({ clipPath: ["inset(0 100% 0 0)", "inset(0 0 0 0)"] }, { duration: writeMs, delay: writeWaitMs, fill: "backwards" });
}

/** What stands under a list goes along when that gets longer or shorter. */
export function useGoesAlong<Element extends HTMLElement>() {
  const isQuiet = useQuiet();
  const ref = useRef<Element>(null);
  const last = useRef<number | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return void (last.current = null);
    const [before, top] = [last.current, element.offsetTop];
    last.current = top;
    if (before === null || before === top || isStill() || isQuiet()) return;
    const from = before - top + offsetOf(element)[1];
    cancel(element, "glide");
    element.animate({ translate: [`0px ${from}px`, "0px 0px"] }, { id: "glide", duration: TAILSCALE.glide.ms, easing: curve(TAILSCALE.glide.curve) });
  });
  useLayoutEffect(() => () => void (last.current = null), []);
  return ref;
}
