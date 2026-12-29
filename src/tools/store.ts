import { invoke, isTauri } from "@tauri-apps/api/core";
import { rustState } from "../rustState.ts";

/** The same as `Choices` in src-tauri/src/tools.rs. */
export interface Choices {
  /** The text is forgotten a while after the tab was closed. */
  forget: boolean;
  /** Passwords and keys stay out of the clipboard history of Windows. */
  discreet: boolean;
  /** The text on the clipboard is taken when the tab opens. */
  paste: boolean;
  /** The fields of JSON are sorted by name. */
  sort: boolean;
  /** Of a password. */
  length: number;
  /** How a key is written: as hex, or else as Base64. */
  hex: boolean;
}

type Action = { do: "choose"; choices: Choices } | { do: "show-saved" };

const DEFAULTS: Choices = { forget: true, discreet: true, paste: false, sort: false, length: 20, hex: true };

/** What the Tools tab chose. The texts it works on stay in the tab. */
export const { use: useChoices, usePart: usePartOfChoices, start: startTools, act } = rustState<Choices, Action>("tools", DEFAULTS);

/** A QR code: the dark squares as the `d` of a `path`, in a picture `size` squares wide and high. */
export interface Code {
  size: number;
  path: string;
}

/** Whether the Rust side did it. In a plain browser nothing is done, and it counts as done. */
async function done(command: string, values: Record<string, unknown>): Promise<boolean> {
  if (!isTauri()) {
    console.info(command, values);
    return true;
  }
  try {
    await invoke(command, values);
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

/** `secret`: a password or a key. */
export const copyMade = (text: string, secret = false) => done("copy_made", { text, secret });
export const copyCode = (text: string) => done("copy_code", { text });
/** As a PNG file in the folder of downloads. */
export const saveCode = (text: string) => done("save_code", { text });

/** `unasked`: when the tab opens, and not because the user pasted. What must not be kept is then left alone. */
export async function copiedText(unasked = false): Promise<string | null> {
  try {
    return isTauri() ? await invoke<string | null>("copied_text", { unasked }) : await navigator.clipboard.readText();
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** `null` for a text that is too long. */
export async function codeOf(text: string): Promise<Code | null> {
  // A pattern in its place, to see the screen in a plain browser.
  if (!isTauri()) return { size: 25, path: "M0 0h7v7h-7zM18 0h7v7h-7zM0 18h7v7h-7zM9 9h7v7h-7z" };
  return invoke<Code | null>("code", { text });
}

/** The address of this computer on its network; `null` without one. */
export const localAddress = async (): Promise<string | null> => (isTauri() ? invoke<string | null>("local_address") : "192.168.1.20");
