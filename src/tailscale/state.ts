/** What the Rust side tells about Tailscale, and what is read from it; the same shapes as in src-tauri/src/tailscale.rs. */

import type { IconName } from "../assets/icons/names.ts";
import { fold } from "../fold.ts";

/** `closed`: installed, but its service does not run. `unapproved`: the admin of the tailnet has to let this computer in. */
export type Phase = "unknown" | "missing" | "closed" | "signed-out" | "unapproved" | "stopped" | "starting" | "running";

/** What the program is doing for the user. */
export type Doing = "connect" | "disconnect" | "exit" | "lan" | "switch" | "sign-in" | "share" | "ssh";

/** Something that did not work. `said`: by the program, in its own words; empty without any. */
export interface Trouble {
  what: Doing;
  said: string;
}

/** Times are in milliseconds since the Unix epoch. */
export interface Device {
  id: string;
  name: string;
  /** Of MagicDNS; empty in a tailnet without it. */
  address: string;
  ip: string;
  /** Where SSH goes. */
  host: string;
  system: string;
  /** Who it belongs to, or its tag. */
  owner: string;
  mine: boolean;
  tagged: boolean;
  online: boolean;
  /** `null`: nothing was sent to it yet. */
  way: "direct" | "relay" | null;
  /** Of the last ping, in milliseconds. */
  latency: number | null;
  pinging: boolean;
  seen: number | null;
  expires: number | null;
  /** It can be used as an exit node, and is. */
  exit: boolean;
  used: boolean;
  country: string | null;
  /** It takes files. */
  files: boolean;
  /** It stays on the map. */
  pinned: boolean;
  /** The user name for SSH, once it was given. */
  user: string | null;
}

export interface Account {
  id: string;
  name: string;
  tailnet: string;
  account: string;
  current: boolean;
}

export interface Share {
  port: number;
  /** The port of its address. */
  outside: number;
  address: string;
  funnel: boolean;
  project: string | null;
  /** `null` when it was not shared from here. */
  since: number | null;
}

/** A file that came with Taildrop. */
export interface Arrival {
  id: number;
  name: string;
  bytes: number;
  at: number;
}

export type Sending = { is: "going"; sent: number } | { is: "sent" } | { is: "failed" };

/** What the user is about to send. */
export interface Outbox {
  id: number;
  names: string[];
  bytes: number;
  /** A folder is made a zip first. */
  ready: boolean;
  broken: boolean;
  /** By the id of the device. */
  sends: Partial<Record<string, Sending>>;
}

export interface Tailscale {
  phase: Phase;
  doing: Doing | null;
  trouble: Trouble | null;
  tailnet: string;
  domain: string;
  /** This computer. */
  own: Device | null;
  /** The others, by name. */
  devices: Device[];
  /** The one that was chosen, also while nothing is connected. `down`: it does not answer. */
  exit: { id: string; name: string; down: boolean } | null;
  /** The local network can be reached while an exit node is used. */
  lan: boolean;
  accounts: Account[];
  /** Whether ports can be shared; else who does not allow it. */
  sharing: "yes" | "server" | "admin";
  shares: Share[];
  /** The newest first. */
  arrivals: Arrival[];
  outbox: Outbox | null;
}

export const EMPTY: Tailscale = {
  phase: "unknown",
  doing: null,
  trouble: null,
  tailnet: "",
  domain: "",
  own: null,
  devices: [],
  exit: null,
  lan: false,
  accounts: [],
  sharing: "yes",
  shares: [],
  arrivals: [],
  outbox: null,
};

export type Action =
  /** The tab came on show, or left. */
  | { do: "watch"; on: boolean }
  | { do: "look" | "disconnect" | "sign-in-again" | "cancel" | "close-outbox" | "open-app" | "download" }
  /** `plain`: without the exit node. */
  | { do: "connect"; plain: boolean }
  /** `null` turns it off. */
  | { do: "exit"; device: string | null }
  | { do: "lan"; on: boolean }
  | { do: "switch"; account: string }
  /** `server`: empty for the one of Tailscale itself. */
  | { do: "sign-in"; server: string }
  | { do: "ping" | "send" | "stop-sending"; device: string }
  | { do: "pin"; device: string; on: boolean }
  /** `null`: the user name that was given last. */
  | { do: "ssh"; device: string; user: string | null }
  | { do: "share"; port: number; funnel: boolean; project: string | null }
  | { do: "unshare"; outside: number }
  | { do: "open-arrival"; id: number }
  | { do: "copy"; text: string };

/** What sharing a port runs, and where it is found then. */
export interface Plan {
  command: string;
  address: string;
}

/** A server the user runs on this computer. */
export interface Server {
  port: number;
  /** What it is, such as "Vite". */
  name: string;
  project: string | null;
}

export const DAY_MS = 86_400_000;

/** So long before its end the key is told of; the same as `KEY_SOON` in src-tauri/src/tailscale.rs. */
const KEY_SOON_DAYS = 7;

/** Whole days until then, a part of one counting as one; 0 on the last. */
export const daysUntil = (time: number, now: number) => Math.max(0, Math.ceil((time - now) / DAY_MS) - (time - now < DAY_MS ? 1 : 0));

export const endsSoon = ({ expires }: Device, now: number) => expires !== null && expires - now < KEY_SOON_DAYS * DAY_MS;

/** There is a device that files can go to. */
export const canSend = ({ phase, devices }: Tailscale) => phase === "running" && devices.some(({ files }) => files);

/** Those that take files, the ones that are there first. */
export const receivers = (devices: readonly Device[]) => devices.filter(({ files }) => files).sort((a, b) => Number(b.online) - Number(a.online));

/** So many lie around this computer on the map. */
export const ON_MAP = 6;

/** Who comes on the map: the exit node in use, the pinned ones, then those that are there, the user's own first. */
function nearness({ used, pinned, online, mine }: Device): number {
  if (used) return 0;
  if (pinned) return 1;
  return (online ? 2 : 4) + (mine ? 0 : 1);
}

export const onMap = (devices: readonly Device[]) => [...devices].sort((a, b) => nearness(a) - nearness(b)).slice(0, ON_MAP);

/** What the line to a device on the map says. */
export function lineTo({ used, online, way }: Device): "exit" | "offline" | "direct" | "relay" | "unknown" {
  if (used) return "exit";
  return online ? (way ?? "unknown") : "offline";
}

/** All of them in the order of the list, and only those in which every word is found. */
export function listed(devices: readonly Device[], typed: string): Device[] {
  const words = fold(typed).split(/\s+/).filter(Boolean);
  const place = ({ mine, pinned, online }: Device) => (mine ? 0 : pinned ? 1 : online ? 2 : 3);
  return devices
    .filter(({ name, address, ip, system, owner }) => {
      const all = fold([name, address, ip, system, owner].join("\n"));
      return words.every((word) => all.includes(word));
    })
    .sort((a, b) => place(a) - place(b));
}

/** The one in use first. */
export const exitNodes = (devices: readonly Device[]) => devices.filter(({ exit }) => exit).sort((a, b) => Number(b.used) - Number(a.used));

/** The same as `takes_ssh` in src-tauri/src/tailscale.rs. */
export const hasSsh = ({ system }: Device) => ["linux", "macos", "freebsd", "openbsd"].includes(system.toLowerCase());

export function iconOf({ system }: Device): IconName {
  const name = system.toLowerCase();
  if (name === "ios" || name === "android") return "phone";
  return name === "linux" ? "server" : "laptop";
}

const SYSTEMS: Partial<Record<string, string>> = { linux: "Linux", windows: "Windows", android: "Android", freebsd: "FreeBSD", openbsd: "OpenBSD" };

/** The name of the system as it is written. */
export const systemOf = ({ system }: Device) => SYSTEMS[system] ?? system;

/** A port as it was typed; `null` when it is none. */
export function portOf(typed: string): number | null {
  const port = /^\s*\d{1,5}\s*$/.test(typed) ? Number(typed) : 0;
  return port > 0 && port < 65_536 ? port : null;
}
