import { useLayoutEffect, useRef } from "react";
import { CLIPBOARD, SWAP } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

interface Drawn {
  searching: boolean;
  /** The field with its button, and the buttons that stand there without it. */
  field: HTMLElement | null;
  buttons: HTMLElement | null;
}

const fade = (element: Element | null | undefined, to: 0 | 1, duration: number, delay = 0) =>
  element?.animate({ opacity: [1 - to, to] }, { duration, delay, easing: "ease-out", fill: to ? "backwards" : "forwards" });

/** The search button becomes the field, which stretches to the left, and the field becomes the button again. The header it is given is positioned. */
export function useSearchField(searching: boolean) {
  const header = useRef<HTMLElement>(null);
  const last = useRef<Drawn | null>(null);

  useLayoutEffect(() => {
    const element = header.current;
    // Another screen of the tab is there.
    if (!element) return void (last.current = null);
    const now: Drawn = { searching, field: element.querySelector(":scope > .searching:not([inert])"), buttons: element.querySelector(":scope > .right:not([inert])") };
    const before = last.current;
    last.current = now;
    if (!before || before.searching === searching || isStill()) return;
    for (const old of element.querySelectorAll(":scope > [inert]")) old.remove();

    const { ms, fadeMs, waitMs, wordsMs } = CLIPBOARD.field;
    const way = { duration: ms, easing: curve("--motion-clipboard-curve") };
    /** Keeps what stood there for as long as it takes to go. */
    const keep = (old: HTMLElement | null, lasts: number) => {
      const copy = old?.cloneNode(true) as HTMLElement | undefined;
      if (!copy) return null;
      copy.inert = true;
      copy.ariaHidden = "true";
      element.append(copy);
      const end = copy.animate([], { duration: lasts });
      end.onfinish = end.oncancel = () => copy.remove();
      return copy;
    };
    /** Only as much of the field as the button has, which is round and at its right end. */
    const stretch = (line: HTMLElement | null, opens: boolean) => {
      const label = line?.querySelector<HTMLElement>(".search");
      if (!label) return;
      const [cut, icon] = [label.offsetWidth - label.offsetHeight, label.querySelector<SVGElement>(".icon")];
      const shapes = [`inset(0px 0px 0px ${cut}px round var(--size-radius-full))`, "inset(0px 0px 0px 0px round var(--size-radius-full))"];
      const moves = [`${cut}px`, "0px"];
      if (!opens) for (const list of [shapes, moves]) list.reverse();
      label.animate({ clipPath: shapes }, { ...way, fill: opens ? "none" : "forwards" });
      icon?.animate({ translate: moves }, { ...way, fill: opens ? "none" : "forwards" });
    };

    if (searching) {
      stretch(now.field, true);
      fade(now.field?.querySelector("input"), 1, fadeMs, waitMs);
      fade(now.field?.querySelector(".icon-button"), 1, fadeMs, waitMs);
      const old = keep(before.buttons, SWAP.outMs);
      old?.firstElementChild?.animate({ opacity: [0, 0] }, SWAP.outMs);
      fade(old?.lastElementChild, 0, SWAP.outMs);
    } else {
      const old = keep(before.field, ms);
      stretch(old, false);
      fade(old?.querySelector("input"), 0, wordsMs);
      fade(old?.querySelector(".icon-button"), 0, SWAP.outMs);
      // The field has become the button by then.
      fade(now.buttons?.firstElementChild, 1, ms * 0.2, ms * 0.8);
      fade(old?.querySelector(".search"), 0, ms * 0.2, ms * 0.8);
      fade(now.buttons?.lastElementChild, 1, fadeMs, waitMs);
    }
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
  return header;
}
