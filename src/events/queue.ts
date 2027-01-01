/**
 * Which event the closed island shows. Pure: the time comes in with every call.
 *
 * - The highest rank is shown, the rest wait. An event that waits too long goes
 *   to the missed list.
 * - Several of a kind that is `joined` are one capsule.
 * - An instant event covers the one on show, which comes back afterwards.
 * - A trace is what stays in the notch once the capsule has gone.
 */

import { CRITICAL_BATTERY, RULES, isImportant, isLasting, rank, tabOf, type Incoming, type IslandEvent, type Kind } from "./catalogue.ts";
import type { Request } from "../claude/state.ts";
import type { Run } from "../github/state.ts";
import type { musicTrace } from "../music/state.ts";
import type { Note } from "../notes/state.ts";
import { asksForBreak, soonest, type Timer } from "../timers/state.ts";

/**
 * - `show`: capsules appear.
 * - `quiet`: only important ones do.
 * - `open`: the island is open, so capsules wait.
 * - `hidden`: there is no island on the screen.
 */
export type Mode = "show" | "quiet" | "open" | "hidden";

export interface Entry {
  id: number;
  event: IslandEvent;
  at: number;
  /** See `Incoming`. */
  told?: number;
}

/** The capsule on show. `more`: others of its kind, which it tells of too. */
export interface Current extends Entry {
  until: number;
  more: Entry[];
}

/** What decides about an event besides the queue itself. */
export interface Choices {
  /** The kinds that are turned off, and those that only go to the missed list. */
  off?: readonly string[];
  onlyMissed?: readonly string[];
  /** The tab that the open island shows. */
  viewed?: string | null;
}

export type Trace =
  | { kind: "offline" }
  | { kind: "battery"; percent: number }
  /** The question after a focus round, still without an answer. */
  | { kind: "break-question"; timer: Timer }
  | { kind: "timer"; timer: Timer }
  /** Sessions of Claude Code that work now. */
  | { kind: "claude"; running: number }
  /** A run of Actions that is going. */
  | { kind: "github"; run: Run }
  /** Reminders without an answer. */
  | { kind: "notes"; count: number }
  | { kind: "missed"; count: number }
  | { kind: "music"; playing: boolean };

export interface EventState {
  mode: Mode;
  current: Current | null;
  waiting: Entry[];
  missed: Entry[];
  offline: boolean;
  /** The charge, while it is critically low. */
  battery: number | null;
  nextId: number;
}

export const EMPTY: EventState = {
  mode: "show",
  current: null,
  waiting: [],
  missed: [],
  offline: false,
  battery: null,
  nextId: 1,
};

export const MAX_WAIT_MS = 120_000;
/** How long a capsule stays once the pointer has left it. */
export const AFTER_HOVER_MS = 1_000;
const MAX_MISSED = 50;

const isKept = (entry: Entry) => RULES[entry.event.kind].kept === true;

function miss(state: EventState, entries: Entry[]): EventState {
  const kept = entries.filter(isKept);
  if (!kept.length) return state;
  const older = state.missed.filter((e) => !kept.some(({ event }) => same(event, e.event)));
  return { ...state, missed: [...older, ...kept].slice(-MAX_MISSED) };
}

/** All that the capsule on show tells of, as they were before it. */
function entriesOf({ until: _, more, ...entry }: Current): Entry[] {
  return [entry, ...more];
}

/** With it, what waits of the same kind, if several are one capsule. */
function show(state: EventState, entry: Entry, now: number, more: Entry[] = []): EventState {
  const { joined, seconds } = RULES[entry.event.kind];
  const joins = (e: Entry) => joined === true && e.event.kind === entry.event.kind;
  return {
    ...state,
    current: { ...entry, more: [...more, ...state.waiting.filter(joins)], until: now + seconds * 1000 },
    waiting: state.waiting.filter((e) => !joins(e)),
  };
}

/** Shows the next waiting event if nothing is on show. */
function next(state: EventState, now: number): EventState {
  if (state.current || state.mode === "open" || state.mode === "hidden") return state;
  const isLate = (e: Entry) => now - e.at > MAX_WAIT_MS && !isLasting(e.event);
  const late = state.waiting.filter(isLate);
  const ready = state.waiting.filter((e) => !isLate(e)).toSorted((a, b) => rank(a.event) - rank(b.event) || a.at - b.at);
  const [first, ...rest] = ready;
  const after = miss({ ...state, waiting: rest }, late);
  return first ? show(after, first, now) : after;
}

function without(state: EventState, gone: (entry: Entry) => boolean): EventState {
  let { current } = state;
  if (current) {
    const all = entriesOf(current);
    const [first, ...more] = all.filter((e) => !gone(e));
    if (!first) current = null;
    else if (more.length + 1 < all.length) current = { ...first, more, until: current.until };
  }
  return { ...state, current, waiting: state.waiting.filter((e) => !gone(e)) };
}

const withoutKind = (state: EventState, kind: Kind) => without(state, ({ event }) => event.kind === kind);

const thingOf = (event: IslandEvent) => ("thing" in event ? event.thing : "id" in event ? event.id : "key" in event ? event.key : "note" in event ? event.note : "request" in event ? event.request : "session" in event ? event.session : "item" in event ? event.item : "command" in event ? event.command : "app" in event ? event.app : null);

/** Two events tell of the same thing; two timers are two things, and so are two events of the calendar or two notes. */
const same = (a: IslandEvent, b: IslandEvent) => a.kind === b.kind && thingOf(a) === thingOf(b);

/** It leaves by itself once what it tells of has changed; see `isStillSo`. */
const isFollowed = (event: IslandEvent) => event.kind === "claude-permission" || event.kind === "note-due" || "id" in event;

/** Whether an event of a timer, a note or a request is still so: it runs on, or has not been answered. */
function isStillSo(event: IslandEvent, timers: readonly Timer[], notes: readonly Note[], requests: readonly Request[]): boolean {
  if (event.kind === "claude-permission") return requests.some(({ id }) => id === event.request);
  if (event.kind === "note-due") return notes.some(({ id, asks }) => asks && id === event.note);
  if (!("id" in event)) return true;
  const { run } = event.timer;
  const now = timers.find((timer) => timer.id === event.id)?.run;
  if (run.state === "over") return now?.state === "over" && now.at === run.at;
  return now?.state === "running";
}

/** The timers, the notes or the requests have changed: what is no longer so leaves the screen and the queue. */
export function settle(state: EventState, timers: readonly Timer[], notes: readonly Note[], requests: readonly Request[], now: number): EventState {
  return next(
    without(state, ({ event }) => !isStillSo(event, timers, notes, requests)),
    now,
  );
}

/** The lasting facts behind the traces; they change even when no capsule is shown. */
function withFacts(state: EventState, event: IslandEvent): EventState {
  switch (event.kind) {
    case "offline":
      return { ...state, offline: true };
    case "online":
      return { ...state, offline: false };
    case "battery-low":
      return { ...state, battery: event.percent <= CRITICAL_BATTERY ? event.percent : null };
    case "charging":
      return { ...state, battery: null };
    default:
      return state;
  }
}

export function receive(before: EventState, incoming: Incoming, now: number, { off = [], onlyMissed = [], viewed = null }: Choices = {}): EventState {
  const { told, ...rest } = incoming;
  const event = rest as IslandEvent | { kind: "battery-level"; percent: number };
  if (event.kind === "battery-level") return before.battery === null ? before : { ...before, battery: event.percent };
  const { instant, passing, asks, ends } = RULES[event.kind];
  let state = ends ? withoutKind(before, ends) : before;
  // Turning an event off hides its trace as well, but what it ends still ends.
  if (off.includes(event.kind)) return next(ends ? withFacts(state, event) : state, now);

  state = without(withFacts(state, event), (older) => same(older.event, event));
  const entry: Entry = { id: state.nextId, event, at: now, ...(told !== undefined && { told }) };
  state = { ...state, nextId: state.nextId + 1 };

  // It is seen there as it happens.
  if (state.mode === "open" && !asks && viewed !== null && tabOf(event) === viewed) return state;
  if (onlyMissed.includes(event.kind)) return next(miss(state, [entry]), now);
  // Once the island is back, it is still to be answered.
  if (state.mode === "hidden" && isLasting(event)) return { ...state, waiting: [...state.waiting, entry] };
  if (state.mode === "hidden" || (state.mode === "quiet" && !isImportant(event))) return next(miss(state, [entry]), now);
  if (state.mode === "open") return instant || passing ? state : { ...state, waiting: [...state.waiting, entry] };

  const { current } = state;
  if (!current) return instant ? show(state, entry, now) : next({ ...state, waiting: [...state.waiting, entry] }, now);
  if (RULES[event.kind].joined && current.event.kind === event.kind) return show(state, entry, now, entriesOf(current));
  const covers = instant || (!RULES[current.event.kind].instant && rank(event) < rank(current.event));
  if (!covers) return { ...state, waiting: [...state.waiting, entry] };
  const back = RULES[current.event.kind].instant ? [] : entriesOf(current);
  return show({ ...state, waiting: [...state.waiting, ...back] }, entry, now);
}

/** The user has gone to where an event happens, so it is taken back; what was missed is missed no longer. */
export function takeBack(state: EventState, told: number, now: number): EventState {
  const is = (e: Entry) => e.told === told;
  const missed = state.missed.filter((e) => !is(e));
  const after = { ...without(state, is), missed };
  if (missed.length === state.missed.length) return next(after, now);
  // The capsule that says how many were missed.
  const counted = <E extends Entry>(e: E): E => (e.event.kind === "missed" ? { ...e, event: { kind: "missed", count: missed.length } } : e);
  return next(missed.length ? { ...after, current: after.current && counted(after.current), waiting: after.waiting.map(counted) } : withoutKind(after, "missed"), now);
}

/** The time of the capsule on show may be up. */
export function tick(state: EventState, now: number): EventState {
  if (state.current && state.current.until > now) return state;
  return next({ ...state, current: null }, now);
}

/** A button of the capsule was pressed: it has said what it had to. */
export function answer(state: EventState, now: number): EventState {
  if (!state.current || isFollowed(state.current.event)) return state;
  return next({ ...state, current: null }, now);
}

/** The pointer left the capsule: it does not vanish at once. */
export function release(state: EventState, now: number): EventState {
  const { current } = state;
  return current ? { ...state, current: { ...current, until: Math.max(current.until, now + AFTER_HOVER_MS) } } : state;
}

export function changeMode(before: EventState, mode: Mode, now: number): EventState {
  if (before.mode === mode) return before;
  const { current } = before;
  // What waits for an answer goes on waiting.
  const waiting = current && isLasting(current.event) ? [...entriesOf(current), ...before.waiting] : before.waiting;
  const state: EventState = { ...before, mode };
  switch (mode) {
    case "open":
      // Opening the island from a capsule means it was seen.
      return { ...state, current: null, waiting: waiting.filter((e) => !RULES[e.event.kind].passing) };
    case "hidden":
      return miss(
        { ...state, current: null, waiting: waiting.filter((e) => isLasting(e.event)) },
        waiting.filter((e) => !isLasting(e.event)),
      );
    case "quiet": {
      // What waited behind the open island follows the quiet hours too.
      const important = state.waiting.filter((e) => isImportant(e.event));
      const dropped = state.waiting.filter((e) => !isImportant(e.event));
      return next(miss({ ...state, waiting: important }, dropped), now);
    }
    case "show": {
      const back = before.mode === "hidden" || before.mode === "quiet";
      if (!back || !state.missed.length) return next(state, now);
      return receive(state, { kind: "missed", count: state.missed.length }, now);
    }
  }
}

export function clearMissed(state: EventState): EventState {
  return { ...withoutKind(state, "missed"), missed: [] };
}

/** The one trace the notch has room for. */
export function traceOf(
  state: EventState,
  timers: readonly Timer[] = [],
  music: ReturnType<typeof musicTrace> = null,
  off: readonly string[] = [],
  notes: readonly Note[] = [],
  claudes = 0,
  runs: readonly Run[] = [],
): Trace | null {
  if (state.offline) return { kind: "offline" };
  if (state.battery !== null) return { kind: "battery", percent: state.battery };
  const question = timers.find(asksForBreak);
  if (question) return { kind: "break-question", timer: question };
  const asking = off.includes("note-due") ? 0 : notes.filter(({ asks }) => asks).length;
  if (asking) return { kind: "notes", count: asking };
  const running = soonest(timers);
  if (running) return { kind: "timer", timer: running };
  // Over in minutes, and then the sessions of Claude Code show again.
  const going = runs.find(({ state }) => state === "running");
  if (going && !off.includes("github-running")) return { kind: "github", run: going };
  if (claudes && !off.includes("claude-running")) return { kind: "claude", running: claudes };
  if (state.missed.length) return { kind: "missed", count: state.missed.length };
  if (music && !off.includes(`music-${music === "playing" ? "started" : "paused"}`)) return { kind: "music", playing: music === "playing" };
  return null;
}
