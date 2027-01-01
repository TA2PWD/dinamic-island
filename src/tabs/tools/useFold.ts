import { useLayoutEffect, useRef, type RefObject } from "react";
import { TOOLS } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";

/** The lines of JSON in a card go to the place of the one line when it is made `tight`, and come out of it again. */
export function useFold(card: RefObject<HTMLElement | null>, tight: boolean) {
  const isQuiet = useQuiet();
  const last = useRef<{ tight: boolean; element: HTMLElement | null } | null>(null);
  /** The list scrolled last: once it is gone from the page it no longer knows how far. */
  const scrolled = useRef<{ list: EventTarget | null; top: number } | null>(null);

  useLayoutEffect(() => {
    const element = card.current?.querySelector<HTMLElement>(":scope > :is(.lines, pre):not([inert])") ?? null;
    const before = last.current;
    last.current = { tight, element };
    if (!before?.element || !element || before.tight === tight || isStill() || isQuiet()) return;

    for (const old of card.current!.querySelectorAll(":scope > [inert]")) old.remove();
    const copy = before.element.cloneNode(true) as HTMLElement;
    copy.inert = true;
    copy.ariaHidden = "true";
    card.current!.append(copy);
    if (scrolled.current?.list === before.element) copy.scrollTop = scrolled.current.top;

    const { ms, fadeMs, waitMs, oneMs, oneOutMs, backMs, backFadeMs, backWaitMs } = TOOLS.fold;
    const easing = curve("--motion-tools-curve");
    const [lines, one] = tight ? [copy, element] : [element, copy];
    const { top, bottom } = lines.getBoundingClientRect();
    const place = one.getBoundingClientRect().top;
    for (const line of lines.querySelectorAll("li")) {
      const at = line.getBoundingClientRect();
      // Only those that are seen.
      if (at.bottom <= top || at.top >= bottom) continue;
      const away = `0px ${place - at.top}px`;
      if (tight) {
        line.animate({ translate: ["0px 0px", away] }, { duration: ms, easing, fill: "forwards" });
        line.animate({ opacity: [1, 0] }, { duration: fadeMs, easing: "ease-out", fill: "forwards" });
      } else {
        line.animate({ translate: [away, "0px 0px"] }, { duration: backMs, delay: backWaitMs, easing, fill: "backwards" });
        line.animate({ opacity: [0, 1] }, { duration: backFadeMs, delay: backWaitMs, easing: "ease-out", fill: "backwards" });
      }
    }
    if (tight) one.animate({ opacity: [0, 1] }, { duration: oneMs, delay: waitMs, easing: "ease-out", fill: "backwards" });
    // The copy of the lines stays for as long as they move, and that of the one line for as long as it fades.
    const leaving = tight ? copy.animate({}, { duration: ms }) : copy.animate({ opacity: [1, 0] }, { duration: oneOutMs, easing: "ease-out", fill: "forwards" });
    leaving.onfinish = leaving.oncancel = () => copy.remove();
  });

  useLayoutEffect(() => {
    const root = card.current;
    const scroll = ({ target }: Event) => void (scrolled.current = { list: target, top: (target as Element).scrollTop });
    root?.addEventListener("scroll", scroll, true);
    return () => {
      root?.removeEventListener("scroll", scroll, true);
      // What changes while the tab is hidden does not move once it shows.
      last.current = null;
    };
  }, [card]);
}
