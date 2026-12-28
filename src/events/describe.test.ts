import assert from "node:assert/strict";
import { test } from "node:test";
import { setLanguage } from "../i18n/index.ts";
import { hasButtons } from "./describe.ts";

test("only a capsule with buttons waits for a press", () => {
  setLanguage("tr");
  const meeting = { kind: "event-soon", key: "a", title: "Toplantı", start: 0, minutes: 10 } as const;
  assert.equal(hasButtons({ kind: "offline" }), false);
  assert.equal(hasButtons({ kind: "charging", percent: 40 }), false);
  assert.equal(hasButtons({ ...meeting, join: false }), false);
  assert.equal(hasButtons({ ...meeting, join: true }), true);
  assert.equal(hasButtons({ kind: "missed", count: 2 }), true);
});
