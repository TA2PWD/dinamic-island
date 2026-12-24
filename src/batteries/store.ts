import { useEffect } from "react";
import { rustState } from "../rustState.ts";
import { NONE, type Action, type Batteries } from "./state.ts";

const { use, start, act } = rustState<Batteries, Action>("batteries", NONE);
export const startBatteries = start;

const READ_EVERY_MS = 60_000;

/** The batteries. Windows tells of the computer's; the devices are read while this can be seen. */
export function useBatteries(): Batteries {
  useEffect(() => {
    act({ do: "read" });
    const timer = setInterval(() => act({ do: "read" }), READ_EVERY_MS);
    return () => clearInterval(timer);
  }, []);
  return use();
}
