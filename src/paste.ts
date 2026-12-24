import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

/** What became of a paste; see src-tauri/src/paste.rs. */
export type Outcome = "pasted" | "copied" | "missing";

/** Calls a command that pastes. A failed one counts as gone. */
export async function pasteWith(command: string, values: Record<string, unknown>): Promise<Outcome> {
  if (!isTauri()) {
    console.info(command, values);
    return "pasted";
  }
  try {
    return await invoke<Outcome>(command, values);
  } catch (error) {
    console.error(error);
    return "missing";
  }
}

/** Pastes a text where the user was typing. */
export const pasteText = (text: string) => pasteWith("paste_text", { text });

/** The title of the window a paste goes to, asked for whenever `when` becomes another one; `null` without one. */
export function usePasteTarget(when: object | null): string | null {
  const [target, setTarget] = useState<string | null>(null);
  useEffect(() => {
    if (!when || !isTauri()) return;
    let here = true;
    invoke<string | null>("paste_target")
      .then((title) => here && setTarget(title))
      .catch(console.error);
    return () => void (here = false);
  }, [when]);
  return target;
}
