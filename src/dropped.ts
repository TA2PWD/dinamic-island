/** What another app carries over the island: a file, a picture, a link or a text. */

import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useEffectEvent, useState } from "react";

/** The same as `FilesOver` in src-tauri/src/lib.rs; in the pixels of the window. */
type Told = { kind: "over" | "dropped"; x: number; y: number } | { kind: "gone" };

function follow(told: (over: Told) => void): () => void {
  if (!isTauri()) return () => {};
  const listening = listen<Told>("island://files", ({ payload }) => told(payload));
  return () => void listening.then((stop) => stop()).catch(console.error);
}

/** Calls `came` when something that can be dropped is carried over the island. */
export function useComing(came: () => void) {
  const onCome = useEffectEvent(came);
  useEffect(() => {
    let here = false;
    return follow(({ kind }) => {
      if (kind === "over" && !here) onCome();
      here = kind === "over";
    });
  }, []);
}

/** The element under what is carried over the island, and `dropped` when it is let go there. */
export function useOver(dropped: (on: Element | null) => void): Element | null {
  const [over, setOver] = useState<Element | null>(null);
  const onDrop = useEffectEvent(dropped);
  useEffect(() => {
    const stop = follow((told) => {
      const on = told.kind === "gone" ? null : document.elementFromPoint(told.x / devicePixelRatio, told.y / devicePixelRatio);
      setOver(told.kind === "over" ? on : null);
      if (told.kind === "dropped") onDrop(on);
    });
    return () => {
      stop();
      setOver(null);
    };
  }, []);
  return over;
}
