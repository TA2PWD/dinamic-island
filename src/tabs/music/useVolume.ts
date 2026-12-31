import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import type { VolumeChange } from "../../music/state.ts";
import { turnVolume } from "../../music/store.ts";
import { joined } from "./views.ts";

const STEP = 5;
const TOLD_MS = 1200;

export interface Loudness {
  /** In percent; `null` until it is asked for, and for a player without a sound. */
  level: number | null;
  /** The same for a moment after a change, to say it in words. */
  told: number | null;
  /** The last change came from the user, and is not the first that is known: the line glides to it. */
  glides: boolean;
  change: (change: VolumeChange) => void;
  /** Asks how loud it is now: it can be changed elsewhere too. */
  look: () => void;
}

/** The volume of the player, which the wheel over `area` turns. */
export function useVolume(area: RefObject<HTMLElement | null>, on: boolean): Loudness {
  const [level, setLevel] = useState<number | null>(null);
  const [isTold, setTold] = useState(false);
  const [glides, setGlides] = useState(false);
  const known = useRef<number | null>(null);
  const waiting = useRef<VolumeChange | null>(null);
  const busy = useRef(false);
  const hide = useRef(0);
  useEffect(() => () => clearTimeout(hide.current), []);

  const show = useCallback((now: number | null, isTurned: boolean) => {
    setGlides(isTurned && known.current !== null);
    known.current = now;
    setLevel(now);
  }, []);

  // One request at a time; what is changed meanwhile goes in one.
  const change = useCallback(async (next: VolumeChange) => {
    waiting.current = joined(waiting.current, next);
    if ("to" in next) show(next.to, true);
    if (busy.current) return;
    busy.current = true;
    try {
      while (waiting.current) {
        const asked = waiting.current;
        waiting.current = null;
        const now = await turnVolume(asked);
        if (waiting.current) continue;
        show(now, true);
        if (now !== null) setTold(true);
      }
    } catch (error) {
      console.error(error);
    }
    busy.current = false;
    clearTimeout(hide.current);
    hide.current = window.setTimeout(() => setTold(false), TOLD_MS);
  }, [show]);

  const look = useCallback(() => {
    if (busy.current) return;
    turnVolume({ by: 0 })
      .then((now) => busy.current || show(now, false))
      .catch(console.error);
  }, [show]);

  const turn = useEffectEvent((event: WheelEvent) => {
    if (on && event.deltaY) void change({ by: event.deltaY < 0 ? STEP : -STEP });
  });
  useEffect(() => {
    const element = area.current;
    const listener = (event: WheelEvent) => turn(event);
    element?.addEventListener("wheel", listener, { passive: true });
    return () => element?.removeEventListener("wheel", listener);
  }, [area]);
  return { level, told: isTold ? level : null, glides, change, look };
}
