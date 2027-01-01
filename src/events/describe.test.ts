import assert from "node:assert/strict";
import { test } from "node:test";
import { setLanguage } from "../i18n/index.ts";
import type { IslandEvent } from "./catalogue.ts";
import { describeCapsule, hasButtons as hasOn } from "./describe.ts";

const hasButtons = (event: IslandEvent) => hasOn({ event, more: [] });

test("which capsules have buttons", () => {
  setLanguage("tr");
  const meeting = { kind: "event-soon", key: "a", title: "Toplantı", start: 0, minutes: 10 } as const;
  assert.equal(hasButtons({ kind: "offline" }), false);
  assert.equal(hasButtons({ kind: "charging", percent: 40 }), false);
  assert.equal(hasButtons({ ...meeting, join: false }), false);
  assert.equal(hasButtons({ ...meeting, join: true }), true);
  assert.equal(hasButtons({ kind: "missed", count: 2 }), true);
});

test("several of a kind are one capsule, without buttons", () => {
  const broken = (repo: string, run: number): IslandEvent => ({ kind: "github-broken", thing: `run:${run}`, run, name: "CI", repo, branch: "main" });
  const more = [broken("deniz/api", 2), broken("deniz/web", 3)].map((event, id) => ({ id, event, at: 0 }));
  const told = { event: broken("deniz/web", 1), more };
  setLanguage("tr");
  const { title, detail } = describeCapsule(told);
  assert.deepEqual([title, detail], ["3 çalışma kırıldı", "deniz/web, deniz/api"]);
  setLanguage("en");
  assert.equal(describeCapsule(told).title, "3 runs broke");
  setLanguage("tr");
  assert.equal(hasOn(told), false);
  assert.equal(hasOn({ ...told, more: [] }), true);
});
