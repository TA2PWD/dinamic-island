import { useSyncExternalStore } from "react";
import type { IslandEvent } from "../events/catalogue.ts";

/** What the tab shows when it is opened from a capsule or the missed list; each new object asks once. */
export type Wanted = { show: "todo" | "actions" | "issues" | "pulls" | "repos" } | { show: "run"; repo: string; run: number } | { show: "comment"; mention: string } | { show: "command"; id: number };

let wanted: Wanted | null = null;
const listeners = new Set<() => void>();

/** `several`: the capsule tells of more than this one, so the list is shown. */
export function wantedOf(event: IslandEvent, several = false): Wanted | null {
  switch (event.kind) {
    case "github-broken":
      return several ? { show: "actions" } : { show: "run", repo: event.repo, run: event.run };
    case "github-passed":
      return { show: "actions" };
    case "github-review":
      return { show: "todo" };
    case "github-mention":
      return several ? { show: "todo" } : { show: "comment", mention: event.thing.replace("mention:", "") };
    case "github-issue":
      return { show: "issues" };
    case "github-merged":
      return { show: "pulls" };
    case "github-command":
      return several ? { show: "repos" } : { show: "command", id: event.command };
    default:
      return null;
  }
}

/** An event is about to open its tab. Others than those of GitHub change nothing. */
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
