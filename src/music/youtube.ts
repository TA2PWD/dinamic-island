/** What the island's own player of YouTube Music tells (src-tauri/src/youtube.rs). Pure. */

import type { ServiceState } from "./services.ts";

/** The same as `YouTube` in youtube.rs. */
export interface YouTube extends ServiceState {
  /** The playlists could not be read. */
  problem: boolean;
  /** `opening`: something was asked for and does not play yet. `failed`: it did not start. */
  player: "closed" | "opening" | "open" | "failed";
  /** A song was left, and can go on where it was. */
  resumes: boolean;
  /** The picture of a song that does not play yet: it was asked for, or comes after an advertisement. */
  cover: string | null;
}

/** The same as `Action` in youtube.rs. */
export type YouTubeAction =
  | { do: "sign-in" | "cancel" | "sign-out" | "read-playlists" | "resume" }
  | { do: "play" | "jump"; id: string }
  | { do: "like"; on: boolean }
  | { do: "choose"; chosen: string[] };

export const NO_YOUTUBE: YouTube = {
  link: "off",
  account: null,
  problem: false,
  playlists: [],
  chosen: [],
  player: "closed",
  resumes: false,
  from: null,
  queue: [],
  song: null,
  liked: null,
  cover: null,
};
