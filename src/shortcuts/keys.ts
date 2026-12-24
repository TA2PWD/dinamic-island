/** Shortcuts as they are written in the settings, such as "Ctrl+Alt+P"; src-tauri/src/shortcuts.rs reads them. */

/** The part of a key press that matters. `keyCode` is the key of Windows, whatever the keyboard's layout. */
export interface Press {
  keyCode: number;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

function nameOf(code: number): string | null {
  if (code === 32) return "Space";
  if ((code >= 48 && code <= 57) || (code >= 65 && code <= 90)) return String.fromCharCode(code);
  return code >= 112 && code <= 135 ? `F${code - 111}` : null;
}

/** The shortcut that is pressed; `null` until its key comes, and for one that would be lost for typing. */
export function shortcutOf({ keyCode, ctrlKey, altKey, shiftKey, metaKey }: Press): string | null {
  const key = nameOf(keyCode);
  if (!key || !(ctrlKey || altKey || metaKey || /^F\d/.test(key))) return null;
  const held = [ctrlKey && "Ctrl", altKey && "Alt", shiftKey && "Shift", metaKey && "Win"].filter(Boolean);
  return [...held, key].join("+");
}

/** For the screen: "Ctrl + Alt + P". */
export const spaced = (keys: string) => keys.split("+").join(" + ");
