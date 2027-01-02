import { useSyncExternalStore } from "react";
import type { IslandEvent } from "../events/catalogue.ts";

/** What the tab shows when it is opened from a capsule or the missed list; each new object asks once. */
export type Wanted = { show: "devices" | "exit" | "taildrop" | "key" };

let wanted: Wanted | null = null;
const listeners = new Set<() => void>();

export function wantedOf(event: IslandEvent): Wanted | null {
  switch (event.kind) {
    case "tailscale-lost":
      return { show: "devices" };
    case "tailscale-exit-down":
      return { show: "exit" };
    case "tailscale-files":
      return { show: "taildrop" };
    case "tailscale-key":
      return { show: "key" };
    default:
      return null;
  }
}

/** An event is about to open its tab. Others than those of Tailscale change nothing. */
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

let takes = false;

/** The tab was left on Taildrop: what is carried over the island goes there. It stays so while the island is closed. */
export const takesDrops = () => takes;
export const setTakesDrops = (on: boolean) => void (takes = on);
