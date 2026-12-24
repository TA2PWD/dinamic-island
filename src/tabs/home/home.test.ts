import assert from "node:assert/strict";
import { test } from "node:test";
import { NONE as NO_BATTERIES, ringsOf, type Batteries } from "../../batteries/state.ts";
import { NONE, PAUSED_TRACE_MS, type Music } from "../../music/state.ts";
import { lowerCard } from "./card.ts";

const computer = { percent: 87, pluggedIn: false };
const headphones = { kind: "headphones", name: "Buds", percent: 80 } as const;
const mouse = { kind: "mouse", name: "Mouse", percent: 18 } as const;
const all: Batteries = { computer, devices: [headphones, mouse] };

test("the computer's battery comes first, and at most three are shown", () => {
  const rings = ringsOf({ ...all, devices: [...all.devices, { kind: "other", name: "Pen", percent: 50 }] });
  assert.deepEqual(rings.map(({ kind, low }) => [kind, low]), [["computer", false], ["headphones", false], ["mouse", true]]);
  assert.deepEqual(ringsOf(NO_BATTERIES), []);
});

test("a computer on its charger is not low", () => {
  assert.equal(ringsOf({ computer: { percent: 20, pluggedIn: false }, devices: [] })[0].low, true);
  assert.equal(ringsOf({ computer: { percent: 20, pluggedIn: true }, devices: [] })[0].low, false);
});

const song = { title: "Sürahi", artist: "Sagopa Kajmer", album: "", length: 200_000 };
const music: Music = { ...NONE, song, here: true, playing: true };
const rings = ringsOf(all);

test("the lower card shows what plays, a video too, then for a while the paused song, then the batteries", () => {
  assert.equal(lowerCard(music, rings, 0), "music");
  assert.equal(lowerCard({ ...music, isMusic: false }, rings, 0), "music");
  const paused = { ...music, playing: false, pausedAt: 1_000 };
  assert.equal(lowerCard(paused, rings, 1_000 + PAUSED_TRACE_MS - 1), "music");
  assert.equal(lowerCard(paused, rings, 1_000 + PAUSED_TRACE_MS), "batteries");
  assert.equal(lowerCard({ ...music, here: false, playing: false }, rings, 0), "batteries");
});

test("without a battery the last song stays, and without a song nothing plays", () => {
  assert.equal(lowerCard({ ...music, here: false, playing: false }, [], 0), "music");
  assert.equal(lowerCard(NONE, [], 0), "nothing");
});
