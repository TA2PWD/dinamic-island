import { useEffect, useState } from "react";

/** The time, renewed as each minute begins, and at once after a time out of sight. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const next = (Math.floor(now.getTime() / 60_000) + 1) * 60_000 + 20;
    const timer = setTimeout(() => setNow(new Date()), Math.max(0, next - Date.now()));
    return () => clearTimeout(timer);
  }, [now]);
  return now;
}
