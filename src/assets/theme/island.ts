/**
 * The island's own sizes, in CSS pixels, from the Figma "Size" collection (`size/notch/`,
 * `size/capsule/`, `size/line/`, `size/side/`, `size/panel/`, `size/tab/`, `size/tip/`), and the
 * timings the code needs as numbers. They are numbers because the island's rules and their tests use them;
 * `islandVariables` gives the same values to the style sheets, under their Figma names.
 *
 * The window must have room for the largest: `FRAME_CSS` in src-tauri/src/geometry.rs.
 */
export const ISLAND = {
  notch: { height: 32, radius: 16, padding: 14, statusGap: 10, ring: 16 },
  capsule: {
    height: 36,
    radius: 18,
    topOffset: 8,
    paddingStart: 4,
    paddingEnd: 16,
    paddingEndAction: 6,
    medallion: 28,
    buttonHeight: 24,
    buttonPadding: 10,
  },
  line: { width: 120, height: 5 },
  side: { width: 36, widthBoth: 52, notchGap: 30, capsuleGap: 8, lineWidth: 20 },
  panel: { width: 640, height: 300, radius: 28, padding: 16, contentHeight: 224 },
  tab: { button: 36, barGap: 10 },
  tip: { paddingX: 10, paddingY: 5, offset: 7 },
  /** How far a shoulder reaches past the side of an island (the `parça/omuz` parts in Figma). */
  shoulder: 12,
} as const;

/**
 * The closed island and the capsule are as wide as their contents. These widths are used
 * until they are measured: for "20:09 Pzt 21 Ara" and for the widest capsule in the design.
 */
export const START_WIDTH = { notch: 135, capsule: 334 } as const;

/** How long the pointer may be away before the open island closes. */
export const CLOSE_DELAY_MS = 350;

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** `ISLAND` as CSS variables: `notch.height` is `--size-notch-height: 32px`. */
export function islandVariables(): Record<string, string> {
  const variables: Record<string, string> = {};
  for (const [group, value] of Object.entries(ISLAND)) {
    if (typeof value === "number") variables[`--size-${group}`] = `${value}px`;
    else for (const [name, px] of Object.entries(value)) variables[`--size-${group}-${kebab(name)}`] = `${px}px`;
  }
  return variables;
}
