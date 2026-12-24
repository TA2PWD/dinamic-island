import assert from "node:assert/strict";
import { test } from "node:test";
import { clockAt, clockDate, clockDay, clockHour, clockPieces, clockTime, clockUntil, isWeekend, weekOf } from "./clock.ts";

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

test("a time inside a sentence takes the Turkish ending of the last number said", () => {
  const at = (h: number, m: number, hour12 = false) => clockAt(new Date(2026, 11, 21, h, m), "tr", hour12);
  assert.deepEqual([at(20, 22), at(21, 29), at(20, 12), at(9, 40), at(9, 5)], ["20.22'de", "21.29'da", "20.12'de", "09.40'ta", "09.05'te"]);
  assert.deepEqual([at(20, 0), at(0, 0), at(19, 0), at(20, 30), at(20, 50)], ["20.00'de", "00.00'da", "19.00'da", "20.30'da", "20.50'de"]);
  assert.match(at(20, 0, true), /8\.00'de$/);
  assert.equal(clockAt(new Date(2026, 11, 21, 20, 22), "en", false), "20:22");
});

test("until a time has a Turkish ending of its own", () => {
  const until = (h: number, m = 0) => clockUntil(new Date(2026, 11, 21, h, m), "tr", false);
  assert.deepEqual([until(2), until(0), until(20), until(6), until(9), until(23, 30)], ["02.00'ye", "00.00'a", "20.00'ye", "06.00'ya", "09.00'a", "23.30'a"]);
  assert.equal(clockUntil(new Date(2026, 11, 21, 2), "en", false), "02:00");
});

test("the hour alone", () => {
  const nine = new Date(2026, 11, 21, 21);
  assert.deepEqual([clockHour(nine, "tr", false), clockHour(nine, "tr", true), clockHour(nine, "en", true)], ["21", "ÖS 9", "9 pm"]);
  assert.equal(clockHour(new Date(2026, 11, 21, 0), "en", false), "00");
});

test("the week begins on Monday, also on a Sunday and over the end of a year", () => {
  const days = (at: Date) => weekOf(at).map((day) => day.getDate());
  assert.deepEqual(days(now), [21, 22, 23, 24, 25, 26, 27]);
  assert.deepEqual(days(new Date(2026, 11, 27, 23, 59)), [21, 22, 23, 24, 25, 26, 27]);
  assert.deepEqual(days(new Date(2027, 0, 1)), [28, 29, 30, 31, 1, 2, 3]);
  assert.deepEqual(weekOf(now).map(isWeekend), [false, false, false, false, false, true, true]);
});
