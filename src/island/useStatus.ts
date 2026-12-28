import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useState } from "react";
import { mark } from "../trace.ts";
import type { Part, Presence } from "./shape.ts";

/** The same as `Status` in src-tauri/src/lib.rs. */
export interface Status {
  presence: Presence;
  pointer: Part | null;
  /** Typing goes to the island. */
  keyboard: boolean;
  /** Muted from the tray: only important events show. */
  muted: boolean;
}

const AT_REST: Status = { presence: "normal", pointer: null, keyboard: false, muted: false };

/** How the island shows at the start, so that its first drawing already has the right shape. */
export async function loadStatus(): Promise<Status> {
  if (!isTauri()) return AT_REST;
  try {
    return await invoke<Status>("status");
  } catch (error) {
    console.error(error);
    return AT_REST;
  }
}

/** Follows the Rust side; in a plain browser (`npm run dev`) the page itself stands in for it. */
export function useStatus(start: Status): [Status, (part: Partial<Status>) => void] {
  const [status, setStatus] = useState(start);

  useEffect(() => {
    if (!isTauri()) return;
    let ended = false;
    const listening = listen<Status>("island://status", (event) => {
      mark("status", `${event.payload.pointer} ${event.payload.keyboard}`);
      setStatus(event.payload);
    });
    // Asked for again once listening, so no change since the start is missed.
    listening
      .then(() => invoke<Status>("status"))
      .then((first) => !ended && setStatus(first))
      .catch(console.error);
    return () => {
      ended = true;
      listening.then((stop) => stop()).catch(console.error);
    };
  }, []);

  useEffect(() => {
    if (isTauri()) return;
    const shortcut = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.altKey && event.code === "Space") setStatus((s) => ({ ...s, keyboard: !s.keyboard }));
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  const stand = useCallback((part: Partial<Status>) => {
    if (!isTauri()) setStatus((s) => ({ ...s, ...part }));
  }, []);
  return [status, stand];
}
