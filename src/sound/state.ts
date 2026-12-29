/** The devices of sound, the microphone and the volume of every app, as the Rust side gives them; the same as in src-tauri/src/sound.rs. Volumes are in percent. */

export type Kind = "headphones" | "speaker" | "monitor" | "microphone";
/** What a device hangs on. */
export type Link = "bluetooth" | "usb" | "hdmi" | "built-in";

export interface Device {
  id: string;
  /** A microphone, and not where sound goes to. */
  input: boolean;
  /** The one in use. */
  current: boolean;
  name: string;
  kind: Kind;
  link: Link;
  battery: number | null;
  volume: number;
  muted: boolean;
}

/** What becomes of an app in a meeting of another one. */
export const IN_MEETING = ["lower", "mute", "leave"] as const;
export type InMeeting = (typeof IN_MEETING)[number];

export interface App {
  id: string;
  name: string;
  /** `meeting`: it uses the microphone. */
  sort: "music" | "browser" | "meeting" | "other";
  volume: number;
  muted: boolean;
  /** It plays now. */
  playing: boolean;
  /** It uses the microphone now. */
  listening: boolean;
  /** The device it was given; `null` while it follows the default one. */
  device: string | null;
  inMeeting: InMeeting;
  /** It is no meeting, although it uses the microphone. */
  noMeeting: boolean;
}

export interface Choices {
  /** Other sounds are lowered in a meeting. */
  lower: boolean;
  /** The speaker starts muted when headphones disconnect. */
  quietSpeaker: boolean;
  /** Loud headphones are told of. */
  warn: boolean;
  /** Apps that play nothing are listed too. */
  silent: boolean;
}

export interface Sound {
  devices: Device[];
  apps: App[];
  /** The names of those that use the microphone. */
  listeners: string[];
  /** The microphone is off in every app. */
  micOff: boolean;
  /** Other sounds are lowered now. */
  lowered: boolean;
  /** Headphones went, and the speaker is still muted for it. */
  unplugged: boolean;
  /** The try of the microphone. */
  trying: "no" | "yes" | "forbidden" | "failed";
  choices: Choices;
}

export type Action =
  | { do: "watch" | "microphone" | "try"; on: boolean }
  | { do: "choose"; choices: Choices }
  | { do: "turn-device"; device: string; volume: number }
  | { do: "mute-device"; device: string; on: boolean }
  | { do: "turn-app"; app: string; volume: number }
  | { do: "mute-app" | "no-meeting"; app: string; on: boolean }
  | { do: "use"; device: string }
  /** `null`: it follows the default one again. */
  | { do: "give"; app: string; device: string | null }
  | { do: "in-meeting"; app: string; becomes: InMeeting }
  | { do: "restore" | "open-sound" | "open-privacy" };

export const NONE: Sound = {
  devices: [],
  apps: [],
  listeners: [],
  micOff: false,
  lowered: false,
  unplugged: false,
  trying: "no",
  choices: { lower: true, quietSpeaker: true, warn: false, silent: false },
};

/** As `LOUD` in src-tauri/src/sound.rs: what loud headphones are turned down to. */
export const LOUD = 80;

export const currentOf = ({ devices }: Sound, input: boolean): Device | undefined => devices.find((device) => device.input === input && device.current);

/** So many are heard. */
export const heardOf = ({ apps }: Sound): number => apps.filter(({ playing, muted }) => playing && !muted).length;

/** The side island shows the microphone: someone uses it, and hears something. */
export const isListening = ({ listeners, micOff }: Sound): boolean => listeners.length > 0 && !micOff;

/** What the top row tells of; what matters most is first. */
export function newsOf({ micOff, unplugged, lowered }: Sound): "mic-off" | "unplugged" | "lowered" | null {
  if (micOff) return "mic-off";
  if (unplugged) return "unplugged";
  return lowered ? "lowered" : null;
}

/** The quietest that is drawn, in decibels under the loudest. */
const FLOOR = 50;

/** How high a level between 0 and 1 is drawn, also between 0 and 1: as loud as it is heard. */
export function heightOf(level: number): number {
  return level <= 0 ? 0 : Math.min(1, Math.max(0, 1 + (20 * Math.log10(level)) / FLOOR));
}

/** From these heights on, a voice is heard, and is loud enough. */
const FAINT = 0.2;
const GOOD = 0.42;

/** How the voice comes through, by the last levels: the loudest counts, as nobody speaks without a pause. */
export function verdictOf(levels: readonly number[]): "none" | "quiet" | "good" {
  const most = Math.max(0, ...levels.map(heightOf));
  if (most < FAINT) return "none";
  return most < GOOD ? "quiet" : "good";
}

/** A level comes this often: `LEVEL` in sound.rs. */
const LEVEL_MS = 50;
/** So many levels are heard before they are seen, as they do not come evenly. */
const LAG = 2;

/**
 * Where the wave of the microphone test has flowed to, in levels, `ms` after it was at `at`. It keeps an even pace and only
 * goes a little faster or slower as it falls behind what was `heard` or catches up; it never passes it.
 */
export function flowed(at: number, heard: number, ms: number): number {
  const behind = heard - LAG - at;
  const pace = Math.min(3, Math.max(0, 1 + behind / 4));
  return Math.min(heard, at + (ms / LEVEL_MS) * pace);
}

/** A wheel's way as whole percents, and what is left of it for the next turn: a touchpad sends it in small pieces. */
export function turnedBy(way: number, left: number): { by: number; left: number } {
  const all = left - way;
  const by = Math.trunc(all / WHEEL_STEP);
  return { by, left: all - by * WHEEL_STEP };
}

/** So many pixels of a wheel are one percent: one notch of a mouse is five. */
const WHEEL_STEP = 20;
