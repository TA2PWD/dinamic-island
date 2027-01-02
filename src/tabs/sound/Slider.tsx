import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { turnedBy } from "../../sound/state.ts";
import { isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { turnWay } from "./turn.ts";

const KEY_STEP = 5;
/** So long after the last turn, what Windows says counts again. */
const SETTLE_MS = 400;

interface Props {
  label: string;
  level: number;
  /** It goes down in a meeting, or up after it. */
  turning?: boolean;
  onTurn: (level: number) => void;
}

/** A volume in percent. It is dragged, and turned with the wheel over it or with the arrow keys. What the user turns follows the hand at once; what changed elsewhere flows to its new level. */
export function Slider({ label, level, turning = false, onTurn }: Props) {
  const line = useRef<HTMLSpanElement>(null);
  /** What the user turned it to: under the pointer it does not wait for the answer of Windows. */
  const [own, setOwn] = useState<number | null>(null);
  const at = useRef<number | null>(null);
  const [held, setHeld] = useState(false);
  const settling = useRef(0);
  const left = useRef(0);

  const turn = (to: number) => {
    const next = Math.round(Math.min(100, Math.max(0, to)));
    if (next === (at.current ?? level)) return;
    at.current = next;
    setOwn(next);
    onTurn(next);
  };
  const settle = () => {
    clearTimeout(settling.current);
    settling.current = window.setTimeout(() => {
      at.current = null;
      setOwn(null);
    }, SETTLE_MS);
  };
  const to = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    turn(((event.clientX - left) / width) * 100);
  };
  const letGo = () => {
    if (!held) return;
    setHeld(false);
    settle();
  };

  const spin = useEffectEvent((event: WheelEvent) => {
    // The list under it stays where it is.
    event.preventDefault();
    if (held) return;
    const turned = turnedBy(event.deltaY, left.current);
    left.current = turned.left;
    if (!turned.by) return;
    turn((at.current ?? level) + turned.by);
    settle();
  });
  useEffect(() => {
    const element = line.current;
    const listener = (event: WheelEvent) => spin(event);
    element?.addEventListener("wheel", listener, { passive: false });
    return () => {
      element?.removeEventListener("wheel", listener);
      clearTimeout(settling.current);
      at.current = null;
      setOwn(null);
      setHeld(false);
    };
  }, []);

  const shown = own ?? level;
  const isOwn = own !== null;
  const seen = useRef(shown);
  const isQuiet = useQuiet();
  useLayoutEffect(() => {
    const element = line.current;
    const from = seen.current;
    seen.current = shown;
    // On its way it is read from the style, and is not quite a whole number.
    if (!element || isOwn || Math.abs(from - shown) < 0.5 || isStill() || isQuiet()) return;
    const way = turnWay(element, turning, { "--sound-level": [from / 100, shown / 100] });
    return () => {
      seen.current = Number(getComputedStyle(element).getPropertyValue("--sound-level")) * 100;
      way.cancel();
    };
  }, [shown, turning, isOwn]);

  return (
    <span
      ref={line}
      className="slider"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={shown}
      data-held={held || undefined}
      style={{ "--sound-level": shown / 100 } as CSSProperties}
      onPointerDown={(event) => {
        if (event.button) return;
        clearTimeout(settling.current);
        event.currentTarget.setPointerCapture(event.pointerId);
        setHeld(true);
        to(event);
      }}
      onPointerMove={(event) => held && to(event)}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onKeyDown={(event) => {
        const up = event.key === "ArrowRight" || event.key === "ArrowUp";
        if (!up && event.key !== "ArrowLeft" && event.key !== "ArrowDown") return;
        event.preventDefault();
        turn((at.current ?? level) + (up ? KEY_STEP : -KEY_STEP));
        settle();
      }}
    />
  );
}
