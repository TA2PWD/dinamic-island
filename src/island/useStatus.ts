import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { mark } from "../trace.ts";
import type { Part, Presence } from "./shape.ts";

/** The same as `Status` in src-tauri/src/lib.rs. */
interface Status {
  presence: Presence;
  pointer: Part | null;
  /** Typing goes to the island. */
  keyboard: boolean;
}

/** Follows the Rust side; in a plain browser (`npm run dev`) the page itself stands in for it. */
export function useStatus(): [Status, (part: Partial<Status>) => void] {
  const [status, setStatus] = useState<Status>({ presence: "normal", pointer: null, keyboard: false });

  useEffect(() => {
    if (!isTauri()) return;
    let ended = false;
    const listening = listen<Status>("island://status", (event) => {
      mark("status", `${event.payload.pointer} ${event.payload.keyboard}`);
      setStatus(event.payload);
    });
    // Asked for once listening, so no change falls in between.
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

  return [status, (part) => !isTauri() && setStatus((s) => ({ ...s, ...part }))];
}
