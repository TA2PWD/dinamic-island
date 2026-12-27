import { age } from "../events/describe.ts";
import { currentLanguage, t } from "../i18n/index.ts";
import { clockAt, clockDay } from "../island/clock.ts";
import type { Tone } from "../ui/tone.ts";
import type { Item, Place, Session } from "./state.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const placeText = (place: Place) => t(`claude.place.${place}`);

/** "just now", "8 min ago", "yesterday". */
export function agoText(ms: number): string {
  if (ms < MINUTE) return t("claude.justNow");
  return ms >= DAY && ms < 2 * DAY ? t("claude.yesterday") : t("claude.ago", { age: age(ms) });
}

export const filesText = (count: number) => t("claude.files", { count });

/** What a session is doing, in one line. */
export function doingText({ state, tools, files }: Session): string {
  const last = tools[0];
  if (state === "running" && last) return last.target ? `${last.tool}, ${last.target}` : last.tool;
  if (state === "done" && files.length) return t("claude.done", { files: filesText(files.length) });
  return t(`claude.state.${state}`);
}

/** How long it has been so: a session that runs counts up, one that has ended looks back. */
export function sinceText({ state, since }: Pick<Session, "state" | "since">, now: number): string {
  const ms = Math.max(0, now - since);
  return state === "running" || state === "waiting" ? age(ms) : agoText(ms);
}

export const nameOfItem = ({ kind, name }: Item) => (kind === "agent" ? t("claude.background.name", { name }) : name);

export function itemText({ kind, project, state, code, port, read }: Item): string {
  let is = t(`claude.background.${state}`);
  if (state === "running" && port !== null) is = t("claude.background.port", { port });
  else if (state === "running" && read > 0) is = t("claude.background.read", { count: read });
  else if (state === "done" && kind === "agent") is = t("claude.background.report");
  else if (state === "failed" && code !== null) is = t("claude.background.exit", { code });
  return `${project}, ${is}`;
}

export const toneOfItem = ({ state }: Item): Tone => (({ running: "notification", done: "success", failed: "error", stopped: "neutral" }) as const)[state];

/** When a limit is over; with the day, if that is not soon. `resets` is in seconds since the Unix epoch. */
export function resetsText(resets: number, now: number, hour12: boolean): string {
  const at = new Date(resets * 1000);
  const time = clockAt(at, currentLanguage(), hour12);
  return t("claude.usage.resets", { time: at.getTime() - now < DAY ? time : `${clockDay(at, currentLanguage())} ${time}` });
}
