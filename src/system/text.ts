import { sizeText } from "../clipboard/state.ts";
import { currentLanguage, t } from "../i18n/index.ts";
import { span } from "../timers/text.ts";
import { loadOf, type App, type Disk, type Load, type Now } from "./state.ts";

const GB = 1024 ** 3;

const number = (value: number, digits: number) => new Intl.NumberFormat(currentLanguage(), { maximumFractionDigits: digits }).format(value);

export const size = (bytes: number) => sizeText(bytes, currentLanguage());

/** Room on the disk, told more exactly: "24,8 GB". */
export const room = (bytes: number) => sizeText(bytes, currentLanguage(), 100);

/** "%34". */
export const percent = (value: number) => t("system.percent", { percent: Math.round(value) });

const perSecond = (bytes: number) => t("system.perSecond", { size: size(bytes) });

const pair = ([used, total]: [number, number]) => t("system.of", { used: number(used / GB, 1), total: number(total / GB, 0) });

/** How long something has lasted. `span` counts a minute that has begun, as what is left of a timer needs it. */
export const lasted = (ms: number) => span(ms < 60_000 ? ms : Math.floor(ms / 60_000) * 60_000);

/** What stands under the percent of a card: "3,8 GHz", "11,4 / 16 GB" or "18 MB/sn". */
export function detailOf(load: Load, now: Now | null): string {
  if (!now) return "";
  if (load === "processor") return now.ghz === null ? "" : t("system.ghz", { speed: number(now.ghz, 1) });
  if (load === "memory") return pair(now.memory);
  if (load === "graphics") return now.graphics ? pair(now.graphics) : t("system.none");
  return perSecond(now.moving);
}

/** What an app takes of the load the list goes by. */
export function loadText(app: App, by: Load): string {
  const load = loadOf(app, by);
  if (by === "memory") return size(load);
  return by === "disk" ? perSecond(load) : percent(load);
}

/** "40 saniyedir", "3 dakikadır". */
export function frozenText(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  return seconds < 60 ? t("system.apps.seconds", { count: seconds }) : t("system.apps.minutes", { count: Math.floor(seconds / 60) });
}

/** The line under the name of an app. */
export function appText(app: App, now: number): string {
  if (app.frozen !== null) return frozenText(now - app.frozen);
  // A program with a window is known by its name; what a server is about, only its project and port tell.
  if (app.port !== null && !app.seen) return app.project ? t("system.apps.projectPort", { project: app.project, port: app.port }) : t("system.apps.port", { port: app.port });
  return t("system.apps.use", { percent: percent(app.processor), count: app.processes });
}

/** The same with everything in it, while the pointer is on the row. */
export const wholeText = (app: App) => t("system.apps.whole", { size: size(app.memory), percent: percent(app.processor), count: app.processes });

export const briefText = (app: App) => t("system.apps.brief", { size: size(app.memory), percent: percent(app.processor) });

/** Why an app is ended and not asked: "yanıt vermiyor, 40 sn". */
export function troubleText(app: App, now: number): string {
  if (app.frozen !== null) return t("system.force.frozen", { time: lasted(now - app.frozen) });
  return t(app.stayed ? "system.force.stayed" : "system.force.unseen");
}

/** A change smaller than this is none, in bytes. */
const SAME = GB / 10;

/** "Bu ay 21 GB arttı"; empty on the first day. */
export function grownText({ grown, since }: Disk, now: Date): string {
  const start = new Date(since);
  const isWhole = start.getUTCDate() === 1;
  if (!isWhole && start.getUTCMonth() === now.getMonth() && start.getUTCDate() === now.getDate()) return "";
  const change = Math.abs(grown) < SAME ? "same" : grown > 0 ? "more" : "less";
  const values = { size: room(Math.abs(grown)) };
  if (isWhole) return t(`system.disk.month.${change}`, values);
  const date = new Intl.DateTimeFormat(currentLanguage(), { day: "numeric", month: "long", timeZone: "UTC" }).format(start);
  return t(`system.disk.since.${change}`, { ...values, date });
}
