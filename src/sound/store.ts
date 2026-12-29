import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { rustState } from "../rustState.ts";
import { NONE, type Action, type Sound } from "./state.ts";

/** The devices of sound, the microphone and the volume of every app. */
export const { use: useSound, usePart: usePartOfSound, start: startSound, act } = rustState<Sound, Action>("sound", NONE);

/** Follows how loud the microphone is while it is tried, from 0 to 1, many times a second. Gives the end of it. */
export function followLevel(heard: (level: number) => void): () => void {
  if (!isTauri()) {
    // To try it by hand: dispatchEvent(new CustomEvent("sound-level", { detail: 0.3 }))
    const listener = (event: Event) => heard((event as CustomEvent<number>).detail);
    if (import.meta.env.DEV) window.addEventListener("sound-level", listener);
    return () => window.removeEventListener("sound-level", listener);
  }
  const listening = listen<number>("island://sound-level", (event) => heard(event.payload));
  return () => void listening.then((stop) => stop()).catch(console.error);
}
