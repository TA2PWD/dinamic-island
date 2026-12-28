/** The line of the last minute on a card of the System tab, in CSS pixels. Numbers, because it is drawn by them. */
export const LOAD_LINE = { width: 113, height: 60, dot: 4.5 } as const;

/** The line moves on without a stop, this much behind the clock: the next load, which comes every second, is then there already. In milliseconds. */
export const LOAD_BEHIND = 1_150;

/** Only so many times a second: it moves two pixels in a second, and a tab that shows the load must not be one. */
export const LOAD_FRAME_MS = 50;
