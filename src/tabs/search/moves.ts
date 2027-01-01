import { SEARCH } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

/** The icon of what is opened goes up once and settles again. */
export function hop(icon: Element | null) {
  if (!icon || isStill()) return;
  const { ms, high, up } = SEARCH.hop;
  icon.animate(
    [
      { translate: "0px 0px", easing: "ease-out" },
      { translate: `0px -${high}px`, offset: up, easing: curve("--motion-spring") },
      { translate: "0px 0px" },
    ],
    { duration: ms },
  );
}
