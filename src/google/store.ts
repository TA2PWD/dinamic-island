import { rustState } from "../rustState.ts";
import { NO_GOOGLE, type Google, type GoogleAction } from "./state.ts";

/** The connected accounts, for every tab that needs Google. */
export const { use: useGoogle, start: startGoogle, act: askGoogle } = rustState<Google, GoogleAction>("google", NO_GOOGLE);
