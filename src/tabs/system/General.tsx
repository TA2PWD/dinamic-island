import { useEffect, useEffectEvent, useRef } from "react";
import { SYSTEM } from "../../assets/theme/island.ts";
import { LOAD_BEHIND, LOAD_FRAME_MS, LOAD_LINE } from "../../assets/theme/load.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { LOADS, lineOf, type Load, type Point } from "../../system/state.ts";
import { useSystem } from "../../system/store.ts";
import { detailOf, percent } from "../../system/text.ts";
import { Digits } from "../../ui/Digits.tsx";
import { isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";

/** A load over the last minute; the dot is now. It is drawn past React, which would do more than is needed for each step. */
function Line({ points, load }: { points: Point[]; load: Load }) {
  const path = useRef<SVGPathElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const draw = useEffectEvent((end?: number) => {
    const line = lineOf(points, load, LOAD_LINE, end);
    path.current?.setAttribute("d", line?.path ?? "");
    dot.current?.setAttribute("visibility", line ? "visible" : "hidden");
    if (!line) return;
    dot.current?.setAttribute("cx", String(line.end[0]));
    dot.current?.setAttribute("cy", String(line.end[1]));
  });
  const last = useEffectEvent(() => points.at(-1)?.at ?? 0);
  // Without motion it takes a step with every load.
  useEffect(() => {
    if (isStill()) draw();
  }, [points]);
  useEffect(() => {
    if (isStill()) return;
    const step = () => draw(Math.min(Date.now() - LOAD_BEHIND, last()));
    step();
    const timer = setInterval(step, LOAD_FRAME_MS);
    return () => clearInterval(timer);
  }, []);
  return (
    <svg className="line" width={LOAD_LINE.width} height={LOAD_LINE.height} aria-hidden>
      <path className="base" d={`M0 ${LOAD_LINE.height}H${LOAD_LINE.width}`} />
      <path ref={path} />
      <circle ref={dot} r={LOAD_LINE.dot} />
    </svg>
  );
}

/** The four loads. A press opens the apps, those that take the most of it first. */
export function General({ onOpen }: { onOpen: (load: Load) => void }) {
  useLanguage();
  const { points, now } = useSystem();
  const isQuiet = useQuiet();
  const last = points.at(-1);
  return (
    <div className="loads">
      {LOADS.map((load) => {
        const value = last?.[load] ?? null;
        return (
          <button key={load} type="button" className="card load" data-load={load} disabled={load === "graphics" && now !== null && now.graphics === null} onClick={() => onOpen(load)}>
            <h3>{t(`system.loads.${load}`)}</h3>
            <Digits text={value === null ? "" : percent(value)} timing={SYSTEM.digits} fromEnd isQuiet={isQuiet} />
            <small>{detailOf(load, now)}</small>
            <Line points={points} load={load} />
          </button>
        );
      })}
    </div>
  );
}
