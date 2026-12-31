import { useLayoutEffect, useRef } from "react";
import { TIMER } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

/** The middle of something, from the corner of the tab. */
interface Spot {
  x: number;
  y: number;
}

interface Drawn {
  turn: number;
  front: number | null;
  number: HTMLElement;
  spot: Spot;
  /** Where the time of each chip is. */
  chips: Map<string, Spot>;
}

/** Where it stands without what moves it now. */
function spotIn(stage: HTMLElement, element: HTMLElement): Spot {
  const spot = { x: element.offsetWidth / 2, y: element.offsetHeight / 2 };
  for (let at: HTMLElement | null = element; at && at !== stage; at = at.offsetParent as HTMLElement | null) {
    spot.x += at.offsetLeft;
    spot.y += at.offsetTop;
  }
  return spot;
}

const timeOf = (number: HTMLElement) => number.querySelector<HTMLElement>(".digits");

/**
 * A timer chosen from its chip: at each `turn` its time grows out of the chip into the large number, and the time before it shrinks into
 * the chip it becomes. The returned ref is of the tab, which must be positioned. The number has to be another element at each turn, and
 * the chips are moved by `useCardMoves` before this.
 */
export function useFlight(turn: number, front: number | null, isQuiet: () => boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<Drawn | null>(null);

  useLayoutEffect(() => {
    const stage = ref.current;
    const number = stage?.querySelector<HTMLElement>(".number:not([inert])");
    const time = number && timeOf(number);
    if (!stage || !time) return;
    const cards = [...stage.querySelectorAll<HTMLElement>(".others > .small-chip")];
    const timeIn = (card?: HTMLElement | null) => card?.querySelector<HTMLElement>("strong");
    const chips = new Map(cards.flatMap((card) => (timeIn(card) ? [[card.dataset.key ?? "", spotIn(stage, timeIn(card)!)] as const] : [])));
    const before = last.current;
    const spot = spotIn(stage, time);
    last.current = { turn, front, number, spot, chips };
    if (!before || before.turn === turn || isStill() || isQuiet()) return;

    const { ms, waitMs, outMs, small } = TIMER.choice;
    const way = { duration: ms, easing: curve("--motion-timer-curve") };
    const [chip, back] = [before.chips.get(String(front)), chips.get(String(before.front))];
    if (chip) {
      time.animate({ translate: [`${chip.x - spot.x}px ${chip.y - spot.y}px`, "0px 0px"], scale: [small, "1"] }, way);
      // The chip that goes has given its time away.
      const gone = timeIn(stage.querySelector<HTMLElement>(`.gone > [data-key="${front}"]`));
      if (gone) gone.style.visibility = "hidden";
    }

    for (const old of stage.querySelectorAll(":scope > .number[inert]")) old.remove();
    const copy = before.number.cloneNode(true) as HTMLElement;
    copy.inert = true;
    copy.ariaHidden = "true";
    Object.assign(copy.style, { position: "absolute", left: `${number.offsetLeft}px`, top: `${number.offsetTop}px` });
    stage.append(copy);
    const old = timeOf(copy);
    const card = cards.find(({ dataset }) => dataset.key === String(before.front));
    if (old && back) {
      const flying = old.animate({ translate: ["0px 0px", `${back.x - before.spot.x}px ${back.y - before.spot.y}px`], scale: ["1", small] }, { ...way, fill: "forwards" });
      flying.onfinish = flying.oncancel = () => copy.remove();
      // Its ground is there already, where the chosen one was.
      for (const growing of card?.getAnimations() ?? []) growing.cancel();
      timeIn(card)?.animate({ opacity: [0, 0] }, { duration: ms });
      card?.querySelector("span")?.animate({ opacity: [0, 1] }, { duration: ms - waitMs, delay: waitMs, easing: "ease-out", fill: "backwards" });
    } else {
      const leaving = copy.animate({ opacity: [1, 0] }, { duration: outMs, easing: "ease-out", fill: "forwards" });
      leaving.onfinish = leaving.oncancel = () => copy.remove();
    }
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
  return ref;
}
