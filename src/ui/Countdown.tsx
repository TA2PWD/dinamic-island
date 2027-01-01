import { useEffect, useRef, useState } from "react";
import { COUNTDOWN } from "../assets/theme/island.ts";
import { isStill } from "./motion.ts";

interface Props {
  /** Where it starts. */
  from: number;
  /** Where it goes now; another one sends it on from where it is. */
  to: number;
  /** Nothing more comes: told once it has arrived. */
  ends: boolean;
  onEnd: () => void;
  /** Told of each number on the way. */
  onStep?: (value: number) => void;
  /** The number in words. */
  say: (value: number) => string;
}

/** A number that runs to another, such as what is still to be deleted. */
export function Countdown({ from, to, ends, onEnd, onStep, say }: Props) {
  const [value, setValue] = useState(from);
  const shown = useRef(from);
  const end = useRef(onEnd);
  const told = useRef(onStep);
  useEffect(() => {
    end.current = onEnd;
    told.current = onStep;
  });
  useEffect(() => {
    const [start, begun] = [shown.current, performance.now()];
    const take = isStill() || start === to ? 0 : COUNTDOWN.ms;
    let frame = 0;
    const step = () => {
      const part = take ? Math.min(1, (performance.now() - begun) / take) : 1;
      // Quick at first, and soft where it arrives.
      shown.current = start + (to - start) * (1 - (1 - part) ** 3);
      setValue(shown.current);
      told.current?.(shown.current);
      if (part < 1) frame = requestAnimationFrame(step);
      else if (ends) end.current();
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to, ends]);
  return say(value);
}
