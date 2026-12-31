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
  /** Let go: it goes into the day, or back to its row. */
  end: "day" | "back" | null;
}

/**
 * Takes an event by its row and lets it go on a day of the month (`data-day`). With pointer events: Tauri keeps the
 * browser's own dragging for files. `onDrop` tells whether the event goes there. The one that is let go stays until `stop`.
 */
export function useDrag(onDrop: (entry: Entry, day: Date) => boolean) {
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
      setDrag({ entry, x: event.clientX - tab.left, y: event.clientY - tab.top, day: under?.dataset.day ?? null, end: null });
    },
    onPointerUp: () => {
      from.current = null;
      if (!drag || drag.end) return;
      const goes = drag.day !== null && onDrop(drag.entry, dayOf(drag.day));
      setDrag({ ...drag, end: goes ? "day" : "back" });
    },
    onPointerCancel: () => {
      from.current = null;
      if (drag) setDrag({ ...drag, end: "back" });
    },
  });
  return { drag, handlers, wasDragged: () => moved.current, stop: () => setDrag(null) };
}
