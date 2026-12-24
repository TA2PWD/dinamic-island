import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { setLanguage } from "../i18n/index.ts";
import { isFocusing, lastLaps, leftOf, roundBars, untilNextText, type Timer } from "./state.ts";
import { countdown, digits, nameOf, span } from "./text.ts";

afterEach(() => setLanguage("tr"));

const setup = { focus: 25, shortBreak: 5, longBreak: 15, rounds: 4 };
const focus = (phase: "work" | "shortBreak" | "longBreak", round: number, run: Timer["run"]): Timer => ({ id: 1, name: null, set: 1000, length: 1000, run, focus: { phase, round, setup } });

test("the time left", () => {
  assert.equal(leftOf(focus("work", 1, { state: "running", ends: 900 }), 400), 500);
  assert.equal(leftOf(focus("work", 1, { state: "running", ends: 900 }), 1000), 0);
  assert.equal(leftOf(focus("work", 1, { state: "paused", left: 70 }), 1000), 70);
});

test("the round's bars", () => {
  assert.deepEqual(roundBars(focus("work", 3, { state: "running", ends: 500 }), 0), [1, 1, 0.5, 0]);
  assert.deepEqual(roundBars(focus("shortBreak", 3, { state: "running", ends: 500 }), 0), [1, 1, 1, 0]);
});

test("only a running round counts as focusing", () => {
  assert.equal(isFocusing([focus("work", 1, { state: "running", ends: 1 })]), true);
  assert.equal(isFocusing([focus("work", 1, { state: "paused", left: 1 }), focus("shortBreak", 1, { state: "running", ends: 1 })]), false);
});

test("the last three laps, the running one first", () => {
  assert.deepEqual(lastLaps({ since: null, before: 0, laps: [] }, 0), []);
  assert.deepEqual(lastLaps({ since: 100, before: 50, laps: [10, 30, 45] }, 110), [
    { lap: 4, time: 15, running: true },
    { lap: 3, time: 15, running: false },
    { lap: 2, time: 20, running: false },
  ]);
});

test("times in words and digits", () => {
  assert.deepEqual([digits(1500), digits(4800), countdown(1), countdown(0)], ["25:00", "1:20:00", "00:01", "00:00"]);
  assert.deepEqual([span(45_000), span(1_500_000), span(3_600_000), span(4_800_000)], ["45 sn", "25 dk", "60 dk", "1 sa 20 dk"]);
  assert.deepEqual([untilNextText(90_000), untilNextText(120_000), untilNextText(1500)], [30_000, 60_000, 500]);
  assert.equal(nameOf(focus("longBreak", 4, { state: "over", at: 0 })), "Uzun mola");
  setLanguage("en");
  assert.equal(span(4_800_000), "1 h 20 min");
});
