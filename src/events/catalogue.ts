/** Every event the island can show, and the rules of each ("Kapalı ada" in Figma). */

export type IslandEvent =
  | { kind: "offline" | "online" }
  | { kind: "battery-low" | "charging"; percent: number }
  | { kind: "caps-lock" | "num-lock"; on: boolean }
  /** Made by the queue: what came while the island could not show it. */
  | { kind: "missed"; count: number };

/** Keeps the charge in the notch right between two events; no capsule of its own. */
export type Incoming = IslandEvent | { kind: "battery-level"; percent: number };

export type Kind = IslandEvent["kind"];

interface Rule {
  seconds: number;
  /** The answer to something the user just did: shown at once, never queued. */
  instant?: true;
  /** Goes to the missed list when it cannot be shown. */
  kept?: true;
  /** What this event puts an end to. */
  ends?: Kind;
}

export const RULES: Record<Kind, Rule> = {
  offline: { seconds: 3, kept: true },
  online: { seconds: 3, ends: "offline" },
  "battery-low": { seconds: 5, kept: true },
  charging: { seconds: 3, instant: true, ends: "battery-low" },
  "caps-lock": { seconds: 1, instant: true },
  "num-lock": { seconds: 1, instant: true },
  missed: { seconds: 8 },
};

/** The same as `CRITICAL_BATTERY` in src-tauri/src/signals.rs. */
export const CRITICAL_BATTERY = 10;

/** Shown in quiet hours too. */
export function isImportant(event: IslandEvent): boolean {
  return event.kind === "offline" || (event.kind === "battery-low" && event.percent <= CRITICAL_BATTERY);
}

/** Lower goes first. */
export function rank(event: IslandEvent): number {
  switch (event.kind) {
    case "offline":
      return 0;
    case "battery-low":
      return isImportant(event) ? 1 : 2;
    case "online":
      return 3;
    default:
      return 4;
  }
}
