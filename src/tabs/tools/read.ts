/** What a pasted text is, and what is in it. Nothing here leaves the computer. */

import { isJson } from "./json.ts";

export type Type = "json" | "jwt" | "link" | "time" | "base64" | "url" | "regex" | "text";
/** In the order of the list that opens under the label. */
export const TYPES = ["json", "jwt", "link", "time", "base64", "url", "regex", "text"] as const satisfies Type[];

/** The first one that fits. A pattern is never guessed: too many other texts look like one. */
export function recognise(text: string): Exclude<Type, "regex"> {
  if (readJwt(text)) return "jwt";
  if (isJson(text)) return "json";
  if (isLink(text)) return "link";
  if (readTime(text) !== null) return "time";
  if (fromUrl(text) !== null) return "url";
  if (fromBase64(text) !== null) return "base64";
  return "text";
}

export const isLink = (text: string) => /^\s*https?:\/\/\S+\s*$/i.test(text) && URL.canParse(text.trim());

/** Encoded text has no spaces of its own. */
export function fromUrl(text: string): string | null {
  const given = text.trim();
  if (!/%[\da-f]{2}/i.test(given) || /\s/.test(given)) return null;
  try {
    return decodeURIComponent(given);
  } catch {
    return null;
  }
}

function utf8(base64: string): string | null {
  try {
    const bytes = Uint8Array.from(atob(base64.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Only what decodes to a text one can read: most words are Base64 by their letters alone. */
export function fromBase64(text: string): string | null {
  const given = text.replace(/\s+/g, "");
  if (given.length < 4 || !/^[\w+/-]+={0,2}$/.test(given)) return null;
  const read = utf8(given.replace(/=+$/, ""));
  return read && !/[\0-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(read) ? read : null;
}

export function toBase64(text: string): string {
  let bytes = "";
  for (const byte of new TextEncoder().encode(text)) bytes += String.fromCharCode(byte);
  return btoa(bytes);
}

/** `encodeURIComponent` fails on half of a pair of signs, which a text cut in two can have. */
export const toUrl = (text: string) => encodeURIComponent(text.replace(/\p{Cs}/gu, "\ufffd"));

export interface Jwt {
  claims: Record<string, unknown>;
  /** In milliseconds. */
  expires: number | null;
}

export function readJwt(text: string): Jwt | null {
  const parts = text.trim().replace(/^bearer\s+/i, "").split(".");
  if (parts.length !== 3 || !parts.every((part, i) => /^[\w-]*$/.test(part) && (part || i === 2))) return null;
  const [header, claims] = parts.slice(0, 2).map(objectIn);
  if (!header || !claims || typeof header.alg !== "string") return null;
  return { claims, expires: typeof claims.exp === "number" ? claims.exp * 1000 : null };
}

function objectIn(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(utf8(part) ?? "");
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The known ones first, in this order; the rest as they come. */
export const KNOWN_CLAIMS = ["sub", "name", "email", "role", "roles", "iat", "nbf", "exp", "iss", "aud"] as const;
export type KnownClaim = (typeof KNOWN_CLAIMS)[number];
export const isKnown = (name: string): name is KnownClaim => (KNOWN_CLAIMS as readonly string[]).includes(name);
/** Those that are a time, in seconds. */
const TIMES = new Set(["iat", "nbf", "exp", "auth_time", "updated_at"]);

export interface Claim {
  name: string;
  /** In milliseconds, when it is a time. */
  time: number | null;
  text: string;
}

export function claimsOf({ claims }: Jwt): Claim[] {
  const rank = (name: string) => (isKnown(name) ? KNOWN_CLAIMS.indexOf(name) : KNOWN_CLAIMS.length);
  return Object.entries(claims)
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([name, value]) => {
      const time = TIMES.has(name) && typeof value === "number" && isDate(value * 1000) ? value * 1000 : null;
      const plain = Array.isArray(value) && value.every((one) => typeof one !== "object") ? value.join(", ") : JSON.stringify(value);
      return { name, time, text: typeof value === "string" ? value : plain };
    });
}

const isDate = (ms: number) => !Number.isNaN(new Date(ms).getTime());

const WRITTEN = /^(?:(\d{4})-(\d\d)-(\d\d)|(\d{1,2})\.(\d{1,2})\.(\d{4}))(?:(?:[T\s]|,\s*)(\d{1,2})[:.](\d\d)(?:[:.](\d\d)(?:[.,](\d{1,9}))?)?\s*(Z|[+-]\d\d:?(?:\d\d)?)?)?$/i;
const IN_WORDS = /^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s.*\d{4}/i;
/** From 2001 to 2100. Other numbers are more likely something else, such as a telephone. */
const [EARLIEST, LATEST] = [1e9, 4_102_444_800];

/** The time a text names, in milliseconds. With `asked` the user says it is one, so any number is taken. */
export function readTime(text: string, asked = false): number | null {
  const given = text.trim();
  if (/^-?\d{1,19}$/.test(given)) {
    const number = Number(given);
    const size = Math.abs(number);
    if (!asked && !(given.length === 10 && number >= EARLIEST && number <= LATEST) && !(given.length === 13 && number >= EARLIEST * 1000 && number <= LATEST * 1000)) return null;
    // Seconds, milliseconds, and what some programs write: microseconds and nanoseconds.
    const ms = size < 1e11 ? number * 1000 : size < 1e14 ? number : size < 1e17 ? number / 1000 : number / 1e6;
    return isDate(ms) ? Math.floor(ms) : null;
  }
  const parts = WRITTEN.exec(given);
  if (parts) {
    const [year, month, day] = (parts[1] ? [parts[1], parts[2], parts[3]] : [parts[6], parts[5], parts[4]]).map(Number);
    const [hour, minute, second] = [parts[7], parts[8], parts[9]].map((part) => Number(part ?? 0));
    const ms = Number((parts[10] ?? "").padEnd(3, "0").slice(0, 3));
    if (hour > 23 || minute > 59 || second > 59) return null;
    const utc = new Date(Date.UTC(year, month - 1, day, hour, minute, second, ms));
    // 31 February would become 3 March.
    if (utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
    const zone = parts[11];
    if (!zone) return new Date(year, month - 1, day, hour, minute, second, ms).getTime();
    if (zone.toUpperCase() === "Z") return utc.getTime();
    const [, sign, hours, minutes] = /^([+-])(\d\d):?(\d\d)?$/.exec(zone) ?? [];
    return utc.getTime() - (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes ?? 0)) * 60_000;
  }
  const said = IN_WORDS.test(given) ? Date.parse(given) : NaN;
  return Number.isNaN(said) ? null : said;
}

const two = (number: number) => String(Math.trunc(Math.abs(number))).padStart(2, "0");

/** "2026-12-22T12:00:00+03:00" */
export function localIso(ms: number): string {
  const offset = -new Date(ms).getTimezoneOffset();
  const day = new Date(ms + offset * 60_000).toISOString().replace(/\.\d+Z$/, "");
  return `${day}${offset < 0 ? "-" : "+"}${two(offset / 60)}:${two(offset % 60)}`;
}

export const utcIso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");

export const bytesOf = (text: string) => new TextEncoder().encode(text).length;

/** A phone means itself by these. */
const OWN = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]);

/** Where a link leads: to this computer, to another one near it, or anywhere. */
export function reachOf(text: string): "own" | "near" | "far" {
  if (!isLink(text)) return "far";
  const { hostname } = new URL(text.trim());
  if (OWN.has(hostname) || hostname.endsWith(".localhost")) return "own";
  const near = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.)/.test(hostname) || hostname.endsWith(".local");
  return near ? "near" : "far";
}

/** The same link with the address of this computer on its network. */
export function withAddress(text: string, address: string): string {
  const { hostname, username } = new URL(text.trim());
  // As it was written otherwise: `URL` would add a slash.
  return text.trim().replace(new RegExp(`(://${username ? "[^@/]*@" : ""})${hostname.replace(/[.[\]]/g, "\\$&")}`, "i"), `$1${address}`);
}

/** In bytes, the same as in src-tauri/src/tools.rs. A phone does not read a denser code from a screen. */
export const LONGEST_CODE = 500;
/** In characters. A longer text would hold up the whole island. */
export const LONGEST = 1_000_000;

/** What a card asks for. "code" is Base64 or URL-encoded text, whichever comes. */
export type Asked = Type | "code";

/** What a text is taken for: what the user asked for, or else what it looks like. */
export function typeOf(text: string, asked: Asked | null): Type {
  if (asked === "code") return recognise(text) === "url" ? "url" : "base64";
  return asked ?? recognise(text);
}

export interface Distance {
  future: boolean;
  days: number;
  hours: number;
  minutes: number;
}

/** How far a time is from now, in whole units. */
export function distance(ms: number, now: number): Distance {
  const minutes = Math.floor(Math.abs(ms - now) / 60_000);
  return { future: ms > now, days: Math.floor(minutes / 1440), hours: Math.floor(minutes / 60) % 24, minutes: minutes % 60 };
}
