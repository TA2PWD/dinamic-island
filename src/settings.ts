import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createContext, useContext, useEffect, useState } from "react";

/** Kept by the Rust side in `settings.json`; the same shape as in src-tauri/src/settings.rs. */
export interface Settings {
  /** A language's code, like "tr"; "system" for the language of Windows. */
  language: string;
  /** How long the pointer rests on the closed island before it opens. */
  openDelayMs: number;
  /** What the island turns into over a maximised window. */
  overMaximised: "line" | "notch" | "hidden";
  /** The date beside the time in the closed island. */
  showDate: boolean;
  /** "8:09 pm" instead of "20:09". */
  hour12: boolean;
  /** Only important events show between these times, e.g. "22:00" and "08:00". */
  quiet: {
    on: boolean;
    from: string;
    to: string;
    /** Also while a focus round runs, whether or not `on` is set. */
    whileFocusing: boolean;
  };
  /** The kinds of events that are turned off; see `Switch` in src/events/catalogue.ts. */
  eventsOff: string[];
  /** Those that make no capsule and only go to the missed list. */
  eventsOnlyMissed: string[];
  /** Followed by the Rust side, in every app. Written like "Ctrl+Alt+Space"; empty for none. */
  shortcuts: { open: string; clipboard: string; search: string; microphone: string };
  /** Followed by the Rust side: Windows starts the app when the user signs in. */
  startWithWindows: boolean;
}

const DEFAULTS: Settings = {
  language: "system",
  openDelayMs: 200,
  overMaximised: "line",
  showDate: true,
  hour12: false,
  quiet: { on: false, from: "22:00", to: "08:00", whileFocusing: true },
  eventsOff: [],
  eventsOnlyMissed: [],
  shortcuts: { open: "Ctrl+Alt+Space", clipboard: "Ctrl+Alt+P", search: "Ctrl+Alt+F", microphone: "Ctrl+Alt+M" },
  startWithWindows: true,
};

/** For the tabs, which are given no props. */
export const SettingsContext = createContext(DEFAULTS);
export const useSettings = () => useContext(SettingsContext);

export async function loadSettings(): Promise<Settings> {
  if (!isTauri()) return DEFAULTS;
  try {
    return await invoke<Settings>("settings");
  } catch (error) {
    console.error(error);
    return DEFAULTS;
  }
}

/** The settings as they are now: the Rust side tells when the file has changed. */
export function useLiveSettings(first: Settings): Settings {
  const [settings, setSettings] = useState(first);
  useEffect(() => {
    if (!isTauri()) return;
    let ended = false;
    const listening = listen<Settings>("island://settings", (event) => setSettings(event.payload));
    // Asked for again once listening, so no change since the start is missed.
    listening
      .then(() => invoke<Settings>("settings"))
      .then((now) => {
        if (!ended) setSettings(now);
      })
      .catch(console.error);
    return () => {
      ended = true;
      listening.then((stop) => stop()).catch(console.error);
    };
  }, []);
  return settings;
}

/** The display language of Windows, like "tr-TR". In a plain browser, the browser's own. */
export async function loadWindowsLanguage(): Promise<string> {
  if (!isTauri()) return navigator.language;
  try {
    return (await invoke<string | null>("windows_language")) ?? navigator.language;
  } catch (error) {
    console.error(error);
    return navigator.language;
  }
}

/** "22:30" as minutes after midnight. */
function minutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Whether the island keeps quiet during a focus round: the one setting that a tab turns, since it is about that tab. */
export function quietWhileFocusing(on: boolean): void {
  if (isTauri()) invoke("quiet_while_focusing", { on }).catch(console.error);
  else console.info("quiet_while_focusing", on);
}

export function isQuiet({ on, from, to, whileFocusing }: Settings["quiet"], now: Date, focusing: boolean): boolean {
  if (focusing && whileFocusing) return true;
  if (!on) return false;
  const [start, end, at] = [minutes(from), minutes(to), now.getHours() * 60 + now.getMinutes()];
  // Past midnight, the quiet time is what lies outside "to" and "from".
  return start <= end ? at >= start && at < end : at >= start || at < end;
}
