/** What the Settings tab will list: every event that can be turned off by itself, by group, and the ways it can go. */

import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Settings } from "../settings.ts";
import { GROUP_OF, RULES, type Switch } from "./catalogue.ts";

/** `missed`: no capsule, only a row in the missed list. The same as `Way` in src-tauri/src/settings.rs. */
export type Way = "show" | "missed" | "off";

export const switchesOf = (group: string): Switch[] => (Object.keys(GROUP_OF) as Switch[]).filter((name) => GROUP_OF[name] === group);

/** What is never kept cannot go to the missed list, and a trace has no event to put there. */
export const waysOf = (name: Switch): Way[] => (name in RULES && RULES[name as keyof typeof RULES].kept ? ["show", "missed", "off"] : ["show", "off"]);

export function wayOf(name: Switch, { eventsOff, eventsOnlyMissed }: Pick<Settings, "eventsOff" | "eventsOnlyMissed">): Way {
  if (eventsOff.includes(name)) return "off";
  return eventsOnlyMissed.includes(name) ? "missed" : "show";
}

/** The change comes back in the settings. */
export function turnEvent(kind: Switch, way: Way): void {
  if (isTauri()) invoke("turn_event", { kind, way }).catch(console.error);
  else console.info("turn_event", kind, way);
}
