import { useLayoutEffect, useRef, type RefObject } from "react";
import { SYSTEM } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";
import { box, comeIn, EASE, glideGround, lay, seenIn, spotIn, type Spot } from "../../ui/moves.ts";

const NAME = "--motion-system-curve";

/** What the tab shows: one of its views, or a screen that lies over them. */
export type Look = "general" | "apps" | "disk" | "settings" | "free" | "app" | "force";

/** How one look becomes the next, when they do not slide. `app`: the one whose row it is. */
export type Way = { is: "card"; load: string } | { is: "open" | "close"; app: string } | { is: "free" | "freed" };

/** One comes at once and brings its parts itself, and the other fades. */
export const AT_ONCE = { ms: 0, outMs: SYSTEM.outMs } as const;

const come = (parts: Iterable<Element>, waitMs: number, nextMs = 0, from?: string) => comeIn(parts, { ...SYSTEM.part, curve: NAME, waitMs, nextMs, from });

const isShown = (list: HTMLElement) => (row: HTMLElement) => row.offsetTop < list.scrollTop + list.clientHeight && row.offsetTop + row.offsetHeight > list.scrollTop;

/** The rows that can be seen come from top to bottom, and the bar of each fills from the left. */
function fillList(list: HTMLElement) {
  const { waitMs, nextMs, barMs, step } = SYSTEM.list;
  const rows = ([...list.children] as HTMLElement[]).filter(isShown(list));
  come(rows, waitMs, nextMs, step);
  for (const [i, row] of rows.entries()) fill(row.querySelector(".bar i"), waitMs + i * nextMs + barMs, SYSTEM.list.fillMs);
}

const fill = (bar: Element | null, delay: number, duration: number) => bar?.animate([{ width: 0, offset: 0 }], { duration, delay, easing: curve(NAME), fill: "backwards" });

/** How the words of `to` start out to look like those of `from`: in their place, and as large. */
function wordsFrom(stage: HTMLElement, from: HTMLElement, to: HTMLElement): PropertyIndexedKeyframes {
  const size = parseFloat(getComputedStyle(from).fontSize) / parseFloat(getComputedStyle(to).fontSize);
  const [a, b] = [seenIn(stage, from), seenIn(stage, to)];
  const [dx, dy] = [a.left - b.left, a.top + a.height / 2 - b.top - b.height / 2];
  return { translate: [`${dx}px ${dy}px`, "0px 0px"], scale: [String(size), "1"] };
}

/** A button goes where the next one is, and becomes as wide; other words come in it. */
function glideButton(stage: HTMLElement, button: HTMLElement, from: HTMLElement) {
  const [a, b] = [seenIn(stage, from), seenIn(stage, button)];
  from.style.visibility = "hidden";
  const [dx, dy] = [a.left + a.width - b.left - b.width, a.top - b.top];
  const way = { duration: SYSTEM.grow.ms, easing: curve(NAME) };
  // Wherever it is held at its right end, it grows to the left.
  button.animate({ translate: [`${dx}px ${dy}px`, "0px 0px"], width: [`${a.width}px`, `${b.width}px`] }, way);
  const [old, words] = [from, button].map((of) => of.querySelector<HTMLElement>(".label"));
  if (!old || !words || old.textContent === words.textContent) return;
  const copy = document.createElement("span");
  copy.textContent = old.textContent;
  copy.className = "label leaving";
  copy.inert = true;
  copy.style.left = `${words.offsetLeft}px`;
  button.append(copy);
  const leaving = copy.animate({ opacity: [1, 0] }, { duration: SYSTEM.words.outMs, easing: EASE, fill: "forwards" });
  leaving.onfinish = leaving.oncancel = () => copy.remove();
  words.animate({ opacity: [0, 1] }, { duration: SYSTEM.words.ms, delay: SYSTEM.words.waitMs, easing: EASE, fill: "backwards" });
}

/** The card under the top row becomes that of the app's row again, which goes once it is there. */
function shrinkGround(stage: HTMLElement, from: Spot, to: Spot) {
  const { ms, fadeMs } = SYSTEM.grow;
  const ground = document.createElement("span");
  ground.className = "moving-ground";
  const colours = ["var(--color-background-card)", "var(--color-fill-hover)"];
  const radius = ["var(--size-radius-lg)", "var(--size-radius-md)"];
  const [a, b] = [box(from), box(to)];
  ground.animate([a, b], { duration: ms, easing: curve(NAME), fill: "forwards" });
  ground.animate({ backgroundColor: colours, borderRadius: radius }, { duration: ms, easing: curve(NAME), fill: "forwards" });
  lay(stage, ground)(ground.animate({ opacity: [1, 0] }, { duration: fadeMs, delay: ms, easing: EASE, fill: "forwards" }));
}

const rowOf = (host: Element, app: string) => [...host.querySelectorAll<HTMLElement>(".apps:not(.gone) > .row")].find((row) => row.dataset.key === app);

/** The facts or the choices of a card, or what can be deleted, each with its name. */
const pairsOf = (card: Element) => [...card.querySelectorAll(":scope > dt")].map((name) => [name, name.nextElementSibling!]);

/** What stands in one row comes together. */
function comeInRows(rows: Element[][], waitMs: number, nextMs: number, from?: string) {
  for (const [i, row] of rows.entries()) come(row, waitMs + i * nextMs, 0, from);
}

/** In `next`, what stands in the row at the top, without the button that came along. */
const headOf = (next: Element) => next.querySelectorAll(":scope > header > :not(h2, .button, [inert])");

/** From the looks of `old`, a copy that fades, to those of `next`. */
function move(stage: HTMLElement, way: Way, old: HTMLElement, next: HTMLElement) {
  const { ms, waitMs, nextMs, step, backMs } = SYSTEM.grow;
  for (const left of stage.querySelectorAll(":scope > :is(.moving-ground, .moving-name)")) left.remove();
  const ground = { ms, curve: NAME };

  if (way.is === "card") {
    const card = old.querySelector<HTMLElement>(`[data-load="${way.load}"]`);
    const list = next.querySelector<HTMLElement>(".apps:not(.gone)");
    if (!card || !list) return;
    const { goneMs, goneWaitMs } = SYSTEM.list;
    const spot = document.createElement("span");
    spot.className = "moving-ground";
    const whole = seenIn(stage, next);
    lay(stage, spot)(spot.animate([box(seenIn(stage, card)), box(whole)], { duration: ms, easing: curve(NAME), fill: "forwards" }));
    spot.animate({ opacity: [1, 0] }, { duration: goneMs, delay: goneWaitMs, easing: EASE, fill: "forwards" });
    card.style.background = "none";
    fillList(list);
    return;
  }

  if (way.is === "open") {
    const row = rowOf(old, way.app);
    const [title, card] = [next.querySelector<HTMLElement>("h2"), next.querySelector<HTMLElement>(".facts")];
    if (!row || !title || !card) return;
    // The copy knows nothing of the pointer that was on the row.
    row.dataset.over = "";
    glideGround(stage, card, seenIn(stage, row), { ...ground, look: { backgroundColor: ["var(--color-fill-hover)", "var(--color-background-card)"], borderRadius: ["var(--size-radius-md)", "var(--size-radius-lg)"] } });
    const name = row.querySelector<HTMLElement>("strong")!;
    title.animate({ ...wordsFrom(stage, name, title), transformOrigin: ["0 50%", "0 50%"] }, { duration: ms, easing: curve(NAME) });
    name.style.color = "transparent";
    row.style.background = "none";
    const [close, button] = [row, next].map((of) => of.querySelector<HTMLElement>(".button[data-primary]"));
    if (close && button) glideButton(stage, button, close);
    else if (button) come([button], waitMs);
    come(headOf(next), waitMs);
    comeInRows(pairsOf(card), waitMs, nextMs, step);
    return;
  }

  if (way.is === "close") {
    const row = rowOf(next, way.app);
    const [title, card] = [old.querySelector<HTMLElement>("h2"), old.querySelector<HTMLElement>(".facts")];
    if (!row || !title || !card) return;
    row.scrollIntoView({ block: "nearest" });
    shrinkGround(stage, seenIn(stage, card), seenIn(stage, row));
    const name = row.querySelector<HTMLElement>("strong")!;
    // The list cuts off what is outside of it, so a copy makes the way.
    const moving = document.createElement("span");
    moving.className = "moving-name";
    moving.textContent = title.textContent;
    const { left, top } = seenIn(stage, name);
    Object.assign(moving.style, { left: `${left}px`, top: `${top}px` });
    lay(stage, moving)(moving.animate(wordsFrom(stage, title, name), { duration: ms, easing: curve(NAME), fill: "forwards" }));
    name.animate({ color: ["transparent", "transparent"] }, ms);
    title.style.visibility = "hidden";
    card.style.background = "none";
    const others = [...row.parentElement!.children].filter((other) => other !== row);
    const parts = [...row.children].filter((part) => !part.matches(".words, .press, .actions, .whole"));
    come([next.querySelector(":scope > header")!, ...others, ...parts, ...row.querySelectorAll(".words > span, .tag")], backMs);
    return;
  }

  const isBack = way.is === "freed";
  const [wide, half] = isBack ? [old, next] : [next, old];
  const [screen, card] = [wide.querySelector<HTMLElement>(".choices"), half.querySelector<HTMLElement>(".halves > :last-child")];
  const [there, here] = [wide.querySelector<HTMLElement>(".counted"), card?.querySelector<HTMLElement>(".button")];
  if (!screen || !card || !there || !here) return;
  const [from, to] = isBack ? [screen, card] : [card, screen];
  glideGround(stage, to, seenIn(stage, from), ground);
  from.style.background = "none";
  if (isBack) {
    glideButton(stage, here, there);
    come([next.querySelector(":scope > header")!, card.previousElementSibling!, ...[...card.children].filter((part) => part !== here)], backMs);
    return;
  }
  glideButton(stage, there, here);
  come([next.querySelector("h2")!, ...headOf(next)], waitMs);
  comeInRows(pairsOf(screen), waitMs, nextMs, step);
}

/** A copy of what said that something is on its way fades where it was: its words, and then its ground, unless others take that over. */
function leave(stage: HTMLElement, old: HTMLElement, spot: Spot, isGroundTaken: boolean) {
  const layer = document.createElement("div");
  layer.className = "system leaving";
  const copy = old.cloneNode(true) as HTMLElement;
  Object.assign(copy.style, { position: "absolute", ...box(spot) });
  layer.append(copy);
  const way = { duration: SYSTEM.outMs, easing: EASE, fill: "forwards" } as const;
  lay(stage, layer)(layer.animate({ opacity: [1, 0] }, isGroundTaken ? way : { ...way, duration: SYSTEM.list.cardMs }));
  if (isGroundTaken) copy.style.background = "none";
  else copy.animate([{ color: "transparent", offset: 1 }], way);
}

/** The card that waited splits into the two of the disk, and what they hold comes part by part. */
function split(stage: HTMLElement, whole: Spot, halves: HTMLElement) {
  const { ms, cornerMs, waitMs, nextMs, fillWaitMs, fillMs } = SYSTEM.split;
  const [first, second] = [...halves.children] as HTMLElement[];
  const middle = whole.width / 2;
  const way = { ms, curve: NAME, cornerMs };
  glideGround(stage, first, { ...whole, width: middle }, { ...way, cut: "right" });
  glideGround(stage, second, { ...whole, left: whole.left + middle, width: middle }, { ...way, cut: "left" });
  for (const card of [first, second]) comeInRows([...card.children].flatMap((part) => (part.matches("dl") ? pairsOf(part) : [[part]])), waitMs, nextMs);
  fill(first.querySelector(".bar i"), fillWaitMs, fillMs);
}

/** The card that waited splits into the rows, which have no ground of their own: each part fades once its row has come. */
function splitIntoRows(stage: HTMLElement, whole: Spot, list: HTMLElement) {
  const { ms, cornerMs, goneWaitMs, goneMs } = SYSTEM.split;
  const rows = ([...list.children] as HTMLElement[]).filter(isShown(list));
  const height = whole.height / rows.length;
  const [large, small] = ["var(--size-radius-lg)", "var(--size-radius-md)"];
  for (const [i, row] of rows.entries()) {
    const ground = document.createElement("span");
    ground.className = "moving-ground";
    const [top, bottom] = [i ? "0" : large, i < rows.length - 1 ? "0" : large];
    const from = { ...whole, top: whole.top + i * height, height };
    ground.animate([box(from), box(seenIn(stage, row))], { duration: ms, easing: curve(NAME), fill: "forwards" });
    ground.animate({ borderRadius: [`${top} ${top} ${bottom} ${bottom}`, small] }, { duration: cornerMs, easing: EASE, fill: "forwards" });
    lay(stage, ground)(ground.animate({ opacity: [1, 0] }, { duration: goneMs, delay: goneWaitMs + i * SYSTEM.list.nextMs, easing: EASE, fill: "forwards" }));
  }
}

interface Seen {
  look: Look;
  /** What the view says while there is nothing to show yet. */
  waits: HTMLElement | null;
  spot: Spot | null;
}

/** Moves the tab from one look to the next where they do not only slide: `way` says how. `stage` holds its screens. */
export function useSystemMoves(stage: RefObject<HTMLElement | null>, look: Look, way: Way | null, isQuiet: () => boolean) {
  const last = useRef<Seen | null>(null);

  useLayoutEffect(() => {
    const host = stage.current;
    const screen = host?.querySelector<HTMLElement>(":scope > .swap > :not([inert])");
    if (!host || !screen) return;
    const view = screen.querySelector<HTMLElement>(":scope > .views > :not([inert])");
    const before = last.current;
    const waits = view?.matches(".nothing, .waiting") ? view : null;
    last.current = { look, waits, spot: waits && spotIn(host, waits) };
    if (!before || isStill() || isQuiet()) return;

    if (before.look !== look) {
      if (!way) return;
      const isInside = way.is === "card";
      const old = host.querySelector<HTMLElement>(isInside ? ":scope > .swap > :not([inert]) > .views > [inert]" : ":scope > .swap > [inert]");
      const next = isInside ? view : screen;
      if (old && next) move(host, way, old, next);
      return;
    }
    if (!before.waits || !before.spot || !view || waits) return;
    const isSplit = before.waits.matches(".waiting");
    leave(host, before.waits, before.spot, isSplit);
    if (view.matches(".halves")) split(host, before.spot, view);
    else {
      const list = view.querySelector<HTMLElement>(".apps")!;
      if (isSplit) splitIntoRows(host, before.spot, list);
      fillList(list);
    }
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
}

/** Glides to its new width whenever it has become another one. Held at its right end, it grows to the left. */
export function useWidth<Element extends HTMLElement>(isQuiet: () => boolean) {
  const ref = useRef<Element>(null);
  const last = useRef<{ width: number; gliding: Animation | null } | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    const before = last.current;
    if (!element) return void (last.current = null);
    const gliding = before?.gliding?.playState === "running" ? before.gliding : null;
    // It comes from the button before it (`glideButton`), and is not yet as wide as it will be.
    const coming = element.getAnimations().find((animation) => animation !== gliding && !(animation instanceof CSSTransition));
    if (coming) {
      const settle = () => void (last.current = { width: element.offsetWidth, gliding: null });
      return void coming.finished.then(settle, () => {});
    }
    const { ms, curve: name } = SYSTEM.width;
    const from = gliding ? element.offsetWidth : before?.width;
    const rest = ms - Number(gliding?.currentTime ?? 0);
    gliding?.cancel();
    const width = element.offsetWidth;
    last.current = { width, gliding: null };
    if (from === undefined || from === width || isStill() || isQuiet()) return;
    last.current.gliding = element.animate({ width: [`${from}px`, `${width}px`] }, { duration: before?.width === width ? rest : ms, easing: curve(name) });
  });
  useLayoutEffect(() => () => void (last.current = null), []);
  return ref;
}
