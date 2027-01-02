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
export function seenIn(stage: HTMLElement, element: Pick<Element, "getBoundingClientRect">): Spot {
  const [around, { left, top, width, height }] = [stage.getBoundingClientRect(), element.getBoundingClientRect()];
  return { left: left - around.left, top: top - around.top, width, height };
}

export const box = ({ left, top, width, height }: Spot) => ({ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });

/** Words as they are seen, and how large. */
export interface Said extends Spot {
  size: number;
}

export const wordsAt = (stage: HTMLElement, words: Element): Said => ({ ...seenIn(stage, words), size: Number.parseFloat(getComputedStyle(words).fontSize) });

/** How words at `to` start out to look like those at `from`: in their place, and as large. They grow from the middle of their left side. */
export const wordsFrom = (from: Said, to: Said): PropertyIndexedKeyframes => ({
  translate: [`${from.left - to.left}px ${from.top + from.height / 2 - to.top - to.height / 2}px`, "0px 0px"],
  scale: [String(from.size / to.size), "1"],
  transformOrigin: ["0 50%", "0 50%"],
});

/** The rows of a list that can be seen. */
export const shownIn = (list: HTMLElement) =>
  ([...list.children] as HTMLElement[]).filter((row) => row.offsetTop < list.scrollTop + list.clientHeight && row.offsetTop + row.offsetHeight > list.scrollTop);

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
    ground.animate({ borderRadius: [cut === "right" ? `${round} 0 0 ${round}` : `0 ${round} ${round} 0`, round] }, { duration: cornerMs, delay: waitMs, easing: EASE, fill: "backwards" });
  }
}

interface Way {
  ms: number;
  /** Of motion.css. */
  curve: string;
}

/** A name goes from `from` to where it stands in a list, which would cut it off on the way: a copy makes the way, and is as large as the one there. `text`: when more than the name stands there. */
export function flyName(stage: HTMLElement, name: HTMLElement, from: Said, { ms, curve: easing }: Way, text = name.textContent) {
  const to = wordsAt(stage, name);
  const copy = document.createElement("span");
  copy.className = "moving-name";
  copy.textContent = text;
  Object.assign(copy.style, { left: `${to.left}px`, top: `${to.top}px` });
  lay(stage, copy)(copy.animate(wordsFrom(from, to), { duration: ms, easing: curve(easing), fill: "forwards" }));
  name.animate({ color: ["transparent", "transparent"] }, ms);
}

/** A copy of something that is no longer there fades where it was: its words in `outMs` and its ground in `groundMs`, unless others take that over. `className`: what its styles need around it. */
export function leave(stage: HTMLElement, old: HTMLElement, spot: Spot, { className, outMs, groundMs }: { className: string; outMs: number; groundMs: number }, isGroundTaken: boolean) {
  const layer = document.createElement("div");
  layer.className = `${className} leaving`;
  const copy = old.cloneNode(true) as HTMLElement;
  Object.assign(copy.style, { position: "absolute", ...box(spot) });
  layer.append(copy);
  const way = { duration: outMs, easing: EASE, fill: "forwards" } as const;
  lay(stage, layer)(layer.animate({ opacity: [1, 0] }, isGroundTaken ? way : { ...way, duration: groundMs }));
  if (isGroundTaken) copy.style.background = "none";
  else copy.animate([{ color: "transparent", offset: 1 }], way);
}

interface ScreenWay extends Way {
  /** How long the corners in the middle take to become round. */
  cornerMs: number;
  /** Where it is cut when its screen has two cards, as a part of its width. */
  left: number;
}

/** The parts of a row or a card that become the cards of its screen, side by side. */
function partsOf(whole: Spot, count: number, left: number): Spot[] {
  if (count < 2) return [whole];
  const width = whole.width * left;
  return [
    { ...whole, width },
    { ...whole, left: whole.left + width, width: whole.width - width },
  ];
}

/** A row or a card of the list that leaves becomes the cards of its own screen, and its name the title there. */
export function openScreen(stage: HTMLElement, from: HTMLElement, cards: ArrayLike<HTMLElement>, title: HTMLElement, { ms, curve: name, cornerMs, left }: ScreenWay) {
  const parts = partsOf(seenIn(stage, from), cards.length, left);
  // The copy knows nothing of the pointer that was on it.
  from.dataset.over = "";
  const look = { backgroundColor: ["var(--color-fill-hover)", "var(--color-background-card)"] };
  for (const [i, part] of parts.entries()) glideGround(stage, cards[i], part, { ms, curve: name, cornerMs, look, cut: parts.length < 2 ? undefined : i ? "left" : "right" });
  const words = from.querySelector<HTMLElement>("strong")!;
  title.animate(wordsFrom(wordsAt(stage, words), wordsAt(stage, title)), { duration: ms, easing: curve(name) });
  words.style.color = "transparent";
  from.style.background = "none";
}

/** The cards of a screen that leaves become the row or the card of the list again. `gone`: a row has no ground of its own, so it goes then. */
export function closeScreen(stage: HTMLElement, to: HTMLElement, cards: ArrayLike<HTMLElement>, { ms, curve: name, left }: ScreenWay, gone?: { waitMs: number; ms: number }) {
  const round = "var(--size-radius-lg)";
  const parts = partsOf(seenIn(stage, to), cards.length, left);
  for (const [i, part] of parts.entries()) {
    const ground = document.createElement("span");
    ground.className = "moving-ground";
    const way = { duration: ms, easing: curve(name), fill: "forwards" } as const;
    const gliding = ground.animate([box(seenIn(stage, cards[i])), box(part)], way);
    if (parts.length > 1) ground.animate({ borderRadius: [round, i ? `0 ${round} ${round} 0` : `${round} 0 0 ${round}`] }, way);
    lay(stage, ground)(gone ? ground.animate({ opacity: [1, 0] }, { duration: gone.ms, delay: gone.waitMs, easing: EASE, fill: "forwards" }) : gliding);
    cards[i].style.background = "none";
  }
  if (!gone) to.animate({ backgroundColor: ["transparent", "transparent"] }, ms);
}

interface CutWay extends Way {
  /** How long the corners take to become round. */
  cornerMs: number;
  /** When the part of the first row goes, how long that takes, and how much later the next one does. */
  goneWaitMs: number;
  goneMs: number;
  nextMs: number;
}

/** A card splits into rows, which have no ground of their own: each part goes once its row has come. `cut`: something has just been cut off its left side. */
export function cutIntoRows(stage: HTMLElement, whole: Spot, rows: readonly HTMLElement[], { ms, curve: name, cornerMs, goneWaitMs, goneMs, nextMs }: CutWay, cut = false) {
  const height = whole.height / rows.length;
  const [large, small] = ["var(--size-radius-lg)", "var(--size-radius-md)"];
  for (const [i, row] of rows.entries()) {
    const ground = document.createElement("span");
    ground.className = "moving-ground";
    const [top, bottom] = [i ? "0" : large, i < rows.length - 1 ? "0" : large];
    const from = { ...whole, top: whole.top + i * height, height };
    ground.animate([box(from), box(seenIn(stage, row))], { duration: ms, easing: curve(name), fill: "forwards" });
    ground.animate({ borderRadius: [`${cut ? "0" : top} ${top} ${bottom} ${cut ? "0" : bottom}`, small] }, { duration: cornerMs, easing: EASE, fill: "forwards" });
    lay(stage, ground)(ground.animate({ opacity: [1, 0] }, { duration: goneMs, delay: goneWaitMs + i * nextMs, easing: EASE, fill: "forwards" }));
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
