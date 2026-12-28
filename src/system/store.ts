import { rustState } from "../rustState.ts";
import { NONE, type Action, type System } from "./state.ts";

/** The computer's load, its apps and its disk. They change every second while the tab is seen. */
export const { use: useSystem, usePart: usePartOfSystem, start: startSystem, act } = rustState<System, Action>("system", NONE);
