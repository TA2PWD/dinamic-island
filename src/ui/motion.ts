/** The user wants no motion; base.css sees to the style sheets, and this to what the code moves. */
export const isStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A curve of motion.css, for what the code moves. */
export const curve = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** From 0 to 1 and back in `period`, softly at both ends. */
export const wave = (time: number, period: number) => (1 - Math.cos((2 * Math.PI * time) / period)) / 2;
