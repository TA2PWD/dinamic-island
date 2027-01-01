import { invoke, isTauri } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState, type RefObject } from "react";
import { pasteWith } from "../paste.ts";
import { rustState } from "../rustState.ts";
import { EMPTY, type Action, type Clipboard, type Copy } from "./state.ts";

export const { use: useClipboard, start: startClipboard, act, ask } = rustState<Clipboard, Action>("clipboard", EMPTY);

export const pasteCopy = (id: number, plain = false) => pasteWith("paste_copy", { id, plain });

/** The text in a copied picture, read by Windows on this computer. */
export const textIn = (id: number) => invoke<string>("copy_text", { id });

/** Lets the pointer carry a copy out of the island; ends when it is let go. */
export async function dragCopy(id: number) {
  if (isTauri()) await invoke("drag_copy", { id }).catch(console.error);
}

const pictures = new Map<number, Promise<string | null>>();
/** Those that are here already: another view of them does not wait. */
const here = new Map<number, string | null>();
const MOST_PICTURES = 60;

function loadPicture(id: number): Promise<string | null> {
  const known = pictures.get(id);
  if (known) return known;
  const loading = invoke<ArrayBuffer>("clipboard_picture", { id }).then((bytes) => {
    const url = bytes.byteLength ? URL.createObjectURL(new Blob([bytes])) : null;
    if (pictures.has(id)) here.set(id, url);
    return url;
  });
  pictures.set(id, loading);
  const [oldest] = pictures.keys();
  if (pictures.size > MOST_PICTURES) {
    void pictures.get(oldest)?.then((url) => url && URL.revokeObjectURL(url));
    pictures.delete(oldest);
    here.delete(oldest);
  }
  return loading;
}

/** The picture of a copy, read once `place` comes into view. */
export function useCopyPicture(id: number, place: RefObject<Element | null>): string | null {
  const [url, setUrl] = useState(() => here.get(id) ?? null);
  useEffect(() => {
    if (!place.current || !isTauri()) return;
    let still = true;
    const seeing = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seeing.disconnect();
      loadPicture(id)
        .then((url) => still && setUrl(url))
        .catch(console.error);
    });
    seeing.observe(place.current);
    return () => {
      still = false;
      seeing.disconnect();
    };
  }, [id, place]);
  return url;
}

/** The copies whose files are gone, looked for whenever the tab shows or the copies change. */
export function useMissing(copies: readonly Copy[]): [ReadonlySet<number>, () => void] {
  const [missing, setMissing] = useState<ReadonlySet<number>>(new Set());
  const look = useCallback(() => {
    if (isTauri()) invoke<number[]>("missing_copies").then((ids) => setMissing(new Set(ids))).catch(console.error);
  }, []);
  const some = copies.some(({ paths }) => paths.length);
  useEffect(() => {
    if (some) look();
  }, [copies, some, look]);
  return [missing, look];
}

/** The pages of a copied PDF file; `null` for anything else. */
export function usePages(id: number): number | null {
  const [pages, setPages] = useState<number | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    let here = true;
    invoke<number | null>("copy_pages", { id })
      .then((count) => here && setPages(count))
      .catch(console.error);
    return () => void (here = false);
  }, [id]);
  return pages;
}
