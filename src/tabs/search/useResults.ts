import { useEffect, useState } from "react";
import type { Filter } from "../../search/rank.ts";
import { NOTHING, type Results } from "../../search/state.ts";
import { find } from "../../search/store.ts";

/** What was looked for, and what of the computer fits it. */
export interface Settled {
  text: string;
  filter: Filter;
  results: Results;
}

const EMPTY: Settled = { text: "", filter: "all", results: NOTHING };

/** Asks for the apps and files again with every letter. The last answer stays until the next one is here, so that nothing flickers. */
export function useResults(text: string, filter: Filter, reading: number | null): Settled {
  const [settled, setSettled] = useState(EMPTY);
  useEffect(() => {
    let here = true;
    const settle = (results: Results) => here && setSettled({ text, filter, results });
    // The others are kept on this side.
    if (!text.trim() || (filter !== "all" && filter !== "app" && filter !== "file")) settle(NOTHING);
    else void find(text, filter === "all" ? "all" : filter === "app" ? "apps" : "files").then(settle);
    return () => void (here = false);
    // While the disk is read, more is found.
  }, [text, filter, reading]);
  return settled;
}
