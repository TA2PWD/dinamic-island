import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { rustState } from "../rustState.ts";
import { EMPTY, NOTHING, type Results, type Search, type SearchAction, type Which } from "./state.ts";

/** The apps and files of the empty screen, the rates, and how far the first reading of the disk is. */
const rust = rustState<Search, SearchAction>("search", EMPTY);
export const { use: useSearch, act } = rust;

let tried = NOTHING;
let triedBrightness: number | null = null;

export function startSearch(): Promise<void> {
  if (import.meta.env.DEV && !isTauri()) {
    // To try it by hand: dispatchEvent(new CustomEvent("found", { detail: { apps: [], files: [] } })), and "brightness" with a number.
    window.addEventListener("found", (event) => (tried = { ...NOTHING, ...(event as CustomEvent<Partial<Results>>).detail }));
    window.addEventListener("brightness", (event) => (triedBrightness = (event as CustomEvent<number>).detail));
  }
  return rust.start();
}

/** The apps and files that fit; nothing when it could not be asked. */
export async function find(text: string, which: Which): Promise<Results> {
  if (!isTauri()) return { apps: which === "files" ? [] : tried.apps, files: which === "apps" ? [] : tried.files };
  try {
    return await invoke<Results>("find_on_computer", { text, which });
  } catch (error) {
    console.error(error);
    return NOTHING;
  }
}

/** How bright the screen is, in percent, read when `when` becomes true; `null` when it cannot be turned, `undefined` until it is known. */
export function useBrightness(when: boolean): number | null | undefined {
  const [percent, setPercent] = useState<number | null>();
  useEffect(() => {
    if (!when) return;
    let here = true;
    const reading = isTauri() ? invoke<number | null>("brightness") : Promise.resolve(triedBrightness);
    reading.catch((error) => (console.error(error), null)).then((read) => here && setPercent(read));
    return () => {
      here = false;
      setPercent(undefined);
    };
  }, [when]);
  return percent;
}

/** They are few and small, and Windows takes a while for each: once read, an icon is kept. */
const icons = new Map<string, Promise<string | null>>();

function loadIcon(id: string): Promise<string | null> {
  const known = icons.get(id);
  if (known) return known;
  const loading = invoke<ArrayBuffer>("app_icon", { id })
    .then((bytes) => (bytes.byteLength ? URL.createObjectURL(new Blob([bytes], { type: "image/png" })) : null))
    .catch((error) => {
      console.error(error);
      icons.delete(id);
      return null;
    });
  icons.set(id, loading);
  return loading;
}

/** The icon of an app; `null` until it is read, and for one without. */
export function useAppIcon(id: string): string | null {
  const [icon, setIcon] = useState<{ id: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    let here = true;
    void loadIcon(id).then((url) => here && setIcon({ id, url }));
    return () => void (here = false);
  }, [id]);
  return icon?.id === id ? icon.url : null;
}
