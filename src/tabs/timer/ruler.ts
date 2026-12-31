import { RULER } from "../../assets/theme/ruler.ts";
import { LONGEST, MOST_ROUNDS } from "../../timers/state.ts";

/** How the ruler counts. The values are minutes, or rounds. */
export interface Scale {
  name: "short" | "minutes" | "long" | "rounds";
  /** From one line to the next. */
  unit: number;
  /** Every how many lines a long one with a number. */
  every: number;
  gap: number;
  min: number;
  max: number;
}

const SCALES = {
  short: { name: "short", unit: 1 / 6, every: 6, gap: RULER.gap, min: 0, max: LONGEST },
  minutes: { name: "minutes", unit: 1, every: 5, gap: RULER.gap, min: 0, max: LONGEST },
  long: { name: "long", unit: 5, every: 6, gap: RULER.gap, min: 0, max: LONGEST },
  rounds: { name: "rounds", unit: 1, every: 1, gap: RULER.roundGap, min: 1, max: MOST_ROUNDS },
} as const satisfies Record<string, Scale>;

export const ROUNDS: Scale = SCALES.rounds;

/** While a time is set: a line per minute up to an hour, then one per 5 minutes. */
export const scaleForSetting = (minutes: number): Scale => (minutes > 60 ? SCALES.long : SCALES.minutes);

/** While it runs: a short one has a line per 10 seconds. */
export function scaleForRunning(left: number, length: number): Scale {
  if (length <= 5) return SCALES.short;
  return left > 60 ? SCALES.long : SCALES.minutes;
}

export interface Line {
  value: number;
  /** Its middle. */
  x: number;
  long: boolean;
  /** Before 0 or after the last value: only there so that the ruler always runs from end to end. */
  blank: boolean;
  opacity: number;
}

/** The lines on the ruler with `at` under the marker. After `last` they are blank; the rounds have no blank lines. */
export function linesAt(at: number, { unit, every, gap, min, max, name }: Scale, last = max): Line[] {
  const middle = RULER.width / 2;
  const lines: Line[] = [];
  const reach = Math.ceil(middle / gap);
  const center = Math.round(at / unit);
  for (let i = center - reach; i <= center + reach; i++) {
    const blank = i < Math.round(min / unit) || i > Math.round(last / unit);
    if (blank && name === "rounds") continue;
    const x = middle + (i - at / unit) * gap;
    const inside = Math.min(x, RULER.width - x);
    if (inside < RULER.line.width) continue;
    const opacity = name === "rounds" ? 1 : Math.min(1, Math.max(RULER.faintest, inside * RULER.fade));
    lines.push({ value: i * unit, x, long: !blank && i % every === 0, blank, opacity });
  }
  return lines;
}

/** How close, in lines, the ruler is drawn to a multiple of 5. */
const PULL = 0.75;

/** The value the marker shows with the ruler dragged to `at`. */
export function settleOn(at: number, { name, unit, min, max }: Scale): number {
  let value = Math.round(at / unit) * unit;
  if (name === "minutes") {
    const five = Math.round(at / 5) * 5;
    if (Math.abs(at - five) <= PULL) value = five;
  }
  return Math.min(max, Math.max(min, 1, value));
}

/** The next value a number of lines away, for the wheel and the keys. */
export function step(value: number, lines: number, scale: Scale): number {
  // Down from 65 the ruler goes to 60, not past it.
  return Math.min(scale.max, Math.max(scale.min, 1, value + lines * scale.unit));
}

/** How long, in milliseconds, the ruler of a running timer may stand still: until it has gone `pixels`, or a second. */
export const flowMs = ({ unit, gap }: Scale, pixels: number) => Math.min(1000, (pixels / gap) * unit * 60_000);
