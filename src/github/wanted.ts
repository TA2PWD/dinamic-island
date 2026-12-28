import { useSyncExternalStore } from "react";
import type { IslandEvent } from "../events/catalogue.ts";

/** What the tab shows when it is opened from a capsule or the missed list; each new object asks once. */
export type Wanted = { show: "todo" | "actions" | "issues" | "pulls" } | { show: "run"; repo: string; run: number } | { show: "comment"; mention: string } | { show: "command"; id: number };

let wanted: Wanted | null = null;
const listeners = new Set<() => void>();

export function wantedOf(event: IslandEvent): Wanted | null {
  switch (event.kind) {
    case "github-broken":
      return { show: "run", repo: event.repo, run: event.run };
    case "github-passed":
      return { show: "actions" };
    case "github-review":
      return { show: "todo" };
    case "github-mention":
      return { show: "comment", mention: event.thing.replace("mention:", "") };
    case "github-issue":
      return { show: "issues" };
    case "github-merged":
      return { show: "pulls" };
    case "github-command":
      return { show: "command", id: event.command };
    default:
      return null;
  }
}

/** An event is about to open its tab. Others than those of GitHub change nothing. */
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
