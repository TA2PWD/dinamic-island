import { useState, type CSSProperties } from "react";

/**
 * The one background behind what is chosen, of rows or icons that stand at even distances: it glides from the `at`th place
 * to the next. `null` when nothing is chosen; from there it does not glide, but comes where it is needed.
 */
export function Ground({ at }: { at: number | null }) {
  const [last, setLast] = useState({ at: at ?? 0, on: at !== null, id: 0 });
  const on = at !== null;
  if (on !== last.on || (on && at !== last.at)) {
    const anew = on && !last.on && at !== last.at;
    setLast({ at: at ?? last.at, on, id: anew ? last.id + 1 : last.id });
  }
  // Another element has no place to glide from.
  return <span key={last.id} className="ground" data-key="ground" data-on={last.on || undefined} style={{ "--at": last.at } as CSSProperties} aria-hidden />;
}
