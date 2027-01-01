import { useSyncExternalStore } from "react";
import type { IslandEvent } from "../events/catalogue.ts";

/** What the tab shows when it is opened from a capsule or the missed list; each new object asks once. */
export type Wanted = { show: "sessions" | "background" | "usage" } | { show: "session" | "output"; id: string } | { show: "request"; id: number };

let wanted: Wanted | null = null;
const listeners = new Set<() => void>();

/** `several`: the capsule tells of more than this one, so the list is shown. */
export function wantedOf(event: IslandEvent, several = false): Wanted | null {
  switch (event.kind) {
    case "claude-permission":
      return { show: "request", id: event.request };
    case "claude-asks":
    case "claude-done":
      return several ? { show: "sessions" } : { show: "session", id: event.session };
    case "claude-stopped":
      return several ? { show: "background" } : { show: "output", id: event.item };
    case "claude-full":
    case "claude-renewed":
      return { show: "usage" };
    default:
      return null;
  }
}

/** An event is about to open its tab. Others than those of Claude Code change nothing. */
export function wantFor(event: IslandEvent, several = false) {
  const next = wantedOf(event, several);
  if (!next) return;
  wanted = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useWanted = (): Wanted | null => useSyncExternalStore(subscribe, () => wanted);
