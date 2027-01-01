import type { PointerEvent } from "react";

/** Marks the row or the card under the pointer with `data-over`: one that leaves, or becomes a screen, is drawn as it was, and a copy of it knows nothing of the pointer. */
export function markOver({ currentTarget, target }: PointerEvent<HTMLElement>) {
  const over = (target as Element).closest<HTMLElement>("[data-key]");
  if (over && "over" in over.dataset) return;
  for (const other of currentTarget.querySelectorAll<HTMLElement>("[data-over]")) delete other.dataset.over;
  if (over) over.dataset.over = "";
}
