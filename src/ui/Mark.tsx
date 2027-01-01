import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { MARK } from "../assets/theme/island.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { curve, isStill } from "./motion.ts";
import { EASE } from "./moves.ts";
import { useQuiet } from "./quiet.ts";
import { useComes } from "./useComes.ts";

/** The last line of the icon in `place`, such as its tick or its cross, grows whenever `state` becomes another one that is not `false`. */
export function useMarkGrows(place: RefObject<Element | null>, state: string | boolean) {
  const isQuiet = useQuiet();
  const last = useRef(state);
  useLayoutEffect(() => {
    if (last.current === state) return;
    last.current = state;
    const line = place.current?.querySelector(".icon > :last-child");
    if (!line || state === false || isStill() || isQuiet()) return;
    const { ms, fadeMs, waitMs, small } = MARK.line;
    line.animate({ scale: [small, "1"] }, { duration: ms, delay: waitMs, easing: curve("--motion-spring"), fill: "backwards" });
    line.animate({ opacity: [0, 1] }, { duration: fadeMs, delay: waitMs, easing: EASE, fill: "backwards" });
  });
}

/** An icon that can become another one: the new one comes over the old one, and its last line grows. `turns`: an arc goes around it, as something is on its way. */
export function Mark({ name, turns = false }: { name: IconName; turns?: boolean }) {
  const icon = useComes<HTMLSpanElement>(MARK.look, useQuiet());
  useMarkGrows(icon, name);
  return (
    <span className="icon-mark" data-turns={turns || undefined}>
      <span key={name} ref={icon}>
        <Icon name={name} />
      </span>
    </span>
  );
}

/** Whether it has only just ended, for as long as a tick or a cross stands for that. Not for what ended while the tab was hidden. */
export function useJustEnded(hasEnded: boolean): boolean {
  const isQuiet = useQuiet();
  const last = useRef(hasEnded);
  const [just, setJust] = useState(false);
  useLayoutEffect(() => {
    if (last.current === hasEnded) return;
    last.current = hasEnded;
    setJust(hasEnded && !isStill() && !isQuiet());
  });
  useEffect(() => {
    if (!just) return;
    const timer = setTimeout(() => setJust(false), MARK.endedMs);
    return () => clearTimeout(timer);
  }, [just]);
  return just;
}
