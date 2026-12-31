import assert from "node:assert/strict";
import { test } from "node:test";
import { setLanguage } from "../i18n/index.ts";
import type { Timer } from "../timers/state.ts";
import { describe } from "./describe.ts";

const setup = { focus: 25, shortBreak: 5, longBreak: 15, rounds: 4 };
const over = (name: string | null, focus: Timer["focus"] = null): Timer => ({ id: 1, name, set: 1_500_000, length: 1_500_000, run: { state: "over", at: 0 }, focus });
const timeUp = (timer: Timer, late = 0) => describe({ kind: "time-up", id: 1, timer, late });
const doing = (phase: "work" | "shortBreak", round: number) => describe({ kind: phase === "work" ? "focus-over" : "time-up", id: 1, timer: over(null, { phase, round, setup }), late: 0 });

test("a timer that ended tells its length, or how long ago it was", () => {
  setLanguage("tr");
  const oven = over("Fırın");
  assert.equal(timeUp(oven).detail, "Fırın, 25 dk");
  assert.equal(timeUp(oven, 12 * 60_000).detail, "Fırın, 12 dk önce");
  assert.equal(timeUp(oven, 20_000).detail, "Fırın, az önce");
});

test("what began by itself tells of both, and the last minute of the whole length", () => {
  setLanguage("tr");
  const running = (length: number, focus: Timer["focus"], name: string | null = null): Timer => ({ id: 1, name, set: length, length, run: { state: "running", ends: 0 }, focus });
  const told = (kind: "break-began" | "round-began" | "last-minute", timer: Timer) => {
    const { title, detail, tone } = describe({ kind, id: 1, timer });
    return [title, detail, tone];
  };
  assert.deepEqual(told("break-began", running(300_000, { phase: "shortBreak", round: 3, setup })), ["Odak bitti", "5 dk mola başladı", "success"]);
  assert.deepEqual(told("round-began", running(1_500_000, { phase: "work", round: 4, setup })), ["Mola bitti", "4. tur başladı", "progress"]);
  assert.deepEqual(told("last-minute", running(1_500_000, null, "Fırın")), ["1 dk kaldı", "Fırın, 25 dk", "progress"]);
});

test("the capsule's buttons follow the focus session", () => {
  const actions = (phase: "work" | "shortBreak", round: number) => doing(phase, round).buttons?.map((button) => button.act?.do);
  assert.deepEqual(actions("work", 3), ["next-round", "take-break"]);
  assert.deepEqual(actions("work", 4), ["stop", "take-break"]);
  assert.deepEqual(actions("shortBreak", 3), ["next-round"]);
  assert.deepEqual(timeUp(over(null)).buttons?.map((button) => button.act?.do), ["stop"]);
});
