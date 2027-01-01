import { useLayoutEffect, useRef } from "react";
import { CARDS, NOTES, SWAP } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

export interface Scene {
  /** Another one makes it move. */
  id: string;
  is: "cards" | "folders" | "folder" | "note" | "form" | "other";
  /** How many steps in from the notes it is: a deeper one comes from the right. */
  place: number;
  /** The card a note or a form grows out of, and goes back into. */
  card?: string;
}

interface Spot {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** What comes one after the other in a note and in a form, from the top. */
const PARTS = ".words > textarea, .attached > *, .writing, .repeat, .field .chips > *";
/** What a note or a form covers of its screen. */
const BODY = ".whole, .field";
const hasNotes = ({ is }: Scene) => is === "cards" || is === "folder";
const isOpened = ({ is }: Scene) => is === "note" || is === "form";

/** Where it stands in the stage, without what moves it now. */
function spotIn(stage: HTMLElement, element: HTMLElement): Spot {
  const spot = { left: 0, top: 0, width: element.offsetWidth, height: element.offsetHeight };
  for (let at: HTMLElement | null = element; at && at !== stage; at = at.offsetParent as HTMLElement | null) {
    spot.left += at.offsetLeft;
    spot.top += at.offsetTop;
  }
  for (let at = element.parentElement; at && at !== stage; at = at.parentElement) spot.top -= at.scrollTop;
  return spot;
}

/** From the middle of one to the middle of the other. */
const between = (from: Spot, to: Spot) => `${to.left + to.width / 2 - from.left - from.width / 2}px ${to.top + to.height / 2 - from.top - from.height / 2}px`;

/** Of a large one, only the part where a small one is. */
function clipTo(small: Spot, large: Spot): string {
  const [top, left] = [small.top - large.top, small.left - large.left];
  return `inset(${top}px ${large.width - left - small.width}px ${large.height - top - small.height}px ${left}px round var(--size-radius-lg))`;
}
const WHOLE = "inset(0px 0px 0px 0px round var(--size-radius-lg))";

const all = (element: Element, what: string) => [...element.querySelectorAll<HTMLElement>(what)];
const sizeOf = (element: Element) => parseFloat(getComputedStyle(element).fontSize);

const fadeIn = (element: Element, duration: number, delay = 0) => element.animate([{ opacity: 0, offset: 0 }], { duration, delay, easing: "ease-out", fill: "backwards" });
const fadeOut = (element: Element, duration: number, delay = 0) => element.animate([{ opacity: 0, offset: 1 }], { duration, delay, easing: "ease-out", fill: "forwards" });
const slideIn = (element: Element, from: number) => element.animate({ opacity: [0, 1], translate: [`${from}px`, "0px"] }, { duration: SWAP.ms, easing: "ease-out" });
const slideOut = (element: Element, to: number) => element.animate({ opacity: [1, 0], translate: ["0px", `${to}px`] }, { duration: SWAP.outMs, easing: "ease-out", fill: "forwards" });

/**
 * Moves the tab from one screen to the next. A pressed card grows into what it opens, its title flying along, and that shrinks back into
 * its card; the notes of a folder come out of it and go back in; the other screens slide. The element it is given holds one screen.
 */
export function useStage(scene: Scene) {
  const stage = useRef<HTMLDivElement>(null);
  const last = useRef<(Scene & { element: HTMLElement }) | null>(null);
  /** How far the cards of each screen were scrolled. */
  const scrolls = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const root = stage.current;
    const element = root?.querySelector<HTMLElement>(":scope > :not([inert])");
    if (!root || !element) return;
    const before = last.current;
    last.current = { ...scene, element };
    if (!before || before.id === scene.id) return;

    const list = element.querySelector<HTMLElement>(".cards, .folders");
    if (list) {
      list.scrollTop = scene.place < before.place ? (scrolls.current.get(scene.id) ?? 0) : 0;
      // The card it goes back into can be seen.
      const card = isOpened(before) && before.card ? cardIn(element, scene.card ?? before.card) : null;
      if (card) list.scrollTop = Math.max(Math.min(list.scrollTop, card.offsetTop), card.offsetTop + card.offsetHeight - list.clientHeight);
      scrolls.current.set(scene.id, list.scrollTop);
    }
    if (isStill()) return;
    // One is on its way out at a time.
    for (const old of root.querySelectorAll(":scope > [inert]")) old.remove();

    const copy = before.element.cloneNode(true) as HTMLElement;
    copy.inert = true;
    copy.ariaHidden = "true";
    const leave = (ms: number) => {
      const end = copy.animate([], { duration: ms });
      end.onfinish = end.oncancel = () => copy.remove();
    };
    const scrollCopy = () => {
      const old = copy.querySelector(".cards, .folders");
      if (old) old.scrollTop = scrolls.current.get(before.id) ?? 0;
    };
    const side = Math.sign(scene.place - before.place) * SWAP.step;
    const [header, oldHeader] = [element.querySelector("header"), copy.querySelector("header")];
    const turnHeader = () => {
      if (header) slideIn(header, side);
      if (oldHeader) slideOut(oldHeader, -side);
    };

    if ((hasNotes(before) || before.is === "folders") && isOpened(scene) && scene.card) {
      root.prepend(copy);
      scrollCopy();
      const [card, body] = [cardIn(copy, scene.card), element.querySelector<HTMLElement>(BODY)];
      if (card && body) {
        turnHeader();
        growOut(root, copy, card, element, body, scene.is === "note");
        return leave(SWAP.outMs);
      }
    } else if (isOpened(before) && before.card && list) {
      const card = cardIn(element, scene.card ?? before.card);
      root.append(copy);
      const body = copy.querySelector<HTMLElement>(BODY);
      if (card && body) {
        turnHeader();
        shrinkInto(root, copy, body, card, before.is === "note");
        if (scene.card) makeRoom(root, card);
        return leave(NOTES.shrink.ms);
      }
    } else if (hasNotes(before) && scene.is === "folders") {
      root.append(copy);
      scrollCopy();
      turnHeader();
      goIn(root, copy, element);
      return leave(NOTES.folder.inMs + CARDS_SEEN * NOTES.folder.nextMs);
    } else if (before.is === "folders" && hasNotes(scene)) {
      root.prepend(copy);
      scrollCopy();
      turnHeader();
      comeOut(root, copy, element, scene.is === "folder");
      return leave(NOTES.folder.swellMs);
    }

    copy.remove();
    root.append(copy);
    scrollCopy();
    slideOut(copy, -side);
    slideIn(element, side);
    leave(SWAP.outMs);
  });

  useLayoutEffect(() => {
    const root = stage.current;
    const scroll = ({ target }: Event) => {
      const list = target as HTMLElement;
      if (last.current?.element.contains(list) && list.matches(".cards, .folders")) scrolls.current.set(last.current.id, list.scrollTop);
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

/** No more than these are seen at once. */
const CARDS_SEEN = 8;

const cardIn = (screen: HTMLElement, key: string) => screen.querySelector<HTMLElement>(`.cards > [data-key="${key}"], .first > [data-key="${key}"]`);

/** Those cards of a list that can be seen. */
function seen(screen: HTMLElement, what: string): HTMLElement[] {
  const list = screen.querySelector<HTMLElement>(".cards, .folders");
  if (!list) return [];
  return all(list, what).filter((card) => card.offsetTop + card.offsetHeight > list.scrollTop && card.offsetTop < list.scrollTop + list.clientHeight);
}

/** The ground between a card and what it opens. */
function groundAt({ left, top, width, height }: Spot): HTMLElement {
  const ground = document.createElement("div");
  ground.className = "grown";
  ground.inert = true;
  Object.assign(ground.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  return ground;
}

function growOut(root: HTMLElement, copy: HTMLElement, card: HTMLElement, element: HTMLElement, body: HTMLElement, isNote: boolean) {
  const { ms, waitMs, partMs, nextMs, most, step } = NOTES.grow;
  const way = { duration: ms, easing: curve("--motion-spring") };
  const [small, large] = [spotIn(root, card), spotIn(root, body)];
  const [name, title] = [card.querySelector<HTMLElement>("strong"), element.querySelector<HTMLElement>(".title")];
  const from = name && spotIn(root, name);
  card.style.visibility = "hidden";
  for (const other of all(copy, ".cards, .folders, .first")) fadeOut(other, SWAP.outMs);
  const ground = groundAt(large);
  copy.after(ground);
  const growing = ground.animate({ clipPath: [clipTo(small, large), WHOLE] }, way);
  growing.onfinish = growing.oncancel = () => ground.remove();
  if (isNote) ground.animate({ opacity: [1, 1, 0], offset: [0, 0.38, 1] }, { duration: ms, easing: "ease-out" });
  else body.animate({ backgroundColor: ["transparent", "transparent"], backgroundImage: ["none", "none"] }, { duration: ms });
  if (isNote && from && title) {
    const to = spotIn(root, title);
    title.animate({ transformOrigin: ["0 0", "0 0"], translate: [`${from.left - to.left}px ${from.top - to.top}px`, "0px 0px"], scale: [`${sizeOf(name) / sizeOf(title)}`, "1"] }, way);
  }
  all(element, PARTS)
    .slice(0, most)
    .forEach((part, i) =>
      part.animate({ opacity: [0, 1], translate: [`0px ${step}px`, "0px 0px"] }, { duration: partMs, delay: waitMs + i * nextMs, easing: "ease-out", fill: "backwards" }),
    );
}

function shrinkInto(root: HTMLElement, copy: HTMLElement, body: HTMLElement, card: HTMLElement, isNote: boolean) {
  const { ms, partMs, waitMs, fadeMs } = NOTES.shrink;
  const way = { duration: ms, easing: curve("--motion-notes-curve"), fill: "forwards" } as const;
  const [small, large] = [spotIn(root, card), spotIn(root, body)];
  const ground = groundAt(large);
  copy.before(ground);
  const shrinking = ground.animate({ clipPath: [WHOLE, clipTo(small, large)] }, way);
  shrinking.onfinish = shrinking.oncancel = () => ground.remove();
  if (isNote) fadeIn(ground, partMs);
  body.style.background = "none";
  const [name, title] = [card.querySelector<HTMLElement>("strong"), copy.querySelector<HTMLElement>(".title")];
  for (const part of all(copy, ".words > textarea, .attached-stage, .field > *, .whole > :is(.menu, .editor)")) fadeOut(part, partMs);
  if (isNote && name && title) {
    const [from, to] = [spotIn(root, title), spotIn(root, name)];
    title.animate({ transformOrigin: ["0 0", "0 0"], translate: ["0px 0px", `${to.left - from.left}px ${to.top - from.top}px`], scale: ["1", `${sizeOf(name) / sizeOf(title)}`] }, way);
  }
  // Those that can no longer be seen too: they may still be on their way out of sight.
  for (const other of all(card.parentElement!, ":scope > *")) if (other !== card) fadeIn(other, fadeMs, waitMs);
  // It is there once the ground has become as large as it is; its title has come along.
  card.animate({ opacity: [0, 0] }, { duration: ms });
  for (const part of card.children) if (!isNote || part !== name) fadeIn(part, fadeMs, ms);
}

/** The cards after a new one come from where they were without it. */
function makeRoom(root: HTMLElement, card: HTMLElement) {
  const cards = all(card.parentElement!, ":scope > *");
  const spots = cards.map((one) => spotIn(root, one));
  for (let i = cards.indexOf(card) + 1; i < cards.length; i++) {
    // The note that was made first took the place of the next one.
    const [from, to] = [spots[i - 1], spots[i]];
    cards[i].animate({ translate: [`${from.left - to.left}px ${from.top - to.top}px`, "0px 0px"] }, { duration: CARDS.ms, delay: NOTES.shrink.roomMs, easing: curve("--motion-spring"), fill: "backwards" });
  }
}

const folderOf = (folders: HTMLElement[], note: HTMLElement) => folders.find(({ dataset }) => dataset.key === note.dataset.tag);

/** Each note goes into the folder of its tag. */
function goIn(root: HTMLElement, copy: HTMLElement, element: HTMLElement) {
  const { inMs, fadeMs, small, nextMs, waitMs } = NOTES.folder;
  const folders = seen(element, ".folder");
  seen(copy, ":scope > *").forEach((card, i) => {
    const folder = folderOf(folders, card);
    if (!folder) return void fadeOut(card, SWAP.outMs);
    const delay = Math.min(i - 1, CARDS_SEEN) * nextMs;
    card.animate({ translate: ["0px 0px", between(spotIn(root, card), spotIn(root, folder))], scale: ["1", small] }, { duration: inMs, delay, easing: curve("--motion-notes-curve"), fill: "forwards" });
    fadeOut(card, fadeMs, delay + inMs - fadeMs);
  });
  for (const folder of seen(element, ":scope > *")) {
    folder.animate({ scale: [CARDS.small, "1"] }, { duration: CARDS.ms, delay: waitMs, easing: curve("--motion-spring"), fill: "backwards" });
    fadeIn(folder, SWAP.ms, waitMs);
  }
}

/** The notes come out of their folders; `one`: of the one that was opened. */
function comeOut(root: HTMLElement, copy: HTMLElement, element: HTMLElement, one: boolean) {
  const { small, nextMs, oneMs, swell, swellMs } = NOTES.folder;
  const folders = seen(copy, ".folder");
  const cards = seen(element, ":scope > *");
  const opened = one ? folderOf(folders, cards.find(({ dataset }) => dataset.tag) ?? copy) : undefined;
  for (const folder of seen(copy, ":scope > *")) {
    const last = folder === opened;
    folder.animate({ scale: ["1", last ? swell : CARDS.small] }, { duration: last ? swellMs : CARDS.outMs, easing: "ease-out", fill: "forwards" });
    fadeOut(folder, last ? swellMs : CARDS.outMs);
  }
  cards.forEach((card, i) => {
    const folder = folderOf(folders, card);
    if (!folder) return void fadeIn(card, SWAP.ms, NOTES.grow.waitMs);
    const way = { delay: (i - 1) * (one ? oneMs : nextMs), fill: "backwards" } as const;
    card.animate({ translate: [between(spotIn(root, card), spotIn(root, folder)), "0px 0px"], scale: [small, "1"] }, { ...way, duration: CARDS.ms, easing: curve("--motion-spring") });
    card.animate([{ opacity: 0, offset: 0 }], { ...way, duration: NOTES.tick.ms / 2, easing: "ease-out" });
  });
}
