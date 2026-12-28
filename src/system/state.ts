/** The computer's load, its apps and its disk, as the Rust side gives them; the same as in src-tauri/src/system.rs and apps.rs. Sizes are in bytes, times in milliseconds. */

/** The four cards. */
export const LOADS = ["processor", "memory", "graphics", "disk"] as const;
export type Load = (typeof LOADS)[number];

/** One moment of the lines, in percent. `graphics`: `null` without a graphics card. */
export type Point = { at: number } & Record<Exclude<Load, "graphics">, number> & { graphics: number | null };

export interface Now {
  ghz: number | null;
  /** In use, and all of it. */
  memory: [number, number];
  graphics: [number, number] | null;
  /** Read and written in a second. */
  moving: number;
}

export interface App {
  id: string;
  name: string;
  kind: "browser" | "editor" | "other";
  /** What kind of server it is, such as "Vite". */
  tag: string | null;
  project: string | null;
  port: number | null;
  /** It has a window. */
  seen: boolean;
  /** It belongs to Windows. */
  own: boolean;
  closable: boolean;
  processes: number;
  memory: number;
  largest: number;
  moving: number;
  processor: number;
  graphics: number;
  started: number;
  path: string | null;
  /** Since when it does not answer. */
  frozen: number | null;
  /** It was asked to close. */
  asked: boolean;
  /** It did not. */
  stayed: boolean;
}

export interface Disk {
  drive: string;
  free: number;
  total: number;
  /** So much more is used than on the day `since`; less with a minus. */
  grown: number;
  since: number;
}

export interface Space {
  /** `old`: nothing was done in it for three months. */
  projects: { name: string; bytes: number; old: boolean }[];
  temp: number;
  bin: number;
}

export interface Choices {
  memory: boolean;
  disk: boolean;
  hung: boolean;
  inNotch: boolean;
}

export interface System {
  /** Those of the last minute. */
  points: Point[];
  now: Now | null;
  apps: App[];
  disk: Disk | null;
  /** What can be deleted; `null` until it was looked for. */
  space: Space | null;
  scanning: boolean;
  freeing: boolean;
  /** So much of what is being deleted is gone by now. */
  gone: number;
  /** What came of deleting: so much is free now, and so much could not be deleted. */
  freed: { bytes: number; left: number } | null;
  choices: Choices;
}

/** What Free up space deletes. `all`: the packages of every project, and not only of the old ones. */
export interface Chosen {
  modules: boolean;
  temp: boolean;
  bin: boolean;
  all: boolean;
}

export type Action =
  | { do: "watch"; on: boolean }
  | { do: "choose"; choices: Choices }
  | { do: "close" | "end" | "wait" | "locate"; app: string }
  | { do: "scan" | "open-bin" }
  | ({ do: "free" } & Chosen);

export const NONE: System = {
  points: [],
  now: null,
  apps: [],
  disk: null,
  space: null,
  scanning: false,
  freeing: false,
  gone: 0,
  freed: null,
  choices: { memory: true, disk: true, hung: true, inNotch: false },
};

/** How much of a load an app takes: bytes of memory, bytes in a second on the disk, else percent. */
export const loadOf = (app: App, by: Load): number => (by === "disk" ? app.moving : app[by]);

/** Those the list shows: with a window or a port others can reach, or every one of them. The one that takes the most is first. */
export function listOf(apps: readonly App[], by: Load, all: boolean): App[] {
  const shown = all ? apps : apps.filter((app) => app.seen || app.port !== null);
  return shown.toSorted((a, b) => loadOf(b, by) - loadOf(a, by) || b.memory - a.memory);
}

/** The same order as before, with new ones at the end: no row moves away from under the pointer. */
export function inOrder(apps: readonly App[], order: readonly string[]): App[] {
  const place = new Map(order.map((id, at) => [id, at]));
  return apps.toSorted((a, b) => (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity) || 0);
}

/** An app without a window has nothing that could be asked to close, and one that hangs does not hear it. */
export const isForced = (app: App): boolean => !app.seen || app.frozen !== null;

const sum = (projects: Space["projects"]) => projects.reduce((all, { bytes }) => all + bytes, 0);

export const oldOf = ({ projects }: Space) => projects.filter(({ old }) => old);

/** What the Disk screen counts together. */
export const totalOf = (space: Space): number => sum(oldOf(space)) + space.temp + space.bin;

/** What deletes, before it is done. */
export const chosenOf = (space: Space, { modules, temp, bin, all }: Chosen): number =>
  (modules ? sum(all ? space.projects : oldOf(space)) : 0) + (temp ? space.temp : 0) + (bin ? space.bin : 0);

const MINUTE = 60_000;

/**
 * The line of a load, for an SVG of this size: the minute before `end`, 100% high, with `end` at the right. Between two
 * moments the load is where the line between them is.
 */
export function lineOf(points: readonly Point[], load: Load, { width, height }: { width: number; height: number }, end = points.at(-1)?.at ?? 0): { path: string; end: [number, number] } | null {
  const known = points.flatMap((point) => (point[load] === null ? [] : [{ at: point.at, value: point[load] }]));
  if (!known.length) return null;
  const valueAt = (at: number) => {
    const next = known.findIndex((point) => point.at >= at);
    if (next === -1) return known.at(-1)!.value;
    const [a, b] = [known[Math.max(0, next - 1)], known[next]];
    return a === b ? b.value : a.value + ((b.value - a.value) * (at - a.at)) / (b.at - a.at);
  };
  const start = Math.max(end - MINUTE, Math.min(known[0].at, end));
  const seen = [{ at: start, value: valueAt(start) }, ...known.filter(({ at }) => at > start && at < end), ...(end > start ? [{ at: end, value: valueAt(end) }] : [])];
  const round = (value: number) => Math.round(value * 100) / 100;
  const places = seen.map(({ at, value }) => [round(width - ((end - at) / MINUTE) * width), round(height - (value / 100) * height)] as [number, number]);
  return { path: `M${places.map((place) => place.join(" ")).join("L")}`, end: places.at(-1)! };
}
