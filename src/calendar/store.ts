import { invoke, isTauri } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";
import { rustState } from "../rustState.ts";
import { NONE, keyOf, type Action, type Calendars, type Draft } from "./state.ts";

/** The calendars and their events. Outside the tabs, because the home page shows them too. */
export const { use: useCalendars, start: startCalendar, act } = rustState<Calendars, Action>("calendar", NONE);

/** Adds or changes an event. Tells whether it was done, so that the form can keep what was typed. */
export async function saveEvent(draft: Draft): Promise<boolean> {
  if (!isTauri()) {
    console.info("save_event", draft);
    return true;
  }
  try {
    return await invoke<boolean>("save_event", { draft });
  } catch (error) {
    console.error(error);
    return false;
  }
}

let shown: string | null = null;
const listeners = new Set<() => void>();

/** The day the Calendar tab shows; `null` for today, whichever day that is. */
export function showDay(day: Date | null) {
  shown = day && keyOf(day) !== keyOf(new Date()) ? keyOf(day) : null;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useShownDay = (): string | null => useSyncExternalStore(subscribe, () => shown);
