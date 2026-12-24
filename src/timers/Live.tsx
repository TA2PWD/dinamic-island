import { useEffect, useState } from "react";
import { useLanguage } from "../i18n/index.ts";
import { leftOf, untilNextText, type Timer } from "./state.ts";
import { countdown, span } from "./text.ts";

/** The time now, renewed when the time left would read differently: every second, or every minute until the last. */
function useNowFor(timer: Timer, seconds: boolean): number {
  const [now, setNow] = useState(Date.now);
  const running = timer.run.state === "running";
  // Drawn for another reason, such as minutes added, the time kept here may be old.
  const at = running ? Math.max(now, Date.now()) : now;
  const left = leftOf(timer, at);
  useEffect(() => {
    if (!running || left <= 0) return;
    const wait = seconds ? left % 1000 || 1000 : untilNextText(left);
    const next = setTimeout(() => setNow(Date.now()), wait + 5);
    return () => clearTimeout(next);
  }, [running, left, seconds]);
  return at;
}

/** A ring that empties with the time left, drawn in the tone around it. */
export function Ring({ timer, seconds = false }: { timer: Timer; seconds?: boolean }) {
  const now = useNowFor(timer, seconds);
  return (
    <svg className="ring" viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="14" />
      <circle cx="16" cy="16" r="14" pathLength="1" strokeDasharray={`${leftOf(timer, now) / timer.length} 2`} />
    </svg>
  );
}

/** The time left: "24:58" with `seconds`, else "25 min". */
export function Left({ timer, seconds = false }: { timer: Timer; seconds?: boolean }) {
  useLanguage();
  const left = leftOf(timer, useNowFor(timer, seconds));
  return <>{seconds ? countdown(left) : span(left)}</>;
}
