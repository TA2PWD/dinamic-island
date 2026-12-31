import { Fragment, useLayoutEffect, useRef, type ReactNode } from "react";
import { SWAP } from "../assets/theme/island.ts";
import { isStill } from "./motion.ts";

interface Shown {
  id: string;
  place: number;
  element: Element | null;
  /** How it came, if it did not stand there from the start. */
  coming: Animation | null;
  from: number;
}

interface Props {
  /** Of what is shown; another one makes it move. */
  id: string | number;
  /** Where it stands beside the others, such as its day; a later one comes from the right. */
  place: number;
  className?: string;
  /** How far they slide, in pixels. */
  step?: number;
  /** In milliseconds: how long the new one comes and the old one goes, and how much later the new one starts. */
  timing?: { ms: number; outMs: number; waitMs?: number };
  /** Asked when the `id` changes: whether the new one takes its place without moving (`useJustShown`). */
  isQuiet?: () => boolean;
  /** Only one element. */
  children: ReactNode;
}

const within = (element: Element) => [element, ...element.querySelectorAll("*")];

/** Shows one thing at a time: the new one slides in while a copy of the old one slides out. */
export function Swap({ id, place, className = "", step = SWAP.step, timing = SWAP, isQuiet, children }: Props) {
  const key = String(id);
  const stage = useRef<HTMLDivElement>(null);
  const last = useRef<Shown | null>(null);
  /** The list scrolled last: once it is gone from the page it no longer knows how far. */
  const scrolled = useRef<{ list: Element; top: number } | null>(null);

  // After every drawing: the element can become another one under the same id, such as a list that is now empty.
  useLayoutEffect(() => {
    // React may put the new one behind a copy that is still on its way out.
    const element = stage.current?.querySelector(":scope > :not([inert])") ?? null;
    const before = last.current;
    if (before?.id === key) {
      last.current = { ...before, place, element };
      return;
    }
    const from = before ? Math.sign(place - before.place) * step : 0;
    last.current = { id: key, place, element, coming: null, from };
    if (!before || !element || isStill()) return;

    // One is on its way out at a time: a pointer that runs over the week leaves no pile of them.
    for (const old of stage.current?.querySelectorAll(":scope > [inert]") ?? []) old.remove();
    if (isQuiet?.()) return;
    if (before.element?.childElementCount) {
      const copy = before.element.cloneNode(true) as HTMLElement;
      copy.inert = true;
      copy.ariaHidden = "true";
      stage.current?.append(copy);
      const list = scrolled.current ? within(before.element).indexOf(scrolled.current.list) : -1;
      if (list >= 0) within(copy)[list].scrollTop = scrolled.current!.top;
      // It may not have fully come yet.
      const come = before.coming?.effect?.getComputedTiming().progress ?? 1;
      const leaving = copy.animate(
        { opacity: [come, 0], translate: [`${before.from * (1 - come)}px`, `${-from}px`] },
        { duration: timing.outMs, easing: "ease-out", fill: "forwards" },
      );
      leaving.onfinish = leaving.oncancel = () => copy.remove();
    }
    last.current.coming = element.animate({ opacity: [0, 1], translate: [`${from}px`, "0px"] }, { duration: timing.ms, delay: timing.waitMs, easing: "ease-out", fill: "backwards" });
  });

  return (
    <div
      className={`swap ${className}`}
      ref={stage}
      onScrollCapture={({ target }) => {
        const list = target as Element;
        scrolled.current = { list, top: list.scrollTop };
      }}
    >
      <Fragment key={key}>{children}</Fragment>
    </div>
  );
}
