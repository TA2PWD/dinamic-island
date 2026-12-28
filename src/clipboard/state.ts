/** What the Rust side tells about the copies, and what is read from it; the same shapes as in src-tauri/src/clipboard.rs. */

export type Kind = "text" | "link" | "colour" | "image" | "file";

export interface App {
  exe: string;
  name: string;
}

export interface Copy {
  id: number;
  kind: Kind;
  /** The start of a text, an address, or the names of files one under the other; empty for a picture that is not a file. */
  text: string;
  /** The words of a link. */
  title: string | null;
  colour: [number, number, number] | null;
  app: App | null;
  at: number;
  pinned: boolean;
  /** Given by the user to a pinned copy; empty without one. */
  name: string;
  /** Of a picture, in pixels. */
  size: [number, number] | null;
  /** Of the files together; `null` with a folder among them. */
  bytes: number | null;
  paths: string[];
}

export interface Choices {
  /** New copies are kept. */
  keep: boolean;
  /** How long; `null` for always. */
  days: number | null;
  skipped: App[];
}

export interface Clipboard {
  /** The newest first. */
  copies: Copy[];
  choices: Choices;
  /** How many were just deleted and can be brought back. */
  deleted: number;
  /** Another program has the list open: only what was copied since the start is here. */
  locked: boolean;
}

export const EMPTY: Clipboard = { copies: [], choices: { keep: true, days: 7, skipped: [] }, deleted: 0, locked: false };

export type Action =
  | { do: "pin"; id: number; pinned: boolean }
  | { do: "name"; id: number; name: string }
  | { do: "delete" | "open-link" | "show-in-folder"; id: number }
  | { do: "clear" | "undo" | "look" }
  | { do: "choose"; choices: Choices }
  | { do: "copy"; text: string };

export const FILTERS = ["all", "pinned", "text", "link", "image", "file"] as const;
export type Filter = (typeof FILTERS)[number];

export function filtered(copies: readonly Copy[], filter: Filter): Copy[] {
  return copies.filter(({ kind, pinned }) => {
    if (filter === "all") return true;
    if (filter === "pinned") return pinned;
    // The code of a colour is a text; it has no filter of its own.
    return kind === filter || (kind === "colour" && filter === "text");
  });
}

/** Without capitals and accents, so that "kadikoy" finds "Kadıköy". */
const fold = (text: string) =>
  text.toLocaleLowerCase("tr").replaceAll("ı", "i").normalize("NFD").replace(/\p{M}/gu, "");

/** Those in which every word is found. */
export function searched(copies: readonly Copy[], wanted: string): Copy[] {
  const words = fold(wanted).split(/\s+/).filter(Boolean);
  return copies.filter(({ text, title, name, app }) => {
    const all = fold([text, title, name, app?.name].join("\n"));
    return words.every((word) => all.includes(word));
  });
}

/** An address as it is short to read: without "https://" and a slash at its end. */
export const shortLink = (address: string) => address.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

/** The site of an address. */
export const siteOf = (address: string) => shortLink(address).split(/[/?#]/)[0];

/** The ways to write a colour. */
export function codesOf([r, g, b]: readonly [number, number, number]) {
  const hex = `#${[r, g, b].map((part) => part.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const [low, high] = [Math.min(red, green, blue), Math.max(red, green, blue)];
  const [spread, light] = [high - low, (high + low) / 2];
  let hue = 0;
  if (spread) {
    if (high === red) hue = ((green - blue) / spread + 6) % 6;
    else hue = high === green ? (blue - red) / spread + 2 : (red - green) / spread + 4;
  }
  const saturation = spread ? spread / (1 - Math.abs(2 * light - 1)) : 0;
  const hsl = [Math.round(hue * 60) % 360, Math.round(saturation * 100), Math.round(light * 100)];
  return {
    hex: { shown: hex, written: hex },
    rgb: { shown: [r, g, b].join(", "), written: `rgb(${r}, ${g}, ${b})` },
    hsl: { shown: hsl.join(", "), written: `hsl(${hsl[0]}, ${hsl[1]}%, ${hsl[2]}%)` },
  };
}

/** "4,2 MB". `below`: smaller numbers than this have a digit after the comma. */
export function sizeText(bytes: number, language: string, below = 10): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let at = 0;
  let size = bytes;
  while (size >= 1000 && at < units.length - 1) {
    size /= 1024;
    at++;
  }
  return `${new Intl.NumberFormat(language, { maximumFractionDigits: size < below && at > 0 ? 1 : 0 }).format(size)} ${units[at]}`;
}

/** The two folders a file is in: "Belgeler › Raporlar". */
export const folderOf = (path: string) => path.split("\\").filter(Boolean).slice(0, -1).slice(-2).join(" › ");

/** The ending of a file's name, for its tile; `null` without a short one. */
export const endingOf = (path: string) => /[^\\.]\.([\p{L}\d]{1,4})$/u.exec(path)?.[1].toUpperCase() ?? null;

/** The apps the copies came from, the latest first, without those already skipped. */
export function appsToSkip({ copies, choices }: Clipboard): App[] {
  const found = new Map<string, App>();
  for (const { app } of copies) if (app && !found.has(app.exe)) found.set(app.exe, app);
  for (const { exe } of choices.skipped) found.delete(exe);
  return [...found.values()];
}

export const COLUMNS = 4;

/** The card an arrow key leads to from the one `at`; `null` when there is none. */
export function stepTo(at: number, key: string, count: number): number | null {
  const steps: Partial<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS };
  const step = steps[key];
  if (step === undefined) return null;
  const to = at + step;
  if (to >= 0 && to < count) return to;
  // Down from a full row to a shorter last one.
  const lastRow = Math.floor((count - 1) / COLUMNS);
  return key === "ArrowDown" && Math.floor(at / COLUMNS) < lastRow ? count - 1 : null;
}
