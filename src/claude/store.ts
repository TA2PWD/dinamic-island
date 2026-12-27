import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useSyncExternalStore } from "react";
import { rustState } from "../rustState.ts";
import { EMPTY, type Action, type Claude, type History } from "./state.ts";

export const { use: useClaude, start: startClaude, act } = rustState<Claude, Action>("claude", EMPTY);

/** The end of what a background command wrote; `null` when it cannot be read. */
export async function readOutput(item: string): Promise<string | null> {
  return isTauri() ? invoke<string | null>("claude_output", { item }) : null;
}

let history: History | null = null;
const listeners = new Set<() => void>();

function setHistory(next: History) {
  history = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

if (isTauri()) listen<History>("island://claude-history", (event) => setHistory(event.payload)).catch(console.error);

/** The recent sessions that are not open, read anew each time a screen with them comes into view. `null` until the first time is over. */
export function useHistory(): History | null {
  useEffect(() => {
    if (isTauri()) invoke<History>("claude_history").then(setHistory).catch(console.error);
    else setHistory({ past: [], deleted: false });
  }, []);
  return useSyncExternalStore(subscribe, () => history);
}
