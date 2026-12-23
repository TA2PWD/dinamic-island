import assert from "node:assert/strict";
import { test } from "node:test";
import type { Incoming, IslandEvent } from "./catalogue.ts";
import { EMPTY, MAX_WAIT_MS, changeMode, clearMissed, receive, release, tick, traceOf, type EventState } from "./queue.ts";

const offline: IslandEvent = { kind: "offline" };
const online: IslandEvent = { kind: "online" };
const low = (percent: number): IslandEvent => ({ kind: "battery-low", percent });
const caps: IslandEvent = { kind: "caps-lock", on: true };
const get = (state: EventState, event: Incoming, now: number) => receive(state, event, now, []);
const shown = (state: EventState) => state.current?.event.kind ?? null;

test("an event shows for its time, then leaves", () => {
  const state = get(EMPTY, low(20), 0);
  assert.equal(shown(tick(state, 4_999)), "battery-low");
  assert.equal(shown(tick(state, 5_000)), null);
  assert.equal(traceOf(tick(state, 5_000)), null);
});

test("a higher rank goes first and the other comes back", () => {
  let state = get(get(EMPTY, low(20), 0), offline, 1_000);
  assert.equal(shown(state), "offline");
  state = tick(state, 4_000);
  assert.equal(shown(state), "battery-low");
  assert.equal(state.current?.until, 9_000);
});

test("a lower rank waits its turn", () => {
  const state = get(get(EMPTY, offline, 0), low(20), 1_000);
  assert.equal(shown(state), "offline");
  assert.equal(shown(tick(state, 3_000)), "battery-low");
});

test("an instant event covers any other, and is not covered", () => {
  let state = get(get(EMPTY, offline, 0), caps, 500);
  assert.equal(shown(state), "caps-lock");
  state = get(state, low(5), 600);
  assert.equal(shown(state), "caps-lock");
  assert.equal(shown(tick(state, 1_500)), "offline");
});

test("the same event again replaces the old one", () => {
  const state = get(get(EMPTY, caps, 0), { kind: "caps-lock", on: false }, 500);
  assert.deepEqual(state.current?.event, { kind: "caps-lock", on: false });
  assert.equal(state.current?.until, 1_500);
  assert.equal(state.waiting.length, 0);
});

test("offline leaves a trace until the connection is back", () => {
  let state = tick(get(EMPTY, offline, 0), 3_000);
  assert.deepEqual(traceOf(state), { kind: "offline" });
  state = get(state, online, 10_000);
  assert.equal(shown(state), "online");
  assert.equal(traceOf(state), null);
});

test("coming back online takes a waiting offline capsule away", () => {
  const state = get(get(changeMode(EMPTY, "open", 0), offline, 1), online, 2);
  assert.deepEqual(state.waiting.map((e) => e.event.kind), ["online"]);
});

test("a critical battery stays in the notch until charging", () => {
  let state = get(EMPTY, low(9), 0);
  assert.deepEqual(traceOf(state), { kind: "battery", percent: 9 });
  state = get(state, { kind: "battery-level", percent: 8 }, 50);
  assert.deepEqual(traceOf(state), { kind: "battery", percent: 8 });
  assert.equal(traceOf(get(EMPTY, { kind: "battery-level", percent: 8 }, 50)), null);
  state = get(state, { kind: "charging", percent: 9 }, 100);
  assert.equal(shown(state), "charging");
  assert.equal(traceOf(state), null);
});

test("while hidden, events are kept and told once it is back", () => {
  let state = changeMode(EMPTY, "hidden", 0);
  state = get(get(get(state, low(20), 1), caps, 2), offline, 3);
  assert.equal(shown(state), null);
  state = changeMode(state, "show", 10_000);
  assert.deepEqual(state.current?.event, { kind: "missed", count: 2 });
  assert.deepEqual(traceOf(get(tick(state, 18_000), online, 18_001)), { kind: "missed", count: 2 });
  assert.equal(traceOf(get(clearMissed(state), online, 18_001)), null);
});

test("quiet hours let only the important through", () => {
  const quiet = changeMode(EMPTY, "quiet", 0);
  assert.equal(shown(get(quiet, low(20), 1)), null);
  assert.equal(get(quiet, low(20), 1).missed.length, 1);
  assert.equal(shown(get(quiet, low(9), 1)), "battery-low");
  const afterOpen = changeMode(get(changeMode(quiet, "open", 1), low(20), 2), "quiet", 3);
  assert.equal(shown(afterOpen), null);
  assert.equal(afterOpen.missed.length, 1);
});

test("while open, events wait; one that waits too long is missed", () => {
  const open = get(changeMode(EMPTY, "open", 0), low(20), 0);
  assert.equal(shown(open), null);
  assert.equal(shown(changeMode(open, "show", MAX_WAIT_MS)), "battery-low");
  const late = changeMode(open, "show", MAX_WAIT_MS + 1);
  assert.equal(shown(late), null);
  assert.equal(late.missed.length, 1);
});

test("an event turned off neither shows nor leaves a trace", () => {
  const state = receive(EMPTY, offline, 0, ["offline"]);
  assert.equal(shown(state), null);
  assert.equal(traceOf(state), null);
  const wasOffline = tick(get(EMPTY, offline, 0), 3_000);
  assert.equal(traceOf(receive(wasOffline, online, 4_000, ["online"])), null);
});

test("a capsule stays a moment after the pointer leaves it", () => {
  const state = release(get(EMPTY, caps, 0), 5_000);
  assert.equal(shown(tick(state, 5_999)), "caps-lock");
  assert.equal(shown(tick(state, 6_000)), null);
});
