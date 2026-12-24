import { useEffect, useState } from "react";

/** The time now, renewed every second while `on`, at the moment the shown number changes: `phase` is what it counts from. */
export function useSecond(on: boolean, phase: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!on) return;
    let next = 0;
    const tick = () => {
      const at = Date.now();
      setNow(at);
      next = window.setTimeout(tick, 1000 - ((((at - phase) % 1000) + 1000) % 1000) + 5);
    };
    tick();
    return () => clearTimeout(next);
  }, [on, phase]);
  // Drawn for another reason, the time kept here may be a little old.
  return Math.max(now, Date.now());
}
