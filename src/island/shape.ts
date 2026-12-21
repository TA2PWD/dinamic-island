/** The island's states and sizes, in CSS pixels. */

export type Presence = "hidden" | "slim" | "normal";
export type Shape = "slim" | "idle" | "open";

/**
 * Sizes without the curved shoulders, which are only drawn beside them. The
 * window must have room for the largest: `FRAME_CSS` in src-tauri/src/geometry.rs.
 */
export const SIZES: Record<Shape, { width: number; height: number; radius: number }> = {
  slim: { width: 120, height: 5, radius: 3 },
  idle: { width: 135, height: 32, radius: 16 },
  open: { width: 560, height: 260, radius: 28 },
};

/** How long the pointer rests on the closed island before it opens. */
export const OPEN_DELAY_MS = 200;
/** How long the pointer may be away before the open island closes. */
export const CLOSE_DELAY_MS = 350;

export function shapeFor(presence: Presence, open: boolean): Shape {
  if (open) return "open";
  return presence === "slim" ? "slim" : "idle";
}
