import assert from "node:assert/strict";
import { test } from "node:test";
import { clockDate, clockDay, clockPieces, clockTime } from "./clock.ts";

const now = new Date(2026, 11, 21, 20, 9);

test("the closed island reads as in the design", () => {
  assert.equal(clockTime(now, "tr", false), "20:09");
  assert.equal(clockDay(now, "tr"), "Pzt 21 Ara");
  assert.equal(clockDate(now, "tr"), "21 Aralık Pazartesi");
});

test("in English the weekday comes first", () => {
  assert.equal(clockTime(now, "en", false), "20:09");
  assert.equal(clockTime(new Date(2026, 11, 21, 0, 5), "en", false), "00:05");
  assert.equal(clockDay(now, "en"), "Mon 21 Dec");
  assert.equal(clockDate(now, "en"), "Monday 21 December");
});

test("a clock of 12 hours", () => {
  const midnight = new Date(2026, 11, 21, 0, 5);
  assert.equal(clockTime(now, "tr", true), "ÖS 8:09");
  assert.equal(clockTime(midnight, "tr", true), "ÖÖ 12:05");
  assert.equal(clockTime(now, "en", true), "8:09 pm");
  assert.equal(clockTime(midnight, "en", true), "12:05 am");
});

test("the sign for the half of the day stands apart, on the side its language puts it", () => {
  assert.deepEqual(clockPieces(now, "tr"), [
    { text: "ÖS", sign: true },
    { text: "8:09", sign: false },
  ]);
  assert.deepEqual(clockPieces(now, "en"), [
    { text: "8:09", sign: false },
    { text: "pm", sign: true },
  ]);
});
