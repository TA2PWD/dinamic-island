import assert from "node:assert/strict";
import { test } from "node:test";
import { isQuiet } from "./settings.ts";

const at = (h: number, m: number) => new Date(2026, 11, 21, h, m);

test("quiet hours can run past midnight", () => {
  const quiet = { on: true, from: "22:00", to: "08:00", whileFocusing: true };
  assert.equal(isQuiet(quiet, at(21, 59), false), false);
  assert.equal(isQuiet(quiet, at(22, 0), false), true);
  assert.equal(isQuiet(quiet, at(3, 0), false), true);
  assert.equal(isQuiet(quiet, at(8, 0), false), false);
  assert.equal(isQuiet({ ...quiet, on: false }, at(3, 0), false), false);
});

test("quiet hours within a day", () => {
  const quiet = { on: true, from: "12:30", to: "13:30", whileFocusing: true };
  assert.equal(isQuiet(quiet, at(13, 0), false), true);
  assert.equal(isQuiet(quiet, at(14, 0), false), false);
});

test("a focus round is quiet at any hour, unless that is turned off", () => {
  const off = { on: false, from: "22:00", to: "08:00", whileFocusing: true };
  assert.equal(isQuiet(off, at(13, 0), true), true);
  assert.equal(isQuiet({ ...off, whileFocusing: false }, at(13, 0), true), false);
});
