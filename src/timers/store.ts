import { rustState } from "../rustState.ts";
import { NONE, type Action, type Timers } from "./state.ts";

/** The timers, renewed whenever one is set or changed. */
export const { use: useTimers, start: startTimers, act } = rustState<Timers, Action>("timers", NONE);
