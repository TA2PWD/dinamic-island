/** What the Rust side tells about the shelf, and what is read from it; the same shapes as in src-tauri/src/shelf.rs. */

import type { IconName } from "../assets/icons/names.ts";
import type { Tone } from "../ui/tone.ts";

export type Kind = "file" | "folder" | "link" | "text";

export interface Item {
  id: number;
  kind: Kind;
  /** Of the file, the site of a link, or the first line of a text. */
  name: string;
  bytes: number;
  /** Of a text. */
  words: number;
  /** The folder the original was in. */
  from: string | null;
  /** How much of its file is there, in percent; `null` once all of it is. */
  copying: number | null;
}

export interface Choices {
  /** The island opens for something dragged onto it. */
  open: boolean;
  /** What was dragged out leaves the shelf. */
  leave: boolean;
  /** So does what nobody touched for a week. */
  old: boolean;
}

export interface Shelf {
  /** The newest first. */
  items: Item[];
  choices: Choices;
  /** How many just left and can be brought back. */
  left: number;
  /** Another program has the list open: only what was put here since the start is shown. */
  locked: boolean;
}

export const EMPTY: Shelf = { items: [], choices: { open: true, leave: true, old: false }, left: 0, locked: false };

export type Action =
  | { do: "remove"; ids: number[] }
  | { do: "open" | "show-in-folder" | "copy"; id: number }
  | { do: "clear" | "undo" | "look" }
  | { do: "choose"; choices: Choices };

/** The first thing that was not taken, and why. */
export interface Refused {
  name: string;
  why: "too-large" | "no-room" | "too-many" | "failed";
}

/** Where something carried over the island can be let go. */
export type Place = "shelf" | "note" | "device";

/** The tab each place belongs to; one that is turned off has none. */
const TAB_OF = { shelf: "shelf", note: "notes", device: "tailscale" } as const satisfies Record<Place, string>;
const PLACES = Object.keys(TAB_OF) as Place[];

/** The places to drop on. `isUsed`: whether a tab is turned on. `sends`: there is a device to send to. */
export const placesFor = (isUsed: (tab: string) => boolean, sends: boolean): Place[] => PLACES.filter((place) => isUsed(TAB_OF[place]) && (place !== "device" || sends));

const TYPES: [IconName, Tone, string][] = [
  ["box", "progress", "7z bz2 cab gz iso rar tar tgz xz zip zst"],
  ["image", "notification", "ai avif bmp fig gif heic heif ico jfif jpeg jpg png psd raw svg tif tiff webp"],
  ["video", "error", "avi m4v mkv mov mp4 mpeg mpg webm wmv"],
  ["sound", "music", "aac flac m4a mp3 ogg opus wav wma"],
];

/** The icon and the colour of its tile. */
export function tileOf({ kind, name }: Pick<Item, "kind" | "name">): [IconName, Tone] {
  if (kind === "text") return ["text", "neutral"];
  if (kind !== "file") return [kind, "info"];
  const ending = /\.(\w+)$/.exec(name)?.[1].toLowerCase() ?? "";
  const type = TYPES.find(([, , endings]) => endings.split(" ").includes(ending));
  return type ? [type[0], type[1]] : ["file", "info"];
}

export const bytesOf = (items: readonly Item[]) => items.reduce((all, { bytes }) => all + bytes, 0);

/** For the middle of a sentence, whose end must stay to be seen. The ending of the file stays too. */
export const shortName = (name: string) => (name.length > 22 ? `${name.slice(0, 12).trimEnd()}…${name.slice(-8).trimStart()}` : name);

/** The date in the name of a zip: "24-aralik". Plain letters, as old programs read others wrong. */
export const zipDate = (date: Date, language: string) =>
  new Intl.DateTimeFormat(language, { day: "numeric", month: "long" })
    .format(date)
    .toLocaleLowerCase(language)
    .replaceAll("ı", "i")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z\d]+/g, "-");
