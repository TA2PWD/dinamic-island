import { useLayoutEffect, useRef, type RefObject } from "react";
import { GITHUB } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";
import { box, comeIn, cutIntoRows, flyName, glideGround, lay, leave, seenIn, shownIn, spotIn, wordsAt, wordsFrom, type Said, type Spot } from "../../ui/moves.ts";

const NAME = "--motion-github-curve";

/** The card of a repo becomes its screen, or the other way round. */
export interface Way {
  is: "open" | "close";
  path: string;
}

/** One comes at once and brings its parts itself, and the other fades. */
export const AT_ONCE = { ms: 0, outMs: GITHUB.outMs } as const;

const LEAVING = { className: "github", outMs: GITHUB.outMs, groundMs: GITHUB.outMs };

/** Parts of a screen come one after the other. */
export const come = (parts: Iterable<Element>, waitMs: number, nextMs = 0, from?: string) => comeIn(parts, { ...GITHUB.part, curve: NAME, waitMs, nextMs, from });

const cardOf = (screen: Element, path: string) => [...screen.querySelectorAll<HTMLElement>(".repo")].find((card) => card.dataset.path === path);

/** The two parts of the card of a repo that become the two cards of its screen, side by side. */
function partsOf(card: Spot): [Spot, Spot] {
  const width = card.width * GITHUB.grow.left;
  return [
    { ...card, width },
    { ...card, left: card.left + width, width: card.width - width },
  ];
}

/** The name goes to the place of the title, and the card becomes the two of the screen. */
function openRepo(stage: HTMLElement, path: string, old: HTMLElement, next: HTMLElement) {
  const card = cardOf(old, path);
  const title = next.querySelector<HTMLElement>("h2");
  const halves = next.querySelectorAll<HTMLElement>(".local > .card");
  if (!card || !title || halves.length !== 2) return;
  const { ms, cornerMs, waitMs, nextMs, step } = GITHUB.grow;
  const parts = partsOf(seenIn(stage, card));
  // The copy knows nothing of the pointer that was on the card.
  card.dataset.over = "";
  const look = { backgroundColor: ["var(--color-fill-hover)", "var(--color-background-card)"] };
  for (const [i, half] of halves.entries()) glideGround(stage, half, parts[i], { ms, curve: NAME, cornerMs, look, cut: i ? "left" : "right" });
  const name = card.querySelector<HTMLElement>("strong")!;
  title.animate(wordsFrom(wordsAt(stage, name), wordsAt(stage, title)), { duration: ms, easing: curve(NAME) });
  name.style.color = "transparent";
  card.style.background = "none";
  come(next.querySelectorAll(":scope > header > :not(h2, [inert])"), waitMs);
  for (const lines of [".changes > *", ".commands > :not(ul)"]) come(next.querySelectorAll(lines), waitMs, nextMs, step);
}

function closeRepo(stage: HTMLElement, path: string, old: HTMLElement, next: HTMLElement) {
  const card = cardOf(next, path);
  const title = old.querySelector<HTMLElement>("h2");
  const halves = old.querySelectorAll<HTMLElement>(".local > .card");
  if (!card || !title || halves.length !== 2) return;
  const { ms, backMs } = GITHUB.grow;
  card.scrollIntoView({ block: "nearest" });
  const round = "var(--size-radius-lg)";
  for (const [i, part] of partsOf(seenIn(stage, card)).entries()) {
    const ground = document.createElement("span");
    ground.className = "moving-ground";
    const corners = [round, i ? `0 ${round} ${round} 0` : `${round} 0 0 ${round}`];
    lay(stage, ground)(ground.animate([box(seenIn(stage, halves[i])), box(part)], { duration: ms, easing: curve(NAME), fill: "forwards" }));
    ground.animate({ borderRadius: corners }, { duration: ms, easing: curve(NAME), fill: "forwards" });
    halves[i].style.background = "none";
  }
  card.animate({ backgroundColor: ["transparent", "transparent"] }, ms);
  flyName(stage, card.querySelector<HTMLElement>("strong")!, wordsAt(stage, title), { ms, curve: NAME });
  title.style.visibility = "hidden";
  const others = [...card.parentElement!.children].filter((other) => other !== card);
  come([next.querySelector(":scope > header")!, ...others, ...card.querySelectorAll(":scope > :not(strong, .press)")], backMs);
}

/** What the large card holds, from top to bottom. */
const linesOf = (card: Element) => [...card.querySelectorAll(":scope > header > .tile, :scope > header > .words > *, :scope > :not(header)")];

/** The card that waited becomes what was read: the large card and the rows, the rows, or the cards of the repos. */
function split(stage: HTMLElement, whole: Spot, content: HTMLElement) {
  const { ms, cornerMs, waitMs, nextMs } = GITHUB.split;
  const way = { ms, curve: NAME, cornerMs };
  const list = content.querySelector<HTMLElement>(".rows:not(.gone)");
  const rows = list ? shownIn(list) : [];
  const first = content.querySelector<HTMLElement>(":scope > .first");
  if (first) {
    const width = rows.length ? (whole.width * first.offsetWidth) / content.offsetWidth : whole.width;
    glideGround(stage, first, { ...whole, width }, { ...way, cut: rows.length ? "right" : undefined });
    if (rows.length) cutIntoRows(stage, { ...whole, left: whole.left + width, width: whole.width - width }, rows, { ...way, ...GITHUB.split }, true);
    come(linesOf(first), waitMs, nextMs);
    come(rows, waitMs + nextMs, nextMs);
  } else if (rows.length) {
    cutIntoRows(stage, whole, rows, { ...way, ...GITHUB.split });
    come(rows, waitMs, nextMs);
  } else if (content.matches(".repos")) {
    const cards = shownIn(content);
    const columns = getComputedStyle(content).gridTemplateColumns.split(" ").length;
    const [width, height] = [whole.width / columns, whole.height / Math.ceil(cards.length / columns)];
    for (const [i, card] of cards.entries()) {
      const from = { left: whole.left + (i % columns) * width, top: whole.top + Math.floor(i / columns) * height, width, height };
      if (card.matches(".repo")) glideGround(stage, card, from, way);
      else cutIntoRows(stage, from, [card], { ...way, ...GITHUB.split });
      come(card.matches(".repo") ? card.querySelectorAll(":scope > :not(.press, .quick, .quit, .fill)") : [card], waitMs + i * nextMs);
    }
  } else come([content], waitMs);
}

interface Seen {
  look: string;
  /** What stands under the top row of a list; once another takes its place it is no longer on the page. */
  content: HTMLElement | null;
  spot: Spot | null;
}

/**
 * Moves the tab from one look to the next where it does not only slide: the card of a repo and its screen, as `way` says, and a list in
 * place of the card that said it was being read, or of nothing. `look`: the list that is shown, or the screen over it. `stage` holds both.
 */
export function useGithubMoves(stage: RefObject<HTMLElement | null>, look: string, way: Way | null, isQuiet: () => boolean) {
  const last = useRef<Seen | null>(null);

  useLayoutEffect(() => {
    const host = stage.current;
    const screen = host?.querySelector<HTMLElement>(":scope > .swap > :not([inert])");
    if (!host || !screen) return;
    const content = screen.querySelector<HTMLElement>(":scope > .views > :not([inert]) > :last-child");
    const before = last.current;
    last.current = { look, content, spot: content && spotIn(host, content) };
    if (!before || isStill() || isQuiet()) return;

    if (before.look !== look) {
      const old = host.querySelector<HTMLElement>(":scope > .swap > [inert]");
      if (!way || !old) return;
      for (const left of host.querySelectorAll(":scope > :is(.moving-ground, .moving-name)")) left.remove();
      (way.is === "open" ? openRepo : closeRepo)(host, way.path, old, screen);
      return;
    }
    if (!before.content || !before.spot || !content || before.content === content) return;
    const isSplit = before.content.matches(".waiting") && !content.matches(".empty");
    leave(host, before.content, before.spot, LEAVING, isSplit);
    if (isSplit) split(host, before.spot, content);
    else come([content], GITHUB.words.waitMs);
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
}

/** A row as it stood, so that it can become the large card. */
interface Row {
  row: Spot;
  tile: Spot;
  name: Said;
  text: string;
}

interface Large {
  key: string;
  card: HTMLElement;
  spot: Spot;
  rows: Map<string, Row>;
  /** How far the list was scrolled. */
  scrolled: number;
}

const rowsOf = (stage: HTMLElement) => stage.querySelector<HTMLElement>(".rows:not(.gone)")!;

/** Where the rows will have come to rest; some may still be on their way. */
function readRows(stage: HTMLElement): Map<string, Row> {
  const list = rowsOf(stage);
  const at = (part: HTMLElement): Spot => {
    const spot = spotIn(stage, part);
    return { ...spot, top: spot.top - list.scrollTop };
  };
  return new Map(
    ([...list.children] as HTMLElement[]).map((row) => {
      const [tile, name] = [row.querySelector<HTMLElement>(".tile")!, row.querySelector<HTMLElement>("strong")!];
      const size = Number.parseFloat(getComputedStyle(name).fontSize);
      return [row.dataset.key ?? "", { row: at(row), tile: at(tile), name: { ...at(name), size }, text: name.textContent ?? "" }];
    }),
  );
}

/** Once what stood in the large card was read, the first row grows into it. `stage` holds the card and the rows; `key`: of what stands in the card. */
export function useTodoMoves(stage: RefObject<HTMLElement | null>, key: string | undefined, isQuiet: () => boolean) {
  const last = useRef<Large | null>(null);

  useLayoutEffect(() => {
    const host = stage.current;
    const card = host?.querySelector<HTMLElement>(":scope > .first");
    const before = last.current;
    last.current = host && card && key !== undefined ? { key, card, spot: spotIn(host, card), rows: readRows(host), scrolled: rowsOf(host).scrollTop } : null;
    if (!host || !card || !before || before.key === key || isStill() || isQuiet()) return;

    for (const left of host.querySelectorAll(":scope > :is(.moving-ground, .leaving)")) left.remove();
    leave(host, before.card, before.spot, LEAVING, false);
    const { ms, waitMs, nextMs, backMs } = GITHUB.grow;
    const was = before.rows.get(key!);
    if (!was) return come([card], backMs);

    const by = before.scrolled - rowsOf(host).scrollTop;
    const moved = <At extends Spot>(spot: At): At => ({ ...spot, top: spot.top + by });
    const look = { backgroundColor: ["var(--color-fill-hover)", "var(--color-background-card)"], borderRadius: ["var(--size-radius-md)", "var(--size-radius-lg)"] };
    glideGround(host, card, moved(was.row), { ms, curve: NAME, look });
    const way = { duration: ms, easing: curve(NAME) };
    const tile = card.querySelector<HTMLElement>(".tile")!;
    const [from, to] = [moved(was.tile), spotIn(host, tile)];
    tile.animate({ translate: [`${from.left - to.left}px ${from.top - to.top}px`, "0px 0px"] }, way);
    // Its name is the title of the card, or why it is here; what someone wrote is neither.
    const name = [...card.querySelectorAll<HTMLElement>("h3, header strong")].find(({ textContent }) => textContent && was.text.startsWith(textContent));
    name?.animate(wordsFrom(moved(was.name), wordsAt(host, name)), way);
    come(
      linesOf(card).filter((line) => line !== tile && line !== name),
      waitMs,
      nextMs,
    );
    // Of the row itself only the rest of its words fade.
    const copy = [...host.querySelectorAll<HTMLElement>(".rows.gone > .row")].find((row) => row.dataset.key === key);
    if (!copy) return;
    copy.style.background = "none";
    for (const part of copy.querySelectorAll<HTMLElement>(name ? ".tile, strong" : ".tile")) part.style.visibility = "hidden";
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
}
