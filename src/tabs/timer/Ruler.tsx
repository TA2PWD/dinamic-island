import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import { TIMER } from "../../assets/theme/island.ts";
import { RULER } from "../../assets/theme/ruler.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { curve, isStill } from "../../ui/motion.ts";
import type { Tone } from "../../ui/tone.ts";
import { flowMs, linesAt, settleOn, step, type Line, type Scale } from "./ruler.ts";

/** One notch of a mouse wheel; a touchpad sends many small ones. */
const NOTCH = 100;
const MINUTE = 60_000;

export interface RulerProps {
  /** Of what it is the time: the ruler glides to another time of the same, and gives way to that of another. */
  of: string;
  scale: Scale;
  tone: Tone;
  /** Under the marker; the lines up to it are bright. */
  value: number;
  /** When a running time is over: the ruler flows there by itself. */
  ends?: number;
  /** The lines from `value` to here are dim, the ones after it grey. */
  length?: number;
  /** The last value on the ruler; the lines after it are blank. */
  last?: number;
  /** For screen readers. */
  valueText?: string;
  /** Without it the ruler only shows. */
  onChange?: (value: number) => void;
  onDrag?: (dragged: boolean) => void;
  /** Whether what changes takes its place without moving (`useJustShown`). */
  isQuiet: () => boolean;
}

function labelOf(value: number, { name }: Scale): string {
  if (name !== "long" || value === 0) return String(Math.round(value));
  const [hours, minutes] = [Math.floor(value / 60), value % 60];
  if (!hours) return t("timer.minutes", { minutes });
  return minutes ? t("timer.rulerHours", { hours, minutes }) : t("timer.hours", { hours });
}

export function Ruler({ of, scale, tone, value, ends, length = value, last, valueText, onChange, onDrag, isQuiet }: RulerProps) {
  useLanguage();
  const { name } = scale;
  const key = `${of} ${name}`;
  const ruler = useRef<SVGSVGElement>(null);
  const lines = useRef<SVGGElement>(null);
  /** What is under the marker, between the lines too; and the same for what does not wait for a drawing. */
  const [at, setAt] = useState(value);
  const place = useRef(value);
  /** Where the ruler was taken. */
  const [drag, setDrag] = useState<{ x: number; from: number } | null>(null);
  const turned = useRef(0);
  const pace = useRef<number>(TIMER.ruler.ms);
  const dragged = drag !== null;

  const put = (to: number) => {
    place.current = to;
    setAt(to);
  };

  // Lines of another scale, or of another timer, come as the old ones fade.
  const drawn = useRef<{ key: string; group: SVGGElement | null } | null>(null);
  useLayoutEffect(() => {
    const before = drawn.current;
    const group = lines.current;
    drawn.current = { key, group };
    if (!before?.group || !group || before.key === key || isStill() || isQuiet()) return;
    for (const old of ruler.current?.querySelectorAll(":scope > [data-old]") ?? []) old.remove();
    const copy = before.group.cloneNode(true) as SVGGElement;
    copy.dataset.old = "";
    ruler.current?.append(copy);
    const leaving = copy.animate({ opacity: [1, 0] }, { duration: TIMER.lines.outMs, easing: "ease-out", fill: "forwards" });
    leaving.onfinish = leaving.oncancel = () => copy.remove();
    group.animate({ opacity: [0, 1] }, { duration: TIMER.lines.ms, easing: "ease-out" });
  }, [key]);

  // It glides to another value, and flows while time runs. As with the bars of the music it is drawn no more often than it can be seen to move.
  const glided = useRef(key);
  useLayoutEffect(() => {
    const same = glided.current === key;
    glided.current = key;
    if (dragged) return;
    const goal = () => (ends === undefined ? value : Math.max(0, (ends - Date.now()) / MINUTE));
    const away = !same || isStill() || isQuiet() ? 0 : place.current - goal();
    const glide = away ? ruler.current?.animate(null, { duration: pace.current, easing: curve("--motion-timer-curve") }) : null;
    pace.current = TIMER.ruler.ms;
    let [frame, later] = [0, 0];
    const draw = () => {
      // It has no progress once it is over.
      const progress = glide?.effect?.getComputedTiming().progress ?? 1;
      put(goal() + away * (1 - progress));
      if (progress < 1) frame = requestAnimationFrame(draw);
      else if (ends !== undefined && goal() > 0) later = window.setTimeout(draw, flowMs(scale, TIMER.ruler.flow));
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(later);
      glide?.cancel();
    };
  }, [ends === undefined ? value : null, ends, key, dragged]);

  // The scale changes at an hour; the drag goes on from there.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  useEffect(() => setDrag((d) => d && { x: d.x, from: latest.current }), [name]);

  const move = ({ clientX }: PointerEvent) => {
    if (!drag || !onChange) return;
    const moved = drag.from + ((drag.x - clientX) / scale.gap) * scale.unit;
    const next = Math.min(scale.max, Math.max(scale.min, moved));
    const to = settleOn(next, scale);
    const far = scale.name === "minutes" ? to > 60 : scale.name === "long" && to <= 60;
    // Past the change of scale, the new one is taken where the pointer is now.
    if (far) setDrag({ x: clientX, from: to });
    put(far ? to : next);
    if (to !== value) onChange(to);
  };

  const turn = ({ deltaY }: WheelEvent) => {
    turned.current += deltaY / NOTCH;
    const lines = Math.trunc(turned.current);
    turned.current -= lines;
    if (!lines) return;
    pace.current = TIMER.ruler.wheelMs;
    onChange?.(step(value, -lines, scale));
  };

  const press = (event: KeyboardEvent) => {
    const lines = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[event.key];
    if (!lines) return;
    event.preventDefault();
    pace.current = TIMER.ruler.wheelMs;
    onChange?.(step(value, lines, scale));
  };

  const letGo = () => {
    pace.current = TIMER.ruler.settleMs;
    setDrag(null);
    onDrag?.(false);
  };

  // The lines light up as they pass the marker. Near the value of a ruler that is set, the one it is drawn to is lit already.
  const bright = !onChange ? at : Math.abs(at - value) < scale.unit ? value : at;
  const part = (line: Line) => {
    if (line.blank) return "off";
    // A little room for the rounding of the short scale.
    if (line.value <= bright + 1e-6) return "on";
    return line.value <= length + 1e-6 ? "past" : "off";
  };

  const slider = onChange && {
    role: "slider",
    tabIndex: 0,
    "aria-label": t("timer.ruler"),
    "aria-valuemin": 1,
    "aria-valuemax": scale.max,
    "aria-valuenow": value,
    "aria-valuetext": valueText,
    onPointerDown: (event: PointerEvent<SVGSVGElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({ x: event.clientX, from: place.current });
      onDrag?.(true);
    },
    onPointerMove: move,
    onPointerUp: letGo,
    onPointerCancel: letGo,
    onWheel: turn,
    onKeyDown: press,
  };

  const { marker } = RULER;
  return (
    <svg ref={ruler} className="ruler" data-tone={tone} data-dragged={dragged || undefined} viewBox={`0 0 ${RULER.width} ${RULER.height}`} aria-hidden={!onChange} {...slider}>
      <g key={key} ref={lines}>
        {linesAt(at, scale, last).map((line) => {
          const { top, height } = line.long ? RULER.long : RULER.line;
          return (
            <g key={Math.round(line.value / scale.unit)} opacity={line.opacity} data-part={part(line)}>
              <rect x={line.x - RULER.line.width / 2} y={top} width={RULER.line.width} height={height} rx={RULER.radius} />
              {line.long && (
                <text x={line.x} y={RULER.label} data-chosen={(onChange && line.value === value) || undefined}>
                  {labelOf(line.value, scale)}
                </text>
              )}
            </g>
          );
        })}
      </g>
      <rect className="marker" x={RULER.width / 2 - marker.width / 2} y={marker.top} width={marker.width} height={marker.height} rx={marker.radius} />
    </svg>
  );
}
