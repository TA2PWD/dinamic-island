import { createContext, use } from "react";

/** Whether a change takes its place without moving (`useJustShown`); everything in the tab asks. */
export const Quiet = createContext<() => boolean>(() => true);

export const useQuiet = () => use(Quiet);
