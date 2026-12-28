import { invoke, isTauri } from "@tauri-apps/api/core";
import { rustState } from "../rustState.ts";
import type { Loss } from "./losses.ts";

/** The same as `Told` in src-tauri/src/tray.rs. */
export interface Tray {
  /** Muted until then, as the time is said after "until"; null when it is not. */
  mutedUntil: string | null;
  hidden: boolean;
  /** The island's page does not answer, and refreshing it did not help. */
  stuck: boolean;
  /** Null in a copy that is not installed: Windows does not start that one. */
  startsWithWindows: boolean | null;
}

/** The names of `ACTIONS` in src-tauri/src/tray.rs. */
export type Action = "open" | "halfHour" | "hour" | "tomorrow" | "unmute" | "hide" | "startWithWindows" | "refresh" | "restart" | "quit" | "restartAnyway" | "quitAnyway";

export const {
  use: useTray,
  start: startTray,
  act,
} = rustState<Tray, Action>("tray", { mutedUntil: null, hidden: false, stuck: false, startsWithWindows: null });

/** The same as `Shown` in src-tauri/src/menu.rs. */
export interface Opening {
  /** Counts the times the menu opened; null while it is closed. */
  opening: number | null;
  /** Drawn before its window shows, then open, and closing until the window hides. */
  phase: "drawing" | "open" | "closing";
  /** Under the icon instead of above it. */
  below: boolean;
  /** How far from its left side the icon is, in pixels: the menu grows out of there. */
  from: number;
  /** The width and height of the picture of what is behind it. */
  behind: [width: number, height: number];
  /** A row that closes the app was pressed, and this is lost by it: the menu asks first. */
  asking: { restart: boolean; losses: Loss[] } | null;
}

export const { use: useOpening, start: startOpening } = rustState<Opening, never>("menu", {
  opening: null,
  phase: "drawing",
  below: false,
  from: 0,
  behind: [0, 0],
  asking: null,
});

export function closeMenu() {
  if (isTauri()) invoke("close_menu").catch(console.error);
  else console.info("close");
}

/** The window shows once the menu is drawn. */
export function tellDrawn(opening: number) {
  if (isTauri()) invoke("menu_drawn", { opening }).catch(console.error);
}

/** What the screen shows behind the menu, small and coarse. Null when it could not be had. */
export async function loadBehind([width, height]: [number, number]): Promise<ImageData | null> {
  if (!isTauri()) return null;
  try {
    const pixels = new Uint8ClampedArray(await invoke<ArrayBuffer>("menu_behind"));
    return pixels.length === width * height * 4 ? new ImageData(pixels, width, height) : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}
