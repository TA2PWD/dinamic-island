/** What the Rust side tells the Search tab; the same shapes as in src-tauri/src/search.rs. */

import type { Power } from "./commands.ts";

/** How much one euro is in other money. */
export interface Rates {
  /** Such as "2026-12-30". */
  date: string;
  rates: Record<string, number>;
}

export interface App {
  id: string;
  name: string;
  /** It can be run as administrator. */
  admin: boolean;
  /** When the island opened it last. */
  last: number | null;
}

export interface Item {
  path: string;
  name: string;
  folder: boolean;
  /** The folder it is in, as Windows calls it. */
  within: string;
}

export interface Search {
  /** Those of the empty screen. */
  apps: App[];
  /** Opened last. */
  recent: Item[];
  /** How many files are read, while the disk is read for the first time. */
  reading: number | null;
  rates: Rates | null;
}

export const EMPTY: Search = { apps: [], recent: [], reading: null, rates: null };

/** How well something fits what was typed; 0 is the best. See `rankOf`. */
export type Rank = 0 | 1 | 2 | 3;

export interface FoundApp extends App {
  rank: Rank;
  /** How often the island opened it. */
  opens: number;
}

export interface FoundFile extends Item {
  rank: Rank;
  opens: number;
  /** In milliseconds since the Unix epoch. */
  changed: number;
  bytes: number;
  /** Of a folder: how much is in it. */
  count: number | null;
}

export interface Results {
  apps: FoundApp[];
  files: FoundFile[];
}

export const NOTHING: Results = { apps: [], files: [] };

export type Which = "all" | "apps" | "files";

export type SearchAction =
  | { do: "look" | "rates" }
  | { do: "open-app" | "run-as-administrator"; id: string }
  | { do: "open" | "show-in-folder"; path: string }
  | { do: "brightness"; percent: number }
  | { do: "power"; what: Power }
  | { do: "setting"; page: string }
  | { do: "web"; text: string };
