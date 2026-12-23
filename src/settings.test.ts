import assert from "node:assert/strict";
import { test } from "node:test";
import { isQuiet } from "./settings.ts";

const at = (h: number, m: number) => new Date(2026, 11, 21, h, m);

test("quiet hours can run past midnight", () => {
  const quiet = { on: true, from: "22:00", to: "08:00" };
  assert.equal(isQuiet(quiet, at(21, 59)), false);
  assert.equal(isQuiet(quiet, at(22, 0)), true);
  assert.equal(isQuiet(quiet, at(3, 0)), true);
  assert.equal(isQuiet(quiet, at(8, 0)), false);
  assert.equal(isQuiet({ ...quiet, on: false }, at(3, 0)), false);
});

test("quiet hours within a day", () => {
  const quiet = { on: true, from: "12:30", to: "13:30" };
  assert.equal(isQuiet(quiet, at(13, 0)), true);
  assert.equal(isQuiet(quiet, at(14, 0)), false);
});
