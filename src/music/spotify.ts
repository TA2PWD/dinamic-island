/** What only Spotify knows, as src-tauri/src/spotify.rs tells it. Pure. */

import type { ServiceState } from "./services.ts";

/** What the user registers; the Rust side copies the same one. */
export const REDIRECT = "http://127.0.0.1:8000/callback";

/** The same as `Spotify` in spotify.rs. */
export interface Spotify extends ServiceState {
  client: string;
  problem: "refused" | "service" | "forbidden" | null;
}

/** The same as `Action` in spotify.rs. */
export type SpotifyAction =
  | { do: "open-dashboard" | "copy-address" | "cancel" | "disconnect" | "read-playlists" }
  | { do: "connect"; client: string }
  | { do: "look"; title: string }
  | { do: "like"; on: boolean }
  | { do: "play"; id: string }
  | { do: "choose"; chosen: string[] };

export const NO_SPOTIFY: Spotify = {
  client: "",
  link: "off",
  account: null,
  problem: null,
  playlists: [],
  chosen: [],
  queue: [],
  from: null,
  song: null,
  liked: null,
};

/** Spotify writes a client ID as 32 hexadecimal digits. */
export const isClient = (text: string) => /^[0-9a-f]{32}$/i.test(text.trim());
