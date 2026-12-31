import assert from "node:assert/strict";
import { test } from "node:test";
import { RULER } from "../../assets/theme/ruler.ts";
import type { Timer } from "../../timers/state.ts";
import { ROUNDS, flowMs, linesAt, scaleForRunning, scaleForSetting, settleOn, step } from "./ruler.ts";
import { isTooLong, readTime } from "../../timers/typed.ts";
import { frontOf, kindOf, placeOf, seenAfter } from "./view.ts";

const NOW = new Date(2026, 11, 21, 20, 10, 30);
const minutes = (typed: string) => {
  const read = readTime(typed, NOW);
  return read === null ? null : read / 60_000;
};

test("a length can be typed in both languages", () => {
  const same: [string, number][] = [
    ["90", 90], ["1 sa 20 dk", 80], ["1 SAAT 20 DAKİKA", 80], ["1h20", 80], ["1 h 20 min", 80], ["1,5 sa", 90], ["1.5 hours", 90],
    ["45dk", 45], [" 5 min ", 5], ["2 sa", 120], ["1:20", 80], ["1.05", 65],
  ];
  for (const [typed, length] of same) assert.equal(minutes(typed), length, typed);
});

test("an end can be typed, and is the next time the clock shows it", () => {
  for (const typed of ["21.30'a kadar", "21.30’a kadar", "21:30 a kadar", "21.30 kadar", "until 21:30", "until 9.30 pm", "until 9:30", "9.30'a kadar"])
    assert.equal(minutes(typed), 79.5, typed);
  assert.equal(minutes("until 9"), 49.5);
  assert.equal(minutes("9'a kadar"), 49.5);
  assert.equal(minutes("7'ye kadar"), 10 * 60 + 49.5);
  assert.equal(minutes("until 20:10"), 24 * 60 - 0.5);
});

test("what is no time is refused", () => {
  for (const typed of ["", "0", "tea", "until", "until 25:00", "1 sa 20 dk 5", "until 13 pm", "-5"]) assert.equal(minutes(typed), null, typed);
  assert.equal(isTooLong(180 * 60_000), false);
  assert.equal(isTooLong(readTime("3 h 1 min", NOW)!), true);
});

test("the ruler counts minutes up to an hour, then 5 minutes, and a short timer 10 seconds", () => {
  assert.deepEqual([scaleForSetting(60).name, scaleForSetting(65).name], ["minutes", "long"]);
  assert.deepEqual([scaleForRunning(2, 3).name, scaleForRunning(12, 25).name, scaleForRunning(80, 90).name], ["short", "minutes", "long"]);
});

test("the chosen time is under the marker, and the lines stay on the ruler", () => {
  for (const [at, scale] of [[25, scaleForSetting(25)], [180, scaleForSetting(180)], [4, ROUNDS]] as const) {
    const lines = linesAt(at, scale);
    assert.equal(lines.find((line) => Math.abs(line.value - at) < 1e-6)?.x, RULER.width / 2);
    assert.ok(lines.every(({ x, value, blank }) => x > 0 && x < RULER.width && blank === (value < scale.min || value > scale.max)));
  }
  assert.equal(linesAt(4, ROUNDS).length, 8);
  const counted = linesAt(2, scaleForRunning(2, 3), 3).filter((line) => !line.blank);
  assert.deepEqual([counted[0]?.value, counted.at(-1)?.value], [0, 3]);
});

test("the ruler runs from end to end whatever the time, blank lines without numbers included", () => {
  const rulers = [linesAt(0, scaleForSetting(1)), linesAt(5, scaleForSetting(5)), linesAt(180, scaleForSetting(180)), linesAt(13 / 6, scaleForRunning(13 / 6, 3), 3)];
  for (const lines of rulers) {
    assert.ok(lines[0]!.x < RULER.gap + RULER.line.width && lines.at(-1)!.x > RULER.width - RULER.gap - RULER.line.width);
    assert.ok(lines.every(({ blank, long }) => !(blank && long)));
  }
});

test("the ruler is drawn lightly to multiples of 5", () => {
  const scale = scaleForSetting(25);
  assert.deepEqual([24.3, 24.2, 25.7, 25.8, 22.4].map((at) => settleOn(at, scale)), [25, 24, 25, 26, 22]);
  assert.equal(settleOn(0.2, scale), 1);
  assert.equal(settleOn(67, scaleForSetting(65)), 65);
});

test("the wheel crosses the hour and stops at the ends", () => {
  assert.equal(step(60, 1, scaleForSetting(60)), 61);
  assert.equal(step(180, 1, scaleForSetting(180)), 180);
  assert.equal(step(1, -1, scaleForSetting(1)), 1);
  assert.equal(step(8, 1, ROUNDS), 8);
});

const timer = (id: number, run: Timer["run"]): Timer => ({ id, name: null, set: 1, length: 1, run, focus: null });

test("the large number shows the chosen timer, and one that ends comes first", () => {
  const [one, two] = [timer(1, { state: "running", ends: 900 }), timer(2, { state: "running", ends: 500 })];
  assert.equal(frontOf([one, two], { show: "newest", at: 0 }), two);
  assert.equal(frontOf([one, two], { show: 1, at: 100 }), one);
  assert.equal(frontOf([one, two], { show: "setting", at: 100 }), null);
  const over = timer(2, { state: "over", at: 500 });
  assert.equal(frontOf([one, over], { show: "setting", at: 100 }), over);
  assert.equal(frontOf([one, over], { show: 1, at: 600 }), one);
  assert.equal(frontOf([], { show: 1, at: 0 }), null);
});

test("a timer that is being started comes once it is there, and no other in its place", () => {
  const [one, two] = [timer(3, { state: "running", ends: 900 }), timer(4, { state: "running", ends: 500 })];
  assert.equal(frontOf([one], { show: { after: 3 }, at: 0 }), null);
  assert.equal(frontOf([one, two], { show: { after: 3 }, at: 0 }), two);
});

test("a timer that goes back to a chip takes the place of the chosen one", () => {
  const all = [1, 2, 3].map((id) => timer(id, { state: "running", ends: id }));
  const first = seenAfter({ front: null, chips: [], turn: 0 }, all, 3);
  assert.deepEqual(first, { front: 3, chips: [1, 2], turn: 0 });
  assert.equal(seenAfter(first, all, 3), first);
  const chosen = seenAfter(first, all, 1);
  assert.deepEqual(chosen, { front: 1, chips: [3, 2], turn: 1 });
  assert.deepEqual(seenAfter(chosen, all.slice(0, 2), 1), { front: 1, chips: [2], turn: 1 });
  // One that was just started was no chip.
  assert.deepEqual(seenAfter({ front: 1, chips: [2], turn: 1 }, all, 3), { front: 3, chips: [2, 1], turn: 1 });
});

test("the texts of a session stand one after the other, each with its buttons", () => {
  const setup = { focus: 25, shortBreak: 5, longBreak: 15, rounds: 4 };
  const at = (phase: "work" | "shortBreak" | "longBreak", round: number, over = false): Timer => ({
    ...timer(1, over ? { state: "over", at: 0 } : { state: "running", ends: 1 }),
    focus: { phase, round, setup },
  });
  const session = [at("work", 1), at("work", 1, true), at("shortBreak", 1), at("shortBreak", 1, true), at("work", 2), at("longBreak", 4), at("longBreak", 4, true)];
  assert.deepEqual(session.map(kindOf), ["run", "ask", "break", "ready", "run", "break", "over"]);
  const places = [...session, timer(2, { state: "running", ends: 1 })].map(placeOf);
  assert.deepEqual(places, places.toSorted((a, b) => a - b));
  assert.equal(new Set(places).size, places.length);
});

test("the ruler of a running timer is drawn as often as it can be seen to move", () => {
  assert.deepEqual([scaleForRunning(2, 3), scaleForRunning(12, 25), scaleForRunning(80, 90)].map((scale) => Math.round(flowMs(scale, 0.12))), [104, 626, 1000]);
});
