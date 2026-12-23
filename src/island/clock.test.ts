import assert from "node:assert/strict";
import { test } from "node:test";
import { clockDay, clockTime } from "./clock.ts";

test("the closed island reads as in the design", () => {
  const now = new Date(2026, 11, 21, 20, 9);
  assert.equal(clockTime(now), "20:09");
  assert.equal(clockDay(now), "Pzt 21 Ara");
});
