import { useEffect, useState } from "react";
import { LOCKED } from "../assets/theme/island.ts";

/** Whether a list that was locked can be read since just now, so that its cards come one after the other. */
export function useCameBack(locked: boolean): boolean {
  const [last, setLast] = useState(locked);
  const [back, setBack] = useState(false);
  if (locked !== last) {
    setLast(locked);
    setBack(!locked);
  }
  // Does not run while the tab is hidden: the cards then come once it shows.
  useEffect(() => {
    if (!back) return;
    const timer = setTimeout(() => setBack(false), LOCKED.backMs);
    return () => clearTimeout(timer);
  }, [back]);
  return back;
}
