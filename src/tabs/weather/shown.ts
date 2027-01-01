import { createContext } from "react";

/** What everything in the tab asks: `isQuiet`, whether a change takes its place without moving (`useJustShown`), and the unit the temperatures are shown in. */
export const Shown = createContext<{ isQuiet: () => boolean; fahrenheit: boolean }>({ isQuiet: () => true, fahrenheit: false });
