/** The batteries as the Rust side reads them, the same as in src-tauri/src/batteries.rs, and what is shown of them. Pure. */

export interface Batteries {
  /** `null` on a computer without one. */
  computer: { percent: number; pluggedIn: boolean } | null;
  /** The connected ones, in the order they are shown. */
  devices: { kind: "headphones" | "mouse" | "other"; name: string; percent: number }[];
}

export type Action = { do: "read" };

export const NONE: Batteries = { computer: null, devices: [] };

const MOST_RINGS = 3;
/** The same as in `Battery::alarm` in src-tauri/src/signals.rs. */
const LOW = 20;

export interface BatteryRing {
  kind: "computer" | Batteries["devices"][number]["kind"];
  /** `null` for the computer. */
  name: string | null;
  percent: number;
  low: boolean;
}

/** The computer first. A computer on its charger is never low. */
export function ringsOf({ computer, devices }: Batteries): BatteryRing[] {
  const rings: BatteryRing[] = devices.map((device) => ({ ...device, low: device.percent <= LOW }));
  if (computer) rings.unshift({ kind: "computer", name: null, percent: computer.percent, low: !computer.pluggedIn && computer.percent <= LOW });
  return rings.slice(0, MOST_RINGS);
}
