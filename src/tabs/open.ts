import { createContext, useContext } from "react";

/** Shows another tab, by its id. `OpenIsland` gives it. */
export const OpenTab = createContext<(id: string) => void>(() => {});

/** For a tab that leads to another one, such as the cards of the home page. */
export const useOpenTab = () => useContext(OpenTab);
