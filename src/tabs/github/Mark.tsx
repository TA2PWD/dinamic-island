import { useLayoutEffect, useRef, type RefObject } from "react";
import { GITHUB } from "../../assets/theme/island.ts";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { curve, isStill } from "../../ui/motion.ts";
import { EASE } from "../../ui/moves.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { useComes } from "../../ui/useComes.ts";

/** The last line of the icon in `place`, such as its tick or its cross, grows whenever `state` becomes another one that is not `false`. */
export function useMarkGrows(place: RefObject<Element | null>, state: string | boolean) {
  const isQuiet = useQuiet();
  const last = useRef(state);
  useLayoutEffect(() => {
    if (last.current === state) return;
    last.current = state;
    const line = place.current?.querySelector(".icon > :last-child");
    if (!line || state === false || isStill() || isQuiet()) return;
    const { ms, fadeMs, waitMs, small } = GITHUB.mark;
    line.animate({ scale: [small, "1"] }, { duration: ms, delay: waitMs, easing: curve("--motion-spring"), fill: "backwards" });
    line.animate({ opacity: [0, 1] }, { duration: fadeMs, delay: waitMs, easing: EASE, fill: "backwards" });
  });
}

/** An icon that can become another one: the new one comes over the old one, and its last line grows. `turns`: an arc goes around it, as something is on its way. */
export function Mark({ name, turns = false }: { name: IconName; turns?: boolean }) {
  const icon = useComes<HTMLSpanElement>(GITHUB.look, useQuiet());
  useMarkGrows(icon, name);
  return (
    <span className="mark" data-turns={turns || undefined}>
      <span key={name} ref={icon}>
        <Icon name={name} />
      </span>
    </span>
  );
}
