import assert from "node:assert/strict";
import { test } from "node:test";
import { shortcutOf, spaced } from "./keys.ts";

const press = (keyCode: number, held = "") => ({
  keyCode,
  ctrlKey: held.includes("c"),
  altKey: held.includes("a"),
  shiftKey: held.includes("s"),
  metaKey: held.includes("w"),
});

test("a press becomes the text of the settings", () => {
  assert.equal(shortcutOf(press(80, "ca")), "Ctrl+Alt+P");
  assert.equal(shortcutOf(press(52, "csw")), "Ctrl+Shift+Win+4");
  assert.equal(shortcutOf(press(32, "a")), "Alt+Space");
  assert.equal(shortcutOf(press(120)), "F9");
});

test("what would be lost for typing is no shortcut", () => {
  assert.equal(shortcutOf(press(80)), null);
  assert.equal(shortcutOf(press(80, "s")), null);
  assert.equal(shortcutOf(press(17, "c")), null);
  assert.equal(shortcutOf(press(186, "c")), null);
});

test("on the screen the keys stand apart", () => assert.equal(spaced("Ctrl+Alt+P"), "Ctrl + Alt + P"));
