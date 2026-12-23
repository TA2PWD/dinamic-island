/**
 * The island is an app, not a page: the browser's own menu and keys are turned off.
 * Reloading would lose half-written texts; printing and searching open the browser's dialogs.
 */

const KEYS = new Set(["F3", "F5", "F7"]);
const WITH_CTRL = new Set(["KeyF", "KeyG", "KeyP", "KeyR"]);

export function turnOffBrowserDefaults() {
  window.addEventListener("contextmenu", (event) => {
    // Text fields keep theirs, for cutting and pasting.
    if (!(event.target as Element).closest("input, textarea, [contenteditable]")) event.preventDefault();
  });
  window.addEventListener("keydown", (event) => {
    if (KEYS.has(event.key) || (event.ctrlKey && !event.altKey && WITH_CTRL.has(event.code))) event.preventDefault();
  });
}
