import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useEffectEvent, useReducer } from "react";
import type { Request } from "../claude/state.ts";
import type { Note } from "../notes/state.ts";
import type { Timer } from "../timers/state.ts";
import type { Incoming } from "./catalogue.ts";
import { EMPTY, answer, changeMode, clearMissed, receive, release, settle, takeBack, tick, type Choices, type EventState, type Mode } from "./queue.ts";

type Action =
  | { do: "receive"; event: Incoming; now: number; choices: Choices }
  | { do: "take-back"; told: number; now: number }
  | { do: "mode"; mode: Mode; now: number }
  | { do: "timers"; timers: readonly Timer[]; notes: readonly Note[]; requests: readonly Request[]; now: number }
  | { do: "tick" | "release" | "answer"; now: number }
  | { do: "clear" };

function reduce(state: EventState, action: Action): EventState {
  switch (action.do) {
    case "receive":
      return receive(state, action.event, action.now, action.choices);
    case "take-back":
      return takeBack(state, action.told, action.now);
    case "mode":
      return changeMode(state, action.mode, action.now);
    case "timers":
      return settle(state, action.timers, action.notes, action.requests, action.now);
    case "tick":
      return tick(state, action.now);
    case "answer":
      return answer(state, action.now);
    case "release":
      return release(state, action.now);
    case "clear":
      return clearMissed(state);
  }
}

/** The event queue, fed by the Rust side. `held` stops the capsule's time while the pointer is on it. `choicesNow` is asked as each event comes. */
export function useEvents(
  mode: Mode,
  held: boolean,
  choicesNow: () => Choices,
  timers: readonly Timer[],
  notes: readonly Note[],
  requests: readonly Request[],
): [state: EventState, clearMissed: () => void, answered: () => void] {
  const [state, dispatch] = useReducer(reduce, EMPTY);

  useEffect(() => dispatch({ do: "mode", mode, now: Date.now() }), [mode]);

  useEffect(() => dispatch({ do: "timers", timers, notes, requests, now: Date.now() }), [timers, notes, requests]);

  const take = useEffectEvent((event: Incoming) => dispatch({ do: "receive", event, now: Date.now(), choices: choicesNow() }));
  useEffect(() => {
    // To try an event by hand: dispatchEvent(new CustomEvent("island", { detail: { kind: "offline" } }))
    const byHand = (e: Event) => take((e as CustomEvent<Incoming>).detail);
    if (import.meta.env.DEV) window.addEventListener("island", byHand);
    // Asked for once listening, so the first events are not lost.
    const listening = isTauri() ? listen<Incoming>("island://event", (e) => take(e.payload)) : null;
    const takingBack = isTauri() ? listen<number>("island://seen", (e) => dispatch({ do: "take-back", told: e.payload, now: Date.now() })) : null;
    listening?.then(() => invoke("announce")).catch(console.error);
    return () => {
      window.removeEventListener("island", byHand);
      listening?.then((stop) => stop()).catch(console.error);
      takingBack?.then((stop) => stop()).catch(console.error);
    };
  }, []);

  const until = state.current?.until;
  useEffect(() => {
    if (until === undefined || until === Infinity || held) return;
    const timer = setTimeout(() => dispatch({ do: "tick", now: Date.now() }), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until, held]);

  useEffect(() => {
    if (held) return () => dispatch({ do: "release", now: Date.now() });
  }, [held]);

  return [state, useCallback(() => dispatch({ do: "clear" }), []), useCallback(() => dispatch({ do: "answer", now: Date.now() }), [])];
}
