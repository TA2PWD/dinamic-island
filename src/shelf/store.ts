import { invoke, isTauri } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import { rustState } from "../rustState.ts";
import { EMPTY, type Action, type Item, type Refused, type Shelf } from "./state.ts";

export const { use: useShelf, start: startShelf, act, ask } = rustState<Shelf, Action>("shelf", EMPTY);

const isRefused = (error: unknown): error is Refused => typeof (error as Refused | null)?.why === "string";

/** Puts what was just let go over the island on the shelf. Ends once it is copied, with the first thing that was not taken. */
export const shelveDropped = () => invoke<Refused | null>("shelve_dropped");

/** Lets the pointer carry these out of the island; ends when they are let go. `false` when one of them is gone. */
export async function dragShelved(ids: number[]): Promise<boolean> {
  return isTauri() ? invoke<boolean>("drag_shelved", { ids }).catch((error) => (console.error(error), true)) : true;
}

/** The user looks for the file of an item whose copy is gone. */
export const findShelved = (id: number) => invoke<Refused | null>("find_shelved", { id });

/** The id of the new zip, or why there is none. */
export async function zipShelved(ids: number[], name: string): Promise<number | Refused> {
  try {
    return await invoke<number>("zip_shelved", { ids, name });
  } catch (error) {
    if (isRefused(error)) return error;
    throw error;
  }
}

/** The items whose copies are gone, looked for whenever the tab shows or the items change. */
export function useMissing(items: readonly Item[]): [ReadonlySet<number>, () => void] {
  const [missing, setMissing] = useState<ReadonlySet<number>>(new Set());
  const look = useCallback(() => {
    if (isTauri()) invoke<number[]>("missing_shelved").then((ids) => setMissing(new Set(ids))).catch(console.error);
  }, []);
  // Not at every step of a copy.
  const settled = items.map(({ id, copying }) => (copying === null ? id : -id)).join();
  useEffect(look, [settled, look]);
  return [missing, look];
}
