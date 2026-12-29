import { useSyncExternalStore } from "react";

/** The note the tab shows when it is opened from elsewhere, such as the Search tab; each new object asks once. */
export interface Wanted {
  note: number;
}

let wanted: Wanted | null = null;
const listeners = new Set<() => void>();

/** The caller then opens the tab. */
export function wantNote(note: number) {
  wanted = { note };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useWanted = (): Wanted | null => useSyncExternalStore(subscribe, () => wanted);
