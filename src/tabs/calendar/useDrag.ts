import { useRef, useState, type PointerEvent } from "react";
import { dayOf, type Entry } from "../../calendar/state.ts";

/** Moving less than this is a click. */
const START_PX = 5;

export interface Drag {
  entry: Entry;
  /** Where the pointer is in the tab. */
  x: number;
  y: number;
  /** The day of the month under it. */
  day: string | null;
}

/**
 * Takes an event by its row and lets it go on a day of the month (`data-day`). With pointer events: Tauri keeps the
 * browser's own dragging for files.
 */
export function useDrag(onDrop: (entry: Entry, day: Date) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  /** The click that comes after letting go is not one. */
  const moved = useRef(false);

  const handlers = (entry: Entry) => ({
    onPointerDown: (event: PointerEvent) => {
      moved.current = false;
      if (event.button === 0) from.current = { x: event.clientX, y: event.clientY };
    },
    onPointerMove: (event: PointerEvent) => {
      const start = from.current;
      if (!start || !entry.editable) return;
      if (!moved.current) {
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < START_PX) return;
        moved.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      const tab = event.currentTarget.closest(".calendar")!.getBoundingClientRect();
      const under = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-day]");
      setDrag({ entry, x: event.clientX - tab.left, y: event.clientY - tab.top, day: under?.dataset.day ?? null });
    },
    onPointerUp: () => {
      from.current = null;
      if (drag?.day) onDrop(drag.entry, dayOf(drag.day));
      setDrag(null);
    },
    onPointerCancel: () => {
      from.current = null;
      setDrag(null);
    },
  });
  return { drag, handlers, wasDragged: () => moved.current };
}

export type DragHandlers = ReturnType<typeof useDrag>["handlers"];
