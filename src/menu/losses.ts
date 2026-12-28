import type { TabIconName } from "../assets/icons/names.ts";
import { t } from "../i18n/index.ts";
import { leftOf, type Timer } from "../timers/state.ts";
import { countdown, nameOf } from "../timers/text.ts";

/** What stops, or is no longer told, when the app closes; the same as in src-tauri/src/losses.rs. */
export type Loss =
  | { kind: "timers"; timers: Timer[] }
  | { kind: "commands"; commands: string[] }
  | { kind: "clones"; repos: string[] }
  | { kind: "permissions"; count: number };

export interface Line {
  icon: TabIconName;
  label: string;
  /** What becomes of it. */
  value: string;
}

/** When the time that is told runs out: that of the only timer. */
export function endOf(losses: readonly Loss[]): number | null {
  const loss = losses.find((one) => one.kind === "timers");
  const run = loss?.timers.length === 1 ? loss.timers[0].run : null;
  return run?.state === "running" ? run.ends : null;
}

/** One line for each kind: by its name when there is one, else by how many there are. */
export function lineOf(loss: Loss, now: number): Line {
  switch (loss.kind) {
    case "timers": {
      const [one, ...more] = loss.timers;
      if (more.length) return { icon: "timer", label: t("tray.losses.timers", { count: loss.timers.length }), value: t("tray.losses.silent") };
      return { icon: "timer", label: nameOf(one), value: t("tray.losses.silentLeft", { left: countdown(leftOf(one, now)) }) };
    }
    case "commands": {
      const [one, ...more] = loss.commands;
      return { icon: "github", label: more.length ? t("tray.losses.commands", { count: loss.commands.length }) : one, value: t("tray.losses.stops") };
    }
    case "clones": {
      const [one, ...more] = loss.repos;
      const label = more.length ? t("tray.losses.repos", { count: loss.repos.length }) : one.slice(one.indexOf("/") + 1);
      return { icon: "github", label, value: t("tray.losses.cloneStops") };
    }
    case "permissions":
      return { icon: "claude", label: loss.count === 1 ? t("tray.losses.permission") : t("tray.losses.permissions", { count: loss.count }), value: t("tray.losses.toTerminal") };
  }
}
