import { useSyncExternalStore } from "react";
import type { IslandEvent } from "../events/catalogue.ts";

/** What the tab shows when it is opened from a capsule or the missed list; each new object asks once. */
export type Wanted = { show: "apps" } | { show: "free" } | { show: "force"; app: string };

let wanted: Wanted | null = null;
const listeners = new Set<() => void>();

export function wantedOf(event: IslandEvent): Wanted | null {
  switch (event.kind) {
    case "memory-full":
    case "app-back":
      return { show: "apps" };
    case "disk-full":
      return { show: "free" };
    case "app-hung":
      return { show: "force", app: event.app };
    default:
      return null;
  }
}

/** An event is about to open its tab. Others than those of the computer change nothing. */
export function wantFor(event: IslandEvent) {
  const next = wantedOf(event);
  if (!next) return;
  wanted = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useWanted = (): Wanted | null => useSyncExternalStore(subscribe, () => wanted);
