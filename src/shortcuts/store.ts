import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createContext, useContext } from "react";
import type { Settings } from "../settings.ts";

export type ShortcutName = keyof Settings["shortcuts"];

/** Why a shortcut was not changed; see `Refused` in src-tauri/src/lib.rs. */
export type Refused = "unreadable" | "own" | "other" | "unwritten";

/** Follows the shortcuts that open a tab, by the tab's id. Gives the end of it. */
export function followShortcuts(pressed: (tab: string) => void): () => void {
  if (!isTauri()) {
    // To try it by hand: dispatchEvent(new CustomEvent("shortcut", { detail: "clipboard" }))
    const listener = (event: Event) => pressed((event as CustomEvent<string>).detail);
    if (import.meta.env.DEV) window.addEventListener("shortcut", listener);
    return () => window.removeEventListener("shortcut", listener);
  }
  const listening = listen<string>("island://shortcut", (event) => pressed(event.payload));
  return () => void listening.then((stop) => stop()).catch(console.error);
}

/** `null` when it was changed. With `take`, another one with the same keys is left without. */
export async function changeShortcut(name: ShortcutName, keys: string, take = false): Promise<Refused | null> {
  if (!isTauri()) return null;
  try {
    await invoke("change_shortcut", { name, keys, take });
    return null;
  } catch (error) {
    return error as Refused;
  }
}

/** While they rest, the keys of a shortcut reach the island like any others. */
export function restShortcuts(rest: boolean) {
  if (isTauri()) invoke("rest_shortcuts", { rest }).catch(console.error);
}

/** Each new object is one press of the shortcut of a tab. */
export interface ByShortcut {
  tab: string;
}

export const ByShortcutContext = createContext<ByShortcut | null>(null);

/** For a tab with a shortcut of its own: how it was opened with it; `null` when it was opened in another way. */
export function useByShortcut(tab: string): ByShortcut | null {
  const by = useContext(ByShortcutContext);
  return by?.tab === tab ? by : null;
}
