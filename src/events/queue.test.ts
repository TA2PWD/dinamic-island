import assert from "node:assert/strict";
import { test } from "node:test";
import type { Note } from "../notes/state.ts";
import type { Timer } from "../timers/state.ts";
import { isImportant, rank, tabOf, type Incoming, type IslandEvent } from "./catalogue.ts";
import { EMPTY, MAX_WAIT_MS, answer, changeMode, clearMissed, receive, release, settle, takeBack, tick, traceOf, type EventState } from "./queue.ts";

const offline: IslandEvent = { kind: "offline" };
const online: IslandEvent = { kind: "online" };
const low = (percent: number): IslandEvent => ({ kind: "battery-low", percent });
const caps: IslandEvent = { kind: "caps-lock", on: true };
const get = (state: EventState, event: Incoming, now: number) => receive(state, event, now);
const shown = (state: EventState) => state.current?.event.kind ?? null;
/** All that the capsule on show tells of. */
const told = ({ current }: EventState) => (current ? [current, ...current.more].map(({ event }) => event) : []);
const broken = (run: number): IslandEvent => ({ kind: "github-broken", thing: `run:${run}`, run, name: "CI", repo: "deniz/web", branch: "main" });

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
  const state = receive(EMPTY, offline, 0, { off: ["offline"] });
  assert.equal(shown(state), null);
  assert.equal(traceOf(state), null);
  const wasOffline = tick(get(EMPTY, offline, 0), 3_000);
  assert.equal(traceOf(receive(wasOffline, online, 4_000, { off: ["online"] })), null);
});

test("a capsule stays a moment after the pointer leaves it", () => {
  const state = release(get(EMPTY, caps, 0), 5_000);
  assert.equal(shown(tick(state, 5_999)), "caps-lock");
  assert.equal(shown(tick(state, 6_000)), null);
});

const timer = (id: number, run: Timer["run"], phase?: "work" | "shortBreak"): Timer => ({
  id,
  name: null,
  set: 60_000,
  length: 60_000,
  run,
  focus: phase ? { phase, round: 1, setup: { focus: 25, shortBreak: 5, longBreak: 15, rounds: 4 } } : null,
});
const upEvent = (t: Timer): IslandEvent => ({ kind: "time-up", id: t.id, timer: t, late: 0 });

test("two timers that end together are told one after the other", () => {
  const [one, two] = [timer(1, { state: "over", at: 0 }), timer(2, { state: "over", at: 0 })];
  let state = get(get(EMPTY, upEvent(one), 0), upEvent(two), 10);
  assert.equal(state.waiting.length, 1);
  state = settle(state, [two], [], [], 1_000);
  assert.deepEqual(state.current?.event, upEvent(two), "the first was answered");
  assert.equal(shown(settle(state, [], [], [], 2_000)), null);
});

test("a timer that was set is no news once it has stopped", () => {
  const set = timer(1, { state: "running", ends: 60_000 });
  const state = get({ ...EMPTY, mode: "open" }, { kind: "timer-set", id: 1, timer: set }, 0);
  assert.equal(shown(changeMode(settle(state, [set], [], [], 5), "show", 10)), "timer-set");
  assert.equal(shown(changeMode(settle(state, [timer(1, { state: "paused", left: 5 })], [], [], 5), "show", 10)), null);
});

test("a last minute is told in quiet hours, and not once the island closes", () => {
  const running = timer(1, { state: "running", ends: 60_000 });
  const event: IslandEvent = { kind: "last-minute", id: 1, timer: running };
  assert.equal(shown(get({ ...EMPTY, mode: "quiet" }, event, 0)), "last-minute");
  assert.equal(shown(changeMode(get({ ...EMPTY, mode: "open" }, event, 0), "show", 10)), null);
});

test("a timer that ends is told in quiet hours, and kept when the island is hidden", () => {
  const over = upEvent(timer(1, { state: "over", at: 0 }));
  assert.equal(shown(get({ ...EMPTY, mode: "quiet" }, over, 0)), "time-up");
  assert.equal(get({ ...EMPTY, mode: "hidden" }, over, 0).missed.length, 1);
});

test("the notch shows the question about the break, then the timer that ends first", () => {
  const question = timer(1, { state: "over", at: 0 }, "work");
  const [late, soon] = [timer(2, { state: "running", ends: 900 }), timer(3, { state: "running", ends: 500 })];
  assert.deepEqual(traceOf(EMPTY, [late, question, soon]), { kind: "break-question", timer: question });
  assert.deepEqual(traceOf(EMPTY, [late, soon]), { kind: "timer", timer: soon });
  assert.equal(traceOf(get(EMPTY, offline, 0), [soon])?.kind, "offline");
  assert.equal(traceOf(EMPTY, [timer(1, { state: "over", at: 0 }, "shortBreak"), timer(2, { state: "paused", left: 5 })]), null);
});

test("wind and frost go before coming back online, and rain is missed in quiet hours", () => {
  const frost: IslandEvent = { kind: "frost", place: null, offset: 0, at: 0, temperature: -2, fahrenheit: false };
  const rain: IslandEvent = { kind: "rain", place: null, offset: 0, snow: false, start: 0, end: null };
  assert.equal(shown(get(get(EMPTY, online, 0), frost, 1)), "frost");
  assert.equal(shown(get(get(EMPTY, online, 0), rain, 1)), "online");
  const quiet = get(changeMode(EMPTY, "quiet", 0), rain, 1);
  assert.equal(shown(quiet), null);
  assert.deepEqual(quiet.missed.map((entry) => entry.event.kind), ["rain"]);
});

test("music tells only of now: one replaces the other, and none waits behind the open island", () => {
  const started: IslandEvent = { kind: "music-started", title: "Nefret", artist: "Ezhel" };
  const paused: IslandEvent = { kind: "music-paused", title: "Nefret" };
  let state = get(get(EMPTY, started, 0), paused, 1_000);
  assert.equal(shown(state), "music-paused");
  assert.equal(shown(tick(state, 3_000)), null);

  state = get(changeMode(EMPTY, "open", 0), started, 0);
  assert.equal(shown(changeMode(state, "show", 100)), null);
  // It waited behind another when the island opened.
  state = get(get(EMPTY, offline, 0), started, 100);
  assert.equal(shown(changeMode(changeMode(state, "open", 200), "show", 300)), null);
  assert.deepEqual(get(changeMode(EMPTY, "quiet", 0), started, 0).missed, []);
});

test("the trace of the music comes last, and goes with its event", () => {
  assert.deepEqual(traceOf(EMPTY, [], "playing"), { kind: "music", playing: true });
  assert.deepEqual(traceOf(EMPTY, [], "paused", ["music-started"]), { kind: "music", playing: false });
  assert.equal(traceOf(EMPTY, [], "playing", ["music-started"]), null);
  assert.deepEqual(traceOf(get(EMPTY, offline, 0), [], "playing"), { kind: "offline" });
});

test("two events of the calendar both have their turn, in quiet hours too", () => {
  const soon = (key: string): IslandEvent => ({ kind: "event-soon", key, title: key, start: 600_000, minutes: 10, join: false });
  let state = changeMode(EMPTY, "quiet", 0);
  state = get(get(get(state, soon("a"), 0), soon("b"), 0), soon("b"), 0);
  assert.equal(shown(state), "event-soon");
  assert.equal(state.waiting.length, 1);
  // It is not an event of a timer: a change of those leaves it alone.
  assert.equal(shown(settle(state, [], [], [], 0)), "event-soon");
  assert.equal(shown(tick(tick(state, 5_000), 10_000)), null);
});

const note = (id: number, asks: boolean): Note => ({
  id,
  title: `n${id}`,
  text: "",
  tag: null,
  at: 0,
  repeat: null,
  done: null,
  made: 0,
  files: [],
  snoozed: null,
  asks,
});

test("two notes are reminded of one after the other, and an answered one goes", () => {
  const due = (id: number): IslandEvent => ({ kind: "note-due", note: id, title: `n${id}`, at: 0 });
  let state = get(get(changeMode(EMPTY, "quiet", 0), due(1), 0), due(2), 10);
  assert.equal(state.waiting.length, 1);
  state = settle(state, [], [note(1, false), note(2, true)], [], 1_000);
  assert.deepEqual(state.current?.event, due(2));
  assert.equal(shown(settle(state, [], [], [], 2_000)), null);
  assert.equal(get({ ...EMPTY, mode: "hidden" }, due(1), 0).missed.length, 1);
});

test("the notch counts the notes that wait for an answer, before a timer", () => {
  const running = timer(1, { state: "running", ends: 500 });
  const notes = [note(1, true), note(2, false), note(3, true)];
  assert.deepEqual(traceOf(EMPTY, [running], undefined, [], notes), { kind: "notes", count: 2 });
  assert.equal(traceOf(EMPTY, [running], undefined, ["note-due"], notes)?.kind, "timer");
  assert.equal(traceOf(get(EMPTY, offline, 0), [], undefined, [], notes)?.kind, "offline");
});

test("a request for a permission stays until it is answered, whatever happens to the island", () => {
  const asks = (request: number): IslandEvent => ({ kind: "claude-permission", request, project: "p", tool: "Bash", file: null, text: "ls", whole: true });
  const open = (id: number) => ({ id, project: "p", folder: "p", tool: "Bash", file: null, text: "ls", whole: true, at: 0, session: "a" });
  const late = 10 * MAX_WAIT_MS;
  let state = get(get(changeMode(EMPTY, "quiet", 0), asks(1), 0), asks(2), 0);
  assert.equal(shown(tick(state, late)), "claude-permission");
  for (const mode of ["open", "hidden"] as const) {
    const back = changeMode(changeMode(state, mode, 1), "show", late);
    assert.deepEqual(back.current?.event, asks(1));
    assert.equal(back.missed.length, 0);
  }
  assert.deepEqual(changeMode(get(changeMode(EMPTY, "hidden", 0), asks(1), 0), "show", late).current?.event, asks(1));
  state = settle(state, [], [], [open(2)], late);
  assert.deepEqual(state.current?.event, asks(2));
  assert.equal(shown(settle(state, [], [], [], late)), null);
});

test("what Claude Code does shows in the notch, after a timer and before what was missed", () => {
  const missed = { ...EMPTY, missed: [{ id: 1, event: { kind: "claude-done", session: "a", project: "p", files: 0 } as const, at: 0 }] };
  assert.deepEqual(traceOf(missed, [], null, [], [], 2), { kind: "claude", running: 2 });
  assert.equal(traceOf(missed, [], null, ["claude-running"], [], 2)?.kind, "missed");
  assert.equal(traceOf(missed, [], null, [], [], 0)?.kind, "missed");
});

test("two sessions that are done are one capsule, and one that is done again counts only once", () => {
  const done = (session: string): IslandEvent => ({ kind: "claude-done", session, project: "p", files: 1 });
  const state = get(get(get(EMPTY, done("a"), 0), done("b"), 1), done("b"), 2);
  assert.deepEqual(told(state), [done("b"), done("a")]);
  assert.equal(state.waiting.length, 0);
  assert.equal(tabOf(done("a")), "claude-code");
});

test("an answered capsule leaves, and the next one comes", () => {
  const full: IslandEvent = { kind: "memory-full", percent: 92, most: null, bytes: 0 };
  const hung: IslandEvent = { kind: "app-hung", app: "a", name: "A", seconds: 30 };
  const state = get(get(EMPTY, hung, 0), full, 100);
  assert.equal(shown(state), "app-hung");
  assert.equal(shown(answer(state, 200)), "memory-full");
  assert.deepEqual(answer(answer(state, 200), 300).missed, []);
  // The timer itself says when it has been answered.
  const over = get(EMPTY, upEvent(timer(1, { state: "over", at: 0 })), 0);
  assert.equal(answer(over, 100), over);
});

test("several of a kind that wait come as one capsule, and go back as they were when it is covered", () => {
  let state = [1, 2].reduce((state, run) => get(state, broken(run), run), get(EMPTY, offline, 0));
  assert.equal(state.waiting.length, 2);
  state = tick(state, 3_000);
  assert.deepEqual(told(state), [broken(1), broken(2)]);
  // One more starts its time again.
  state = get(state, broken(3), 5_000);
  assert.deepEqual([told(state).length, state.current?.until], [3, 15_000]);
  state = get(state, offline, 6_000);
  assert.deepEqual([shown(state), state.waiting.length], ["offline", 3]);
  assert.equal(told(tick(state, 9_000)).length, 3);
});

test("two that wait for an answer are never one capsule", () => {
  const asks = (session: string): IslandEvent => ({ kind: "claude-asks", session, project: "p", about: "plan" });
  const state = get(get(EMPTY, asks("a"), 0), asks("b"), 1);
  assert.deepEqual([told(state), state.waiting.length], [[asks("a")], 1]);
});

test("what happens in the tab on show is not told again, unless it waits for an answer", () => {
  const open = changeMode(EMPTY, "open", 0);
  const asks: IslandEvent = { kind: "claude-asks", session: "a", project: "p", about: "question" };
  assert.equal(receive(open, broken(1), 0, { viewed: "github" }).waiting.length, 0);
  assert.equal(receive(open, broken(1), 0, { viewed: "github", onlyMissed: ["github-broken"] }).missed.length, 0);
  assert.equal(receive(open, broken(1), 0, { viewed: "music" }).waiting.length, 1);
  assert.equal(receive(open, offline, 0, { viewed: null }).waiting.length, 1);
  assert.equal(receive(open, asks, 0, { viewed: "claude-code" }).waiting.length, 1);
});

test("an event can go only to the missed list", () => {
  const onlyMissed = ["github-broken", "caps-lock", "offline"];
  let state = receive(EMPTY, broken(1), 0, { onlyMissed });
  state = receive(state, broken(1), 1, { onlyMissed });
  assert.deepEqual([shown(state), state.missed.length, traceOf(state)?.kind], [null, 1, "missed"]);
  // Not worth keeping, so it is only silent.
  assert.equal(receive(EMPTY, caps, 0, { onlyMissed }).missed.length, 0);
  // The trace is a fact of its own.
  assert.equal(traceOf(receive(EMPTY, offline, 0, { onlyMissed }))?.kind, "offline");
});

test("an event is taken back wherever it is, once the user has gone to its window", () => {
  const numbered = (run: number) => ({ ...broken(run), told: run });
  const state = get(get(EMPTY, numbered(1), 0), numbered(2), 1);
  assert.deepEqual(told(takeBack(state, 2, 10)), [broken(1)]);
  assert.equal(shown(takeBack(takeBack(state, 2, 10), 1, 20)), null);
  assert.equal(takeBack(get(get(EMPTY, offline, 0), numbered(1), 1), 1, 10).waiting.length, 0);
  // The capsule that counts the missed ones counts again, and goes with the last.
  const hidden = [1, 2].reduce((state, run) => get(state, numbered(run), run), changeMode(EMPTY, "hidden", 0));
  const back = changeMode(hidden, "show", 10);
  assert.deepEqual(back.current?.event, { kind: "missed", count: 2 });
  const fewer = takeBack(back, 1, 20);
  assert.deepEqual([fewer.current?.event, fewer.missed.length], [{ kind: "missed", count: 1 }, 1]);
  assert.equal(shown(takeBack(fewer, 2, 30)), null);
});

test("a lost tailnet and a silent exit node are told in quiet hours, files and the key are not", () => {
  const events: IslandEvent[] = [
    { kind: "tailscale-key", device: "deniz-pc", tailnet: "sirket", expires: 0 },
    { kind: "tailscale-files", arrival: 1, name: "a.pdf", count: 1, bytes: 1 },
    { kind: "tailscale-exit-down", device: "frankfurt-exit" },
    { kind: "tailscale-lost" },
  ];
  assert.deepEqual(events.map(isImportant), [false, false, true, true]);
  assert.deepEqual(events.map(rank), [3.5, 3.2, 0.7, 0.5]);
  assert.ok(events.every((event) => tabOf(event) === "tailscale"));
});
