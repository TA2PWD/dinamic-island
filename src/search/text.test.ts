import assert from "node:assert/strict";
import { test } from "node:test";
import { ago, dayAgo, meetingOf, timerText, titled, whenText } from "./text.ts";

const NOW = new Date(2026, 11, 30, 14, 0);
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

test("a moment is named by its day", () => {
  const at = (day: number, more?: object) => whenText(new Date(2026, 11, 30 + day, 9, 0), NOW, "tr", false, more);
  assert.deepEqual([-1, 0, 1, 4, 20].map((day) => at(day)), ["Dün 09.00", "Bugün 09.00", "Yarın 09.00", "Pazar 09.00", "19 Ocak 09.00"]);
  assert.equal(at(0, { inside: true }), "bugün 09.00");
  assert.equal(at(1, { timed: false }), "Yarın");
});

test("how long ago", () => {
  const days = (count: number) => dayAgo(NOW.getTime() - count * DAY, NOW, "tr");
  assert.deepEqual([-3, 0, 1, 2, 65, 400].map(days), ["bugün", "bugün", "dün", "2 gün önce", "2 ay önce", "geçen yıl"]);
  assert.equal(ago(NOW.getTime() - 5 * MINUTE, NOW, "tr"), "5 dakika önce");
  assert.equal(ago(NOW.getTime() - 130 * MINUTE, NOW, "tr"), "2 saat önce");
});

test("the length of a timer", () => {
  assert.deepEqual([25, 60, 90, 5.5, 150].map((minutes) => timerText(minutes * MINUTE, "odak")), [
    "25 dakikalık odak", "1 saatlik odak", "90 dakikalık odak", "05:30 odak", "2:30:00 odak",
  ]);
});

test("a title begins with a capital, unless it is written in its own way", () => {
  assert.deepEqual(["istanbul bileti", "iPhone al", "Kargo", "3 ekmek"].map((text) => titled(text, "tr")), ["İstanbul bileti", "iPhone al", "Kargo", "3 ekmek"]);
});

test("the service of a meeting", () => {
  assert.deepEqual(["https://meet.google.com/a", "https://us02web.zoom.us/j/1", "https://teams.live.com/meet/1", "https://ornek.com/", "x"].map(meetingOf), [
    "Google Meet", "Zoom", "Microsoft Teams", null, null,
  ]);
});
