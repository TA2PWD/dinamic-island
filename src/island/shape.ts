/** The island's states and sizes, in CSS pixels. The sizes come from the theme. */

import { ISLAND, START_WIDTH } from "../assets/theme/island.ts";

export type Presence = "hidden" | "slim" | "normal";
export type Shape = "slim" | "idle" | "capsule" | "open";
/** The island itself, or the small one beside it for the microphone and camera. */
export type Part = "island" | "side";
/** What the side island shows: one of the two icons, or both. */
export type Side = "one" | "both";

/** A part's box. `x` is its left edge, counted from the middle of the window. */
export interface Region {
  part: Part;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How far a shoulder reaches past the side of an island. */
export const SHOULDER = ISLAND.shoulder;

/**
 * Sizes without the curved shoulders, which are only drawn beside them. The closed
 * island and the capsule are as wide as their contents; their width here is used until
 * it is measured.
 */
export const SIZES: Record<Shape, { width: number; height: number; radius: number }> = {
  slim: { width: ISLAND.line.width, height: ISLAND.line.height, radius: Math.ceil(ISLAND.line.height / 2) },
  idle: { width: START_WIDTH.notch, height: ISLAND.notch.height, radius: ISLAND.notch.radius },
  capsule: { width: START_WIDTH.capsule, height: ISLAND.capsule.height, radius: ISLAND.capsule.radius },
  open: { width: ISLAND.panel.width, height: ISLAND.panel.height, radius: ISLAND.panel.radius },
};

/** The capsule hangs this far below the edge of the screen. */
export const CAPSULE_TOP = ISLAND.capsule.topOffset;

const SIDE = ISLAND.side;
const SIDE_WIDTH: Record<Side, number> = { one: SIDE.width, both: SIDE.widthBoth };
const SIDE_LINE = { width: SIDE.lineWidth, height: ISLAND.line.height };

export function shapeFor(presence: Presence, open: boolean, capsule: boolean): Shape {
  if (open) return "open";
  if (capsule) return "capsule";
  return presence === "slim" ? "slim" : "idle";
}

/** The measured widths of the two shapes that follow their contents. */
export interface Widths {
  idle: number;
  capsule: number;
}

export function sizeOf(shape: Shape, widths: Widths) {
  return shape === "idle" || shape === "capsule" ? { ...SIZES[shape], width: widths[shape] } : SIZES[shape];
}

/** The box of the side island beside the island in this shape. */
export function sideOf(shape: Shape, widths: Widths, side: Side): Region {
  const { width, height } = sizeOf(shape, widths);
  const capsule = shape === "capsule";
  const gap = { slim: SIDE.notchGap, idle: SIDE.notchGap, capsule: SIDE.capsuleGap, open: SIDE.panelGap }[shape];
  const box = shape === "slim" ? SIDE_LINE : { width: SIDE_WIDTH[side], height: capsule ? height : ISLAND.notch.height };
  return { part: "side", x: width / 2 + gap, y: capsule ? CAPSULE_TOP : 0, ...box };
}

/** Where the side island hides behind the island before it splits off: at its right end. */
export const insideOf = (shape: Shape, widths: Widths, side: Side): number => sizeOf(shape, widths).width / 2 - sideOf(shape, widths, side).width;

/** The parts that take the pointer; everywhere else belongs to the app below. */
export function regionsFor(shape: Shape, widths: Widths, side: Side | null): Region[] {
  const { width, height } = sizeOf(shape, widths);
  const island: Region = { part: "island", x: -width / 2, y: shape === "capsule" ? CAPSULE_TOP : 0, width, height };
  return side ? [island, sideOf(shape, widths, side)] : [island];
}
