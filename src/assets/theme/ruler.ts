/** The Timer tab's ruler (`Timer Ruler` in Figma), in CSS pixels. Numbers, because the ruler is drawn and dragged by them. */
export const RULER = {
  width: 590,
  height: 62,
  /** Between two lines, and between two rounds. */
  gap: 11.5,
  roundGap: 57.5,
  line: { width: 2, top: 26, height: 14 },
  /** Every fifth or sixth line, with a number under it. */
  long: { top: 21, height: 25 },
  /** The marker in the middle, over the time. */
  marker: { width: 5, top: 9, height: 35, radius: 2.5 },
  radius: 1,
  /** The baseline of the numbers. */
  label: 59,
  /** Towards the ends the lines fade: by this much per pixel, down to `faintest`. */
  fade: 0.0078,
  faintest: 0.15,
} as const;
