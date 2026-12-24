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

test("the capsule's buttons follow the focus session", () => {
  const actions = (phase: "work" | "shortBreak", round: number) => doing(phase, round).buttons?.map((button) => button.act?.do);
  assert.deepEqual(actions("work", 3), ["next-round", "take-break"]);
  assert.deepEqual(actions("work", 4), ["stop", "take-break"]);
  assert.deepEqual(actions("shortBreak", 3), ["next-round"]);
  assert.deepEqual(timeUp(over(null)).buttons?.map((button) => button.act?.do), ["stop"]);
});
