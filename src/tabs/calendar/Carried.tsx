import { useLayoutEffect, useRef } from "react";
import { CALENDAR } from "../../assets/theme/island.ts";
import { hoursText } from "../../calendar/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useSettings } from "../../settings.ts";
import { curve, isStill } from "../../ui/motion.ts";
import { Bar } from "./parts.tsx";
import type { Drag } from "./useDrag.ts";

/** The event that is carried, beside the pointer. Let go, it shrinks into its day or glides back to its row, and is over. */
export function Carried({ drag, onOver }: { drag: Drag; onOver: () => void }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const card = useRef<HTMLDivElement>(null);
  const { entry, day, end } = drag;

  useLayoutEffect(() => {
    if (!end) return;
    const goal = end === "day" ? `[data-day="${day}"]` : `[data-key="${CSS.escape(entry.id)}"]`;
    // Not a copy that is on its way out.
    const to = card.current?.parentElement?.querySelector(`${goal}:not([inert] *)`)?.getBoundingClientRect();
    if (!card.current || !to || isStill()) return onOver();
    const from = card.current.getBoundingClientRect();
    const going =
      end === "day"
        ? card.current.animate(
            {
              translate: `${to.left + to.width / 2 - from.left - from.width / 2}px ${to.top + to.height / 2 - from.top - from.height / 2}px`,
              scale: CALENDAR.drop,
              opacity: 0,
            },
            { duration: CALENDAR.dropMs, easing: "ease-out", fill: "forwards" },
          )
        : card.current.animate(
            [{ opacity: 1, offset: 0.5 }, { translate: `${to.left - from.left}px ${to.top - from.top}px`, opacity: 0 }],
            { duration: CALENDAR.backMs, easing: curve("--motion-calendar-curve"), fill: "forwards" },
          );
    going.onfinish = onOver;
    return () => going.cancel();
  }, [end]);

  return (
    <div ref={card} className="event carried" style={{ left: drag.x, top: drag.y }}>
      <Bar colours={entry.colours} />
      <span className="words">
        <strong>{entry.title || t("calendar.untitled")}</strong>
        <span>{hoursText(entry.when, language, hour12)}</span>
      </span>
    </div>
  );
}
