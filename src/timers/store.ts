import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useSyncExternalStore } from "react";
import { NONE, type Action, type Timers } from "./state.ts";

let timers = NONE;
const listeners = new Set<() => void>();

function set(next: Timers) {
  timers = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The timers, renewed whenever one is set or changed. Outside the tabs, because it goes on while the island is closed. */
export const useTimers = (): Timers => useSyncExternalStore(subscribe, () => timers);

/** Called once at the start. Ends when the timers are known, so that the first drawing has them. */
export async function startTimers(): Promise<void> {
  if (!isTauri()) {
    // To try them by hand: dispatchEvent(new CustomEvent("timers", { detail: { sound: false } }))
    if (import.meta.env.DEV) window.addEventListener("timers", (e) => set({ ...timers, ...(e as CustomEvent<Partial<Timers>>).detail }));
    return;
  }
  // Asked for again once listening, so no change since the start is missed.
  listen<Timers>("island://timers", (event) => set(event.payload))
    .then(() => invoke<Timers>("timers"))
    .then(set)
    .catch(console.error);
  try {
    set(await invoke<Timers>("timers"));
  } catch (error) {
    console.error(error);
  }
}

let last: Promise<unknown> = Promise.resolve();

/** The Rust side does it, and tells how the timers are then. */
export function act(action: Action) {
  // One after the other: the Rust side takes them up on several threads.
  if (isTauri()) last = last.then(() => invoke("act_on_timers", { action })).catch(console.error);
  else console.info("timers", action);
}
