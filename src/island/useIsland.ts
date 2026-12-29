import { invoke, isTauri } from "@tauri-apps/api/core";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { CLOSE_DELAY_MS } from "../assets/theme/island.ts";
import { useClaude } from "../claude/store.ts";
import type { IslandEvent } from "../events/catalogue.ts";
import { hasButtons } from "../events/describe.ts";
import type { EventState, Mode } from "../events/queue.ts";
import { useEvents } from "../events/useEvents.ts";
import { useNotes } from "../notes/store.ts";
import { isListening } from "../sound/state.ts";
import { usePartOfSound } from "../sound/store.ts";
import { isQuiet, type Settings } from "../settings.ts";
import { isFocusing } from "../timers/state.ts";
import { useTimers } from "../timers/store.ts";
import { regionsFor, shapeFor, type Part, type Shape, type Side, type Widths } from "./shape.ts";
import { useStatus, type Status } from "./useStatus.ts";

interface IslandState {
  shape: Shape;
  /** What stands beside the island. */
  side: Side | null;
  events: EventState;
  clearMissed: () => void;
  /** Opens the island at once, from a press on a capsule. */
  openNow: () => void;
  /** Something on the capsule was answered: it leaves, and the island does not open under the pointer still resting there. */
  onAnswer: () => void;
  onPointer: (part: Part | null) => void;
  keyboard: boolean;
  /** For text fields; giving it back closes the island. Always the same function. */
  takeKeyboard: (take: boolean) => void;
}

/** `onOpenFrom` is told of the event whose capsule the resting pointer opens, just before the island opens. */
export function useIsland(settings: Settings, start: Status, now: Date, widths: Widths, onOpenFrom: (event: IslandEvent) => void): IslandState {
  const [status, setStatus] = useStatus(start);
  const { presence, pointer } = status;
  /**
   * The keyboard is being given back. The island closes at once, without waiting for the Rust side:
   * giving the focus back delays its status by about 8 ms (docs/planning/performance.md).
   */
  const [releasing, setReleasing] = useState(false);
  if (releasing && !status.keyboard) setReleasing(false);
  const keyboard = status.keyboard && !releasing;
  /** Opened by the pointer: it rested on the island or on a capsule without buttons, or pressed a capsule. */
  const [byPointer, setByPointer] = useState(false);
  // The side island opens nothing by resting on it, but the open island does not close on the way to it.
  const onIsland = pointer === "island" || (pointer === "side" && byPointer);
  /** Closed with the keyboard under a resting pointer: stays closed until the pointer has left. */
  const [dismissed, setDismissed] = useState(false);
  const open = presence !== "hidden" && (keyboard || byPointer);

  // Whatever the pointer did before, giving the keyboard back closes the island at once.
  useEffect(() => {
    if (keyboard || presence === "hidden") setByPointer(false);
    if (keyboard) setDismissed(true);
    else if (!onIsland) setDismissed(false);
  }, [keyboard, presence, onIsland]);

  const { timers } = useTimers();
  const { notes } = useNotes();
  const { requests } = useClaude();
  let mode: Mode = status.muted || isQuiet(settings.quiet, now, isFocusing(timers)) ? "quiet" : "show";
  if (open) mode = "open";
  if (presence === "hidden") mode = "hidden";
  const [events, clearMissed, answered] = useEvents(mode, onIsland, settings.eventsOff, timers, notes, requests);

  const shape = shapeFor(presence, open, events.current !== null);
  const told = shape === "capsule" ? events.current?.event : undefined;
  // Resting on a capsule holds it. One with buttons waits for a press, so that they can be reached.
  const opening = onIsland && !dismissed && !(told && hasButtons(told));
  const rested = useEffectEvent(() => {
    if (opening && told) onOpenFrom(told);
    setByPointer(opening);
  });

  useEffect(() => {
    if (keyboard || presence === "hidden") return;
    const timer = setTimeout(() => rested(), opening ? settings.openDelayMs : CLOSE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [presence, opening, keyboard, settings.openDelayMs]);

  // The capsule that says so shows the same icon.
  const listening = usePartOfSound(isListening);
  const side = listening && told?.kind !== "microphone-on" ? "one" : null;
  // As text, so that a width that the shape on show does not have is not sent.
  const regions = JSON.stringify(regionsFor(shape, widths, side));
  useEffect(() => {
    if (isTauri()) invoke("set_regions", { regions: JSON.parse(regions) }).catch(console.error);
  }, [regions]);

  const takeKeyboard = useCallback(
    (take: boolean) => {
      if (!isTauri()) {
        setStatus({ keyboard: take });
        return;
      }
      setReleasing(!take);
      invoke("take_keyboard", { take }).catch(console.error);
    },
    [setStatus],
  );

  return {
    shape,
    side,
    events,
    clearMissed,
    openNow: () => setByPointer(true),
    onAnswer: useCallback(() => {
      setDismissed(true);
      answered();
    }, [answered]),
    onPointer: (part) => setStatus({ pointer: part }),
    keyboard,
    takeKeyboard,
  };
}
