import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { CLOSE_DELAY_MS, OPEN_DELAY_MS, SIZES, shapeFor, type Presence, type Shape } from "./shape.ts";

interface Status {
  presence: Presence;
  pointer: boolean;
}

/** Follows the Rust side; in a plain browser (`npm run dev`) the page's own pointer stands in for it. */
function useStatus(): [Status, (pointer: boolean) => void] {
  const [status, setStatus] = useState<Status>({ presence: "normal", pointer: false });

  useEffect(() => {
    if (!isTauri()) return;
    let ended = false;
    const listening = listen<Status>("island://status", (event) => setStatus(event.payload));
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

  return [status, (pointer) => !isTauri() && setStatus((s) => ({ ...s, pointer }))];
}

export function useIsland(): { shape: Shape; onPointer: (inside: boolean) => void } {
  const [{ presence, pointer }, onPointer] = useStatus();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (presence === "hidden") {
      setOpen(false);
      return;
    }
    const timer = setTimeout(() => setOpen(pointer), pointer ? OPEN_DELAY_MS : CLOSE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [presence, pointer]);

  const shape = shapeFor(presence, open);

  useEffect(() => {
    if (!isTauri()) return;
    const { width, height } = SIZES[shape];
    invoke("set_shape", { width, height }).catch(console.error);
  }, [shape]);

  return { shape, onPointer };
}
