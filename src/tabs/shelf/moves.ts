import { CARDS, SHELF } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

/** The two places to drop on, and the stage (`Swap`) that they and the cards give way to each other on. */
const SHOWN = ":scope > :not([inert])";
const LEAVING = ":scope > [inert]";

/** The place that something was dropped on, as it was then. */
export interface Dropped {
  look: HTMLElement;
  spot: DOMRect;
}

/** Takes the look of the shelf's place. */
export function droppedOn(stage: HTMLElement | null): Dropped | null {
  const place = stage?.querySelector<HTMLElement>(`${SHOWN} .place[data-to="shelf"]`);
  return place ? { look: place.cloneNode(true) as HTMLElement, spot: place.getBoundingClientRect() } : null;
}

const box = ({ left, top, width, height }: DOMRect, around: DOMRect) => ({ left: `${left - around.left}px`, top: `${top - around.top}px`, width: `${width}px`, height: `${height}px` });

/** The place shrinks into the card of what was dropped on it, and the cards that were there make room. `old`: their ids. */
export function land(stage: HTMLElement, { look, spot }: Dropped, old: ReadonlySet<number>) {
  const cards = [...stage.querySelectorAll<HTMLElement>(`${SHOWN} .thing`)];
  const fresh = cards.filter(({ dataset }) => !old.has(Number(dataset.key)));
  if (!fresh.length || isStill()) return;
  const { ms, wordsMs, blueMs, blueWaitMs, cardMs, cardWaitMs } = SHELF.land;
  const easing = curve("--motion-spring");

  // It is seen once: the other place alone fades away.
  for (const place of stage.querySelectorAll<HTMLElement>(`${LEAVING} .place[data-to="shelf"]`)) place.style.visibility = "hidden";
  const layer = document.createElement("div");
  layer.className = "shelf landing";
  layer.inert = true;
  layer.ariaHidden = "true";
  layer.append(look);
  const around = stage.getBoundingClientRect();
  const to = box(fresh[0].getBoundingClientRect(), around);
  Object.assign(look.style, to);
  stage.append(layer);
  for (const word of look.children) word.animate({ opacity: [0] }, { duration: wordsMs, easing: "ease-out", fill: "forwards" });
  look.animate({ opacity: [0] }, { duration: blueMs, delay: blueWaitMs, easing: "ease-out", fill: "forwards" });
  const landing = look.animate([box(spot, around), to], { duration: ms, easing });
  landing.onfinish = landing.oncancel = () => layer.remove();

  fresh[0].animate({ opacity: [0, 1] }, { duration: cardMs, delay: cardWaitMs, easing: "ease-out", fill: "backwards" });
  for (const card of fresh.slice(1)) card.animate({ opacity: [0, 1], scale: [CARDS.small, "1"] }, { duration: CARDS.ms, easing });
  for (const [i, card] of cards.entries()) {
    // Where it was before the new ones came.
    const before = cards[i - fresh.length];
    if (!before || fresh.includes(card)) continue;
    card.animate({ translate: [`${before.offsetLeft - card.offsetLeft}px ${before.offsetTop - card.offsetTop}px`, "0px 0px"] }, { duration: CARDS.ms, easing });
  }
}

/** The dashed frame of the empty shelf splits into the frames of the two places, or they join into it. */
export function split(stage: HTMLElement, joins: boolean) {
  if (isStill()) return;
  const [leaving, shown] = [stage.querySelector(LEAVING), stage.querySelector(SHOWN)];
  const places = [...((joins ? leaving : shown)?.querySelectorAll<HTMLElement>(".place") ?? [])];
  // They widen as they come: the frames go to where that ends.
  for (const place of places) for (const widening of place.getAnimations()) widening.finish();
  const around = stage.getBoundingClientRect();
  const whole = { left: "0px", top: "0px", width: `${around.width}px`, height: `${around.height}px` };
  const { ms, wordsMs, wordsWaitMs } = SHELF.split;
  // The frames that go stand for those below them.
  for (const old of leaving?.querySelectorAll<HTMLElement>(".place, .nothing") ?? []) old.style.borderColor = "transparent";
  shown?.querySelector(".places, .nothing")?.animate({ opacity: [0, 1] }, { duration: wordsMs, delay: wordsWaitMs, easing: "ease-out", fill: "backwards" });
  const layer = document.createElement("div");
  layer.className = "shelf landing";
  layer.inert = true;
  layer.ariaHidden = "true";
  stage.append(layer);
  for (const place of places) {
    const edge = document.createElement("span");
    edge.className = "edge";
    layer.append(edge);
    const part = box(place.getBoundingClientRect(), around);
    edge.animate(joins ? [part, whole] : [whole, part], { duration: ms, easing: curve("--motion-shelf-curve"), fill: "forwards" });
  }
  const fading = layer.animate({ opacity: [1, 0] }, { duration: ms - wordsWaitMs, delay: wordsWaitMs, easing: "ease-in", fill: "forwards" });
  fading.onfinish = fading.oncancel = () => layer.remove();
}

/** Copies of the cards in a new zip fly onto its card, which comes as they arrive. `layer` lies over the cards. */
export function flyIntoZip(layer: HTMLElement, zip: HTMLElement, packed: HTMLElement[]) {
  if (isStill()) return;
  const { ms, nextMs, comeMs, waitMs, fadeMs, small } = SHELF.zip;
  const easing = curve("--motion-spring");
  const around = layer.getBoundingClientRect();
  // It does not grow in like the others; where it stands is asked once that is over.
  for (const growing of zip.getAnimations()) if (!(growing instanceof CSSTransition)) growing.cancel();
  const to = zip.getBoundingClientRect();
  const seen = packed.map((card) => [card, card.getBoundingClientRect()] as const).filter(([, { top, bottom }]) => bottom > around.top && top < around.bottom);
  for (const [i, [card, spot]] of seen.entries()) {
    const copy = card.cloneNode(true) as HTMLElement;
    Object.assign(copy.style, { position: "absolute", left: `${to.left - around.left}px`, top: `${to.top - around.top}px` });
    layer.append(copy);
    copy.animate({ translate: [`${spot.left - to.left}px ${spot.top - to.top}px`, "0px 0px"] }, { duration: ms, delay: i * nextMs, easing, fill: "backwards" });
    const leaving = copy.animate({ opacity: [1, 0] }, { duration: fadeMs, delay: waitMs + i * nextMs, easing: "ease-out", fill: "forwards" });
    leaving.onfinish = leaving.oncancel = () => copy.remove();
  }
  zip.animate({ opacity: [0, 1] }, { duration: fadeMs, delay: waitMs, easing: "ease-out", fill: "backwards" });
  zip.animate({ scale: [small, "1"] }, { duration: comeMs, delay: waitMs, easing, fill: "backwards" });
}

/** How far each of the carried cards goes toward the one that is held. */
export function gather(cards: Iterable<HTMLElement>, ids: readonly number[], held: number): ReadonlyMap<number, string> {
  const spots = new Map([...cards].map((card) => [Number(card.dataset.key), { x: card.offsetLeft, y: card.offsetTop }]));
  const to = spots.get(held);
  const ways = new Map<number, string>();
  for (const id of ids) {
    const [x, y] = [(to?.x ?? 0) - (spots.get(id)?.x ?? 0), (to?.y ?? 0) - (spots.get(id)?.y ?? 0)];
    const share = SHELF.gather / (Math.hypot(x, y) || 1);
    ways.set(id, `${x * share}px ${y * share}px`);
  }
  return ways;
}
