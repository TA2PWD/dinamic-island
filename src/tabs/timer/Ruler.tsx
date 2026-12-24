import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import { RULER } from "../../assets/theme/ruler.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Tone } from "../../ui/tone.ts";
import { linesAt, settleOn, step, type Line, type Scale } from "./ruler.ts";

/** One notch of a mouse wheel; a touchpad sends many small ones. */
const NOTCH = 100;

interface Props {
  scale: Scale;
  tone: Tone;
  /** Under the marker; the lines up to it are bright. */
  value: number;
  /** The lines from `value` to here are dim, the ones after it grey. */
  length?: number;
  /** The last value on the ruler; the lines after it are blank. */
  last?: number;
  /** For screen readers. */
  valueText?: string;
  /** Without it the ruler only shows. */
  onChange?: (value: number) => void;
}

function labelOf(value: number, { name }: Scale): string {
  if (name !== "long" || value === 0) return String(Math.round(value));
  const [hours, minutes] = [Math.floor(value / 60), value % 60];
  if (!hours) return t("timer.minutes", { minutes });
  return minutes ? t("timer.rulerHours", { hours, minutes }) : t("timer.hours", { hours });
}

export function Ruler({ scale, tone, value, length = value, last, valueText, onChange }: Props) {
  useLanguage();
  /** Where the ruler was taken, and where it is now, between the lines. */
  const [drag, setDrag] = useState<{ x: number; from: number; at: number } | null>(null);
  const turned = useRef(0);
  const at = drag?.at ?? value;

  // The scale changes at an hour; the drag goes on from there.
  const { name } = scale;
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  useEffect(() => setDrag((d) => d && { x: d.x, from: latest.current, at: latest.current }), [name]);

  const move = ({ clientX }: PointerEvent) => {
    if (!drag || !onChange) return;
    const moved = drag.from + ((drag.x - clientX) / scale.gap) * scale.unit;
    const next = Math.min(scale.max, Math.max(scale.min, moved));
    const to = settleOn(next, scale);
    const far = scale.name === "minutes" ? to > 60 : scale.name === "long" && to <= 60;
    // Past the change of scale, the new one is taken where the pointer is now.
    setDrag(far ? { x: clientX, from: to, at: to } : { ...drag, at: next });
    if (to !== value) onChange(to);
  };

  const turn = ({ deltaY }: WheelEvent) => {
    turned.current += deltaY / NOTCH;
    const lines = Math.trunc(turned.current);
    turned.current -= lines;
    if (lines) onChange?.(step(value, -lines, scale));
  };

  const press = (event: KeyboardEvent) => {
    const lines = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[event.key];
    if (!lines) return;
    event.preventDefault();
    onChange?.(step(value, lines, scale));
  };

  const part = (line: Line) => {
    if (line.blank) return "off";
    // A little room for the rounding of the short scale.
    if (line.value <= value + 1e-6) return "on";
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
      setDrag({ x: event.clientX, from: value, at: value });
    },
    onPointerMove: move,
    onPointerUp: () => setDrag(null),
    onPointerCancel: () => setDrag(null),
    onWheel: turn,
    onKeyDown: press,
  };

  const { marker } = RULER;
  return (
    <svg className="ruler" data-tone={tone} data-dragged={drag !== null || undefined} viewBox={`0 0 ${RULER.width} ${RULER.height}`} aria-hidden={!onChange} {...slider}>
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
      <rect className="marker" x={RULER.width / 2 - marker.width / 2} y={marker.top} width={marker.width} height={marker.height} rx={marker.radius} />
    </svg>
  );
}
