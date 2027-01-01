import { useLayoutEffect, useRef, type RefObject } from "react";
import { CLAUDE } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";
import { box, closeScreen, comeIn, cutIntoRows, EASE, flyName, glideGround, lay, leave, openScreen, seenIn, shownIn, spotIn, wordsAt, wordsFrom, type Said, type Spot } from "../../ui/moves.ts";

const NAME = "--motion-claude-curve";
const SPRING = "--motion-spring";

/** How the tab goes from one look to the next where it does not only slide. */
export type Way =
  /** The row with this key and its own screen. */
  | { is: "open" | "close"; key: string }
  /** The card of a request and the same in large. */
  | { is: "ask" | "asked"; key: string }
  /** The plus becomes the card of a new session, which goes back into it, or into the list once the session starts. */
  | { is: "new" | "cancel" | "start" }
  /** What was added to the settings becomes the sessions. */
  | { is: "added" };

/** One comes at once and brings its parts itself, and the other fades. */
export const AT_ONCE = { ms: 0, outMs: CLAUDE.outMs } as const;

const LEAVING = { className: "claude", outMs: CLAUDE.outMs, groundMs: CLAUDE.outMs };
const GROW = { ...CLAUDE.grow, curve: NAME };

/** Parts of a screen come one after the other. */
export const come = (parts: Iterable<Element>, waitMs: number, nextMs = 0, from?: string) => comeIn(parts, { ...CLAUDE.part, curve: NAME, waitMs, nextMs, from });

const listIn = (screen: Element) => screen.querySelector<HTMLElement>(".rows:not(.gone)");
const rowOf = (screen: Element, key: string) => ([...(listIn(screen)?.children ?? [])] as HTMLElement[]).find((row) => row.dataset.key === key);
/** Not those on their way out (`useJoins`). */
const cardsOf = (screen: Element) => screen.querySelectorAll<HTMLElement>(".card:not(.leaving .card)");

/** It starts out at `from`, and glides to where it stands. */
function slide(stage: HTMLElement, element: HTMLElement, from: Spot, ms: number) {
  const to = spotIn(stage, element);
  element.animate({ translate: [`${from.left - to.left}px ${from.top - to.top}px`, "0px 0px"] }, { duration: ms, easing: curve(NAME) });
}

/** Everything in a row but its name, which comes another way. */
const restOf = (row: Element) => row.querySelectorAll(":scope > .tile, :scope > .words > span, strong > *, :scope > .meta");

/** Names on the left and what they are beside them come line by line. */
function comeFacts(screen: Element) {
  const { waitMs, nextMs, step } = CLAUDE.grow;
  for (const lines of [".facts > dt", ".facts > dd"]) for (const [i, one] of screen.querySelectorAll(lines).entries()) if (!one.matches(".asked")) come([one], waitMs + i * nextMs, 0, step);
}

function open(stage: HTMLElement, key: string, old: HTMLElement, next: HTMLElement) {
  const row = rowOf(old, key);
  const title = next.querySelector<HTMLElement>("h2");
  const cards = cardsOf(next);
  if (!row || !title || !cards.length) return come([next], 0);
  const { waitMs, nextMs, step } = CLAUDE.grow;
  openScreen(stage, row, cards, title, GROW);
  come(next.querySelectorAll(":scope > header > :not(h2)"), waitMs);
  comeFacts(next);
  for (const lines of [".halves h3, .tools:not(.gone) > div", ".said > *"]) come(next.querySelectorAll(lines), waitMs, nextMs, step);
}

function close(stage: HTMLElement, key: string, old: HTMLElement, next: HTMLElement) {
  const row = rowOf(next, key);
  const title = old.querySelector<HTMLElement>("h2");
  const cards = cardsOf(old);
  const { ms, backMs, gone } = CLAUDE.grow;
  if (!row || !title || !cards.length) return come([next], backMs);
  row.scrollIntoView({ block: "nearest" });
  closeScreen(stage, row, cards, GROW, gone);
  const others = [...next.querySelectorAll(":scope > header, :scope > .note-place"), ...[...row.parentElement!.children].filter((other) => other !== row)];
  // The session may have asked for something meanwhile, and has a card then.
  if (!row.matches(".row")) return come([...others, row], backMs);
  flyName(stage, row.querySelector<HTMLElement>("strong")!, wordsAt(stage, title), { ms, curve: NAME }, title.textContent);
  title.style.visibility = "hidden";
  come([...others, ...restOf(row)], backMs);
}

function openNew(stage: HTMLElement, old: HTMLElement, next: HTMLElement) {
  const plus = old.querySelector<HTMLElement>("[data-new]");
  const card = next.querySelector<HTMLElement>(".new-session");
  if (!plus || !card) return come([next], 0);
  const { waitMs, nextMs, step } = CLAUDE.grow;
  glideGround(stage, card, seenIn(stage, plus), { ms: CLAUDE.grow.ms, curve: NAME });
  plus.style.visibility = "hidden";
  come(next.querySelectorAll(":scope > header > *"), waitMs);
  for (const side of ["odd", "even"]) come(card.querySelectorAll(`:scope > :nth-child(${side})`), waitMs, nextMs, step);
}

function closeNew(stage: HTMLElement, old: HTMLElement, next: HTMLElement) {
  const plus = next.querySelector<HTMLElement>("[data-new]");
  const card = old.querySelector<HTMLElement>(".new-session");
  if (plus && card) closeScreen(stage, plus, [card], GROW, CLAUDE.grow.gone);
  come(next.children, CLAUDE.grow.backMs);
}

/** A card that leaves becomes the rows of the list, as many as there are, or the first of them. */
function intoRows(stage: HTMLElement, old: HTMLElement, next: HTMLElement, only?: 1) {
  const card = cardsOf(old)[0];
  const list = listIn(next);
  const way = only ? CLAUDE.first : CLAUDE.split;
  const header = next.querySelectorAll(":scope > header");
  const rows = list ? shownIn(list) : [];
  const content = next.querySelectorAll(".view > *");
  if (!card) return come([next], 0);
  const whole = seenIn(stage, card);
  if (rows.length) cutIntoRows(stage, whole, only ? rows.slice(0, 1) : rows, { ...way, curve: NAME });
  else for (const empty of next.querySelectorAll<HTMLElement>(".view > .empty")) glideGround(stage, empty, whole, { ms: way.ms, curve: NAME });
  card.style.background = "none";
  come(header, CLAUDE.grow.backMs);
  come(rows.length ? rows : content, way.waitMs, way.nextMs);
}

/** The card of a request becomes the large one, and its name, its command and its buttons go to their places there. */
function ask(stage: HTMLElement, key: string, old: HTMLElement, next: HTMLElement) {
  const card = rowOf(old, key);
  const large = next.querySelector<HTMLElement>(".request-detail");
  if (!card || !large) return come([next], 0);
  const { ms, waitMs, nextMs } = CLAUDE.grow;
  const line = (colour: string) => `inset 0 0 0 var(--size-claude-line) ${colour}`;
  glideGround(stage, large, seenIn(stage, card), { ms, curve: NAME, look: { boxShadow: [line("var(--color-status-warning-soft)"), line("transparent")] } });
  card.dataset.gone = "";
  const asked = large.querySelector(".asked")!;
  // It scrolls, and shows other lines than the card did.
  const isLong = asked.scrollHeight > asked.clientHeight;
  for (const part of [".tile", ".asked", "pre", ".button[data-primary]", ".button:not([data-primary])"]) {
    const [from, to] = [card.querySelector<HTMLElement>(part), large.querySelector<HTMLElement>(part)];
    if (!from || !to) continue;
    if (part === ".asked") {
      const look = { backgroundColor: Array(2).fill("var(--color-background-surface)"), borderRadius: Array(2).fill("var(--size-radius-sm)") };
      glideGround(stage, to, seenIn(stage, from), { ms, curve: NAME, look });
      from.style.background = "none";
      // It would cut off the command on its way.
      if (!isLong) to.animate({ overflow: ["visible", "visible"] }, ms);
    } else if (part === "pre" && isLong) {
      come([to], waitMs);
    } else {
      slide(stage, to, seenIn(stage, from), ms);
      from.style.visibility = "hidden";
    }
  }
  const [words, name] = [card.querySelector<HTMLElement>("strong")!, large.querySelector<HTMLElement>(".name")!];
  name.animate(wordsFrom(wordsAt(stage, words), wordsAt(stage, name)), { duration: ms, easing: curve(NAME) });
  words.style.color = "transparent";
  come(large.querySelectorAll("header strong > :not(.name), header > small"), waitMs, nextMs);
  comeFacts(large);
  come(large.querySelectorAll("footer > small"), waitMs + 3 * nextMs);
}

/** The large card becomes the row of its session again, or its card when it was not answered. */
function asked(stage: HTMLElement, key: string, old: HTMLElement, next: HTMLElement) {
  const large = old.querySelector<HTMLElement>(".request-detail");
  const row = rowOf(next, key);
  const { ms, backMs, gone } = CLAUDE.grow;
  if (!large || !row) return come([next], backMs);
  row.scrollIntoView({ block: "nearest" });
  const isRow = row.matches(".row");
  closeScreen(stage, row, [large], GROW, isRow ? gone : undefined);
  if (!isRow) row.animate({ opacity: [0, 0] }, { duration: ms, pseudoElement: "::before" });
  const [tile, name] = [large.querySelector<HTMLElement>(".tile")!, large.querySelector<HTMLElement>(".name")!];
  const words = row.querySelector<HTMLElement>("strong")!;
  const place = row.querySelector<HTMLElement>(".tile")!;
  slide(stage, place, seenIn(stage, tile), ms);
  flyName(stage, words, wordsAt(stage, name), { ms, curve: NAME }, name.textContent);
  for (const part of [tile, name]) part.style.visibility = "hidden";
  const rest = row.querySelectorAll(".words > span, strong > *, :scope > .meta, .answers, .asked, :scope > small");
  come([...[...row.parentElement!.children].filter((other) => other !== row), ...rest], backMs);
}

function go(stage: HTMLElement, way: Way, old: HTMLElement, next: HTMLElement) {
  switch (way.is) {
    case "open":
      return open(stage, way.key, old, next);
    case "close":
      return close(stage, way.key, old, next);
    case "ask":
      return ask(stage, way.key, old, next);
    case "asked":
      return asked(stage, way.key, old, next);
    case "new":
      return openNew(stage, old, next);
    case "cancel":
      return closeNew(stage, old, next);
    case "start":
      return intoRows(stage, old, next, 1);
    case "added":
      return intoRows(stage, old, next);
  }
}

/** The card that said there is nothing becomes the first row, and its icon the one of the row. */
function becomeFirst(stage: HTMLElement, card: HTMLElement, spot: Spot, tile: Spot, row: HTMLElement) {
  const plain = card.cloneNode(true) as HTMLElement;
  plain.querySelector<HTMLElement>(".tile")!.style.visibility = "hidden";
  leave(stage, plain, spot, LEAVING, true);
  const { ms, waitMs, nextMs } = CLAUDE.first;
  cutIntoRows(stage, spot, [row], { ...CLAUDE.first, curve: NAME });
  const place = row.querySelector<HTMLElement>(".tile")!;
  const to = spotIn(stage, place);
  const by = [tile.left + tile.width / 2 - to.left - to.width / 2, tile.top + tile.height / 2 - to.top - to.height / 2];
  place.animate({ translate: [`${by[0]}px ${by[1]}px`, "0px 0px"], scale: [String(tile.width / to.width), "1"] }, { duration: ms, easing: curve(NAME) });
  come([row.querySelector("strong")!, ...row.querySelectorAll(":scope > .words > span, :scope > .meta")], waitMs, nextMs);
}

interface Seen {
  look: string;
  /** What stands under the top row; once another takes its place it is no longer on the page. */
  content: HTMLElement | null;
  spot: Spot | null;
  tile: Spot | null;
}

/** Moves the tab from one look to the next as `way` says, and a list in place of the card that said there is nothing. `look`: what is shown. `stage` holds it all. */
export function useClaudeMoves(stage: RefObject<HTMLElement | null>, look: string, way: Way | null, isQuiet: () => boolean) {
  const last = useRef<Seen | null>(null);

  useLayoutEffect(() => {
    const host = stage.current;
    const screen = host?.querySelector<HTMLElement>(":scope > .claude-tab > :not([inert])");
    if (!host || !screen) return;
    const view = screen.querySelector<HTMLElement>(":scope > .views > :not([inert])");
    const content = view?.querySelector<HTMLElement>(":scope > *") ?? null;
    const medallion = content?.querySelector<HTMLElement>(":scope > .tile");
    const before = last.current;
    last.current = { look, content, spot: content && spotIn(host, content), tile: medallion ? spotIn(host, medallion) : null };
    if (!before || isStill() || isQuiet()) return;

    if (before.look !== look) {
      if (!way) return;
      const inView = way.is === "ask" || way.is === "asked";
      const old = (inView ? screen.querySelector<HTMLElement>(":scope > .views > [inert]") : host.querySelector<HTMLElement>(":scope > .claude-tab > [inert]")) ?? null;
      const next = inView ? view : screen;
      if (!old || !next) return;
      for (const left of host.querySelectorAll(":scope > :is(.moving-ground, .moving-name)")) left.remove();
      go(host, way, old, next);
      return;
    }
    if (!content || before.content === content) return;
    const first = before.content?.matches(".empty") ? listIn(content)?.querySelector<HTMLElement>(":scope > :first-child") : null;
    if (before.content && before.spot && before.tile && first?.matches(".row")) return becomeFirst(host, before.content, before.spot, before.tile, first);
    if (before.content && before.spot) leave(host, before.content, before.spot, LEAVING, false);
    come([content], CLAUDE.grow.backMs);
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
}

/** A row of the sessions, or the card of a request, as it was drawn last. */
interface Kind {
  is: string;
  element: HTMLElement;
  size: Spot;
  tile: Spot;
  name: Said;
}

/** In the row itself, wherever that is on its way. */
function kindOf(row: HTMLElement): Kind {
  const inside = (part: string) => row.querySelector<HTMLElement>(part)!;
  return { is: row.dataset.request ?? "row", element: row, size: spotIn(row, row), tile: seenIn(row, inside(".tile")), name: wordsAt(row, inside("strong")) };
}

/** What a request shows comes one after the other, and its buttons grow. */
function comeRequest(card: HTMLElement) {
  const { wordsMs, waitMs, buttonsMs, buttonMs, buttonFadeMs, nextMs, small } = CLAUDE.ask;
  come(card.querySelectorAll(".words > span"), wordsMs);
  come(card.querySelectorAll(":scope > .asked, :scope > small"), waitMs, nextMs, CLAUDE.grow.step);
  for (const [i, button] of card.querySelectorAll(".answers > *").entries()) {
    const delay = buttonsMs + i * nextMs;
    button.animate([{ opacity: 0, offset: 0 }], { duration: buttonFadeMs, delay, easing: EASE, fill: "backwards" });
    button.animate([{ scale: small, offset: 0 }], { duration: buttonMs, delay, easing: curve(SPRING), fill: "backwards" });
  }
}

/** The row of a session that asks for something grows into the card of its request, and the card becomes the row again; `useCardMoves` takes it to its place meanwhile. `stage` holds the list. */
export function useRequestMoves(stage: RefObject<HTMLElement | null>, isQuiet: () => boolean) {
  const last = useRef<Map<string, Kind> | null>(null);

  useLayoutEffect(() => {
    const list = stage.current && listIn(stage.current);
    const before = last.current;
    last.current = list ? new Map(([...list.children] as HTMLElement[]).map((row) => [row.dataset.key ?? "", kindOf(row)])) : null;
    if (!before || !last.current || isStill() || isQuiet()) return;

    for (const [key, now] of last.current) {
      const was = before.get(key);
      const row = now.element;
      if (!was) {
        if (now.is !== "row") comeRequest(row);
        continue;
      }
      if (was.is === now.is) continue;
      const { ms, backMs, goneWaitMs, goneMs } = CLAUDE.ask;
      const way = { duration: ms, easing: curve(SPRING) };
      // It passes over the others, which could be read through it without this.
      row.animate({ zIndex: ["1", "1"], backgroundColor: Array(2).fill("var(--color-background-surface)") }, ms);

      // What the one before said fades where it was. Its icon and its name go on in the new one.
      const copy = was.element.cloneNode(true) as HTMLElement;
      copy.dataset.gone = "";
      Object.assign(copy.style, { position: "absolute", ...box({ ...was.size, left: 0, top: 0 }), margin: "0", background: "none" });
      for (const part of copy.querySelectorAll<HTMLElement>(".tile, strong")) part.style.visibility = "hidden";
      lay(row, copy)(copy.animate({ opacity: [1, 0] }, { duration: CLAUDE.outMs, easing: EASE, fill: "forwards" }));

      const [tile, name] = [row.querySelector<HTMLElement>(".tile")!, row.querySelector<HTMLElement>("strong")!];
      tile.animate({ translate: [`${was.tile.left - now.tile.left}px ${was.tile.top - now.tile.top}px`, "0px 0px"] }, way);
      name.animate(wordsFrom(was.name, now.name), way);
      const heights = [was, now].map(({ size }) => `${size.height}px`);
      if (now.is !== "row") {
        row.animate({ height: heights }, { ...way, pseudoElement: "::before" });
        comeRequest(row);
        continue;
      }
      const ground = document.createElement("span");
      ground.className = "request-ground";
      ground.animate({ height: heights }, { ...way, fill: "forwards" });
      lay(row, ground)(ground.animate({ opacity: [1, 0] }, { duration: goneMs, delay: goneWaitMs, easing: EASE, fill: "forwards" }));
      come(row.querySelectorAll(":scope > .words > span, :scope > .meta"), backMs);
    }
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
}

interface Cards {
  isOne: boolean;
  element: HTMLElement;
  whole: Spot;
  spots: Spot[];
}

const halfOf = (whole: Spot, i: number): Spot => ({ ...whole, left: whole.left + (i * whole.width) / 2, width: whole.width / 2 });

/** Two cards side by side become one, or one becomes two. `place` holds the one, or what holds the two. */
export function useJoins(place: RefObject<HTMLElement | null>, isOne: boolean, isQuiet: () => boolean) {
  const last = useRef<Cards | null>(null);

  useLayoutEffect(() => {
    const host = place.current;
    const element = host?.querySelector<HTMLElement>(":scope > :not([inert])");
    if (!host || !element) return void (last.current = null);
    const cards = isOne ? [element] : ([...element.children] as HTMLElement[]);
    const before = last.current;
    last.current = { isOne, element, whole: spotIn(host, element), spots: cards.map((card) => spotIn(host, card)) };
    if (!before || before.isOne === isOne || isStill() || isQuiet()) return;

    const { ms, cornerMs, waitMs, nextMs, step } = CLAUDE.grow;
    for (const left of host.querySelectorAll(":scope > [inert]")) left.remove();
    const plain = before.element.cloneNode(true) as HTMLElement;
    for (const card of plain.querySelectorAll<HTMLElement>(":scope > .card")) card.style.background = "none";
    leave(host, plain, before.whole, LEAVING, true);
    if (!isOne) {
      for (const [i, card] of cards.entries()) glideGround(host, card, halfOf(before.whole, i), { ms, curve: NAME, cornerMs, cut: i ? "left" : "right" });
      come(cards.flatMap((card) => [...card.children]), waitMs);
      return;
    }
    const round = "var(--size-radius-lg)";
    for (const [i, spot] of before.spots.entries()) {
      const ground = document.createElement("span");
      ground.className = "moving-ground";
      const way = { duration: ms, easing: curve(NAME), fill: "forwards" } as const;
      lay(host, ground)(ground.animate([box(spot), box(halfOf(last.current.whole, i))], way));
      ground.animate({ borderRadius: [round, i ? `0 ${round} ${round} 0` : `${round} 0 0 ${round}`] }, way);
    }
    element.animate({ backgroundColor: ["transparent", "transparent"] }, ms);
    come(element.children, waitMs, nextMs, step);
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
}
