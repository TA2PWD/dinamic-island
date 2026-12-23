import { invoke, isTauri } from "@tauri-apps/api/core";

/** Kept by the Rust side in `settings.json`; the same shape as in src-tauri/src/settings.rs. */
export interface Settings {
  /** How long the pointer rests on the closed island before it opens. */
  openDelayMs: number;
  /** What the island turns into over a maximised window. */
  overMaximised: "line" | "notch" | "hidden";
  /** The date beside the time in the closed island. */
  showDate: boolean;
  /** Only important events show between these times, e.g. "22:00" and "08:00". */
  quiet: { on: boolean; from: string; to: string };
  /** The kinds of events that are turned off. */
  eventsOff: string[];
  /** Followed by the Rust side, in every app. Written like "Ctrl+Alt+Space"; empty for none. */
  shortcuts: { open: string };
}

const DEFAULTS: Settings = {
  openDelayMs: 200,
  overMaximised: "line",
  showDate: true,
  quiet: { on: false, from: "22:00", to: "08:00" },
  eventsOff: [],
  shortcuts: { open: "Ctrl+Alt+Space" },
};

export async function loadSettings(): Promise<Settings> {
  if (!isTauri()) return DEFAULTS;
  try {
    return await invoke<Settings>("settings");
  } catch (error) {
    console.error(error);
    return DEFAULTS;
  }
}

/** "22:30" as minutes after midnight. */
function minutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function isQuiet({ on, from, to }: Settings["quiet"], now: Date): boolean {
  if (!on) return false;
  const [start, end, at] = [minutes(from), minutes(to), now.getHours() * 60 + now.getMinutes()];
  // Past midnight, the quiet time is what lies outside "to" and "from".
  return start <= end ? at >= start && at < end : at >= start || at < end;
}
