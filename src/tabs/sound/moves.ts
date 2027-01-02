import { useLayoutEffect, useRef, type RefObject } from "react";
import { SOUND } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";
import { box, closeScreen, comeIn, EASE, flyName, glideGround, lay, openScreen, seenIn, shownIn, wordsAt } from "../../ui/moves.ts";

const NAME = "--motion-sound-curve";

/** What the tab shows: its first screen, one that lies over it, or that there is no device. */
export type Look = "general" | "outputs" | "inputs" | "test" | "settings" | "app" | "missing";

/** How one look becomes the next, when they do not slide. `app`: the one whose row it is; `input`: the card of the microphone, not of the output. */
export type Way = { is: "open"; app: string } | { is: "close"; app: string } | { is: "list"; input: boolean } | { is: "card"; input: boolean };

/** One comes at once and brings its parts itself, and the other fades. */
export const AT_ONCE = { ms: 0, outMs: SOUND.outMs } as const;

const come = (parts: Iterable<Element>, waitMs: number, nextMs = 0, from?: string) => comeIn(parts, { ...SOUND.part, curve: NAME, waitMs, nextMs, from });

const rowOf = (host: Element, app: string) => [...host.querySelectorAll<HTMLElement>(".apps:not(.gone) > .app")].find((row) => row.dataset.key === app);

/** The slider of an app goes from its row to its own screen, or back, and takes the length of the one there; its number goes along. Copies make the way: the list would cut them off. */
function flySlider(stage: HTMLElement, from: HTMLElement, to: HTMLElement) {
  const [old, line] = [from, to].map((of) => of.querySelector<HTMLElement>(".slider"));
  const [was, number] = [from, to].map((of) => of.querySelector<HTMLElement>(".value"));
  if (!old || !line || !was || !number) return;
  const layer = document.createElement("div");
  layer.className = "sounds flying";
  const way = { duration: SOUND.grow.ms, easing: curve(NAME), fill: "forwards" } as const;

  const copy = line.cloneNode() as HTMLElement;
  copy.dataset.held = "";
  copy.style.setProperty("--tone", getComputedStyle(line).getPropertyValue("--tone"));
  layer.append(copy);
  const [a, b] = [seenIn(stage, old), seenIn(stage, line)];
  copy.animate({ translate: [`${a.left}px ${a.top}px`, `${b.left}px ${b.top}px`], width: [`${a.width}px`, `${b.width}px`] }, way);

  const words = document.createElement("span");
  words.className = "value";
  words.textContent = number.textContent;
  layer.append(words);
  const [c, d] = [was, number].map((of) => {
    // The words themselves: what is around them is wider.
    const range = document.createRange();
    range.selectNodeContents(of);
    return seenIn(stage, range);
  });
  // In the row they end beside the icon, also where "Off" takes the place of a shorter number.
  const start = c.left + Math.min(0, c.width - d.width);
  words.animate({ translate: [`${start}px ${c.top}px`, `${d.left}px ${d.top}px`], color: [was, number].map((of) => getComputedStyle(of).color) }, way);

  lay(stage, layer)(layer.animate({ opacity: [1, 1] }, way));
  for (const unseen of [line, number]) unseen.animate({ opacity: [0, 0] }, way.duration);
  for (const gone of [old, was]) gone.style.visibility = "hidden";
}

/** From the looks of `old`, a copy that fades, to those of `next`. */
function move(stage: HTMLElement, way: Way, old: HTMLElement, next: HTMLElement) {
  const { ms, waitMs, nextMs, step, backMs, fadeMs } = SOUND.grow;
  for (const left of stage.querySelectorAll(":scope > :is(.moving-ground, .moving-name, .flying)")) left.remove();
  const ground = { ms, curve: NAME };
  const head = next.querySelector(":scope > header")!;

  if (way.is === "open") {
    const row = rowOf(old, way.app);
    const [title, card] = [next.querySelector<HTMLElement>("h2"), next.querySelector<HTMLElement>(".detail")];
    if (!row || !title || !card) return;
    openScreen(stage, row, [card], title, { ...ground, cornerMs: 0, left: 1 });
    flySlider(stage, row, card.querySelector<HTMLElement>(".loudness")!);
    come([...head.children].filter((part) => part !== title), waitMs);
    for (const [i, name] of [...card.querySelectorAll(":scope > dt")].entries()) come(i ? [name, name.nextElementSibling!] : [name], waitMs + i * nextMs, 0, step);
    return;
  }

  if (way.is === "close") {
    const row = rowOf(next, way.app);
    const [title, card] = [old.querySelector<HTMLElement>("h2"), old.querySelector<HTMLElement>(".detail")];
    if (!row || !title || !card) return;
    row.scrollIntoView({ block: "nearest" });
    closeScreen(stage, row, [card], { ...ground, cornerMs: 0, left: 1 }, { waitMs: ms, ms: fadeMs });
    flyName(stage, row.querySelector<HTMLElement>("strong")!, wordsAt(stage, title), ground);
    title.style.visibility = "hidden";
    flySlider(stage, card.querySelector<HTMLElement>(".loudness")!, row);
    const others = [...row.parentElement!.children].filter((other) => other !== row);
    come([head, next.querySelector(".devices")!, ...others, ...row.querySelectorAll(".tile, .icon-button")], backMs);
    return;
  }

  const { input } = way;
  const isBack = way.is === "card";
  const [half, wide] = isBack ? [next, old] : [old, next];
  const card = half.querySelector<HTMLElement>(`.device[data-side="${input ? "input" : "output"}"]`);
  const list = wide.querySelector<HTMLElement>(".rows:not(.gone)");
  const name = card?.querySelector<HTMLElement>("strong");
  if (!card || !list || !name) return;
  const row = list.querySelector<HTMLElement>('[data-state="current"]');
  const title = row?.querySelector<HTMLElement>("strong");
  const { goneMs, goneWaitMs, waitMs: rowMs, nextMs: rowNextMs } = SOUND.list;

  if (isBack) {
    glideGround(stage, card, seenIn(stage, list), { ...ground, fadeMs: goneMs });
    if (title) {
      flyName(stage, name, wordsAt(stage, title), ground);
      title.style.color = "transparent";
    }
    const others = [...card.parentElement!.children].filter((other) => other !== card);
    const parts = card.querySelectorAll(":scope > :not(.press, .words), .words > :last-child");
    come([head, next.querySelector(".list")!, ...others, ...parts, ...(title ? [] : [name])], backMs);
    return;
  }
  const spot = document.createElement("span");
  spot.className = "moving-ground";
  spot.animate([box(seenIn(stage, card)), box(seenIn(stage, list))], { duration: ms, easing: curve(NAME), fill: "forwards" });
  lay(stage, spot)(spot.animate({ opacity: [1, 0] }, { duration: goneMs, delay: goneWaitMs, easing: EASE, fill: "forwards" }));
  card.style.background = "none";
  if (title) {
    flyName(stage, title, wordsAt(stage, name), ground, name.textContent);
    name.style.color = "transparent";
  }
  const rows = shownIn(list);
  for (const [i, one] of rows.entries()) {
    const isOwn = one === row;
    come(isOwn ? one.querySelectorAll(":scope > .tile, .tag, .words > span, :scope > .meta") : [one], rowMs + i * rowNextMs, 0, step);
  }
  come(wide.querySelectorAll(".note"), rowMs + rows.length * rowNextMs, 0, step);
  come([head], waitMs);
}

/** Moves the tab from one look to the next where they do not only slide: `way` says how. `stage` holds its screens. */
export function useSoundMoves(stage: RefObject<HTMLElement | null>, look: Look, way: Way | null, isQuiet: () => boolean) {
  const last = useRef<Look | null>(null);

  useLayoutEffect(() => {
    const host = stage.current;
    const before = last.current;
    last.current = look;
    if (!host || !before || before === look || !way || isStill() || isQuiet()) return;
    const [old, next] = ["[inert]", ":not([inert])"].map((which) => host.querySelector<HTMLElement>(`:scope > .swap > ${which}`));
    if (old && next) move(host, way, old, next);
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
}
