import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPUTER, NONE, canJoin, entriesOf, eventsOn, firstChoice, hoursOf, isBeyond, keyOf, later, movedTo, nextToday, weeksOf, whenOf, type CalendarEvent, type Calendars } from "./state.ts";

const MINUTE = 60_000;
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const timed = (day: number, hour: number, length = 60) => ({ kind: "timed" as const, start: at(day, hour), end: at(day, hour) + length * MINUTE });

function event(id: string, change: Partial<CalendarEvent> = {}): CalendarEvent {
  return { id, calendar: "1/a", uid: id, title: id, when: timed(21, 20), link: null, reminders: [], editable: true, ...change };
}

const calendar = (id: string, colour: string | null) => ({ id, account: id.split("/")[0], name: id, colour, writable: true, primary: false, on: true });
const all = (events: CalendarEvent[], change: Partial<Calendars> = {}): Calendars => ({
  ...NONE,
  calendars: [calendar("1/a", "#b69cff"), calendar("2/b", "#5ab0ff"), ...NONE.calendars],
  events,
  ...change,
});

test("a month is drawn in whole weeks, from Monday", () => {
  const december = weeksOf(new Date(2026, 11, 21));
  assert.equal(december.length, 5);
  assert.equal(keyOf(december[0][0]), "2026-11-30");
  assert.equal(keyOf(december[4][6]), "2027-01-03");
  // A month that starts on a Saturday, and one of exactly four weeks.
  assert.equal(weeksOf(new Date(2026, 7, 1)).length, 6);
  assert.equal(weeksOf(new Date(2027, 1, 1)).length, 4);
});

test("the day's events: all day first, then by the start", () => {
  const whole = event("whole", { when: { kind: "days", first: "2026-12-20", until: "2026-12-22" } });
  const night = event("night", { when: timed(20, 23, 120) });
  const entries = entriesOf(all([event("late", { when: timed(21, 22) }), event("early", { when: timed(21, 9) }), whole, night]));
  const names = (day: number) => eventsOn(entries, new Date(2026, 11, day)).map(({ id }) => id);
  assert.deepEqual(names(21), ["whole", "night", "early", "late"]);
  assert.deepEqual(names(20), ["whole", "night"]);
  assert.deepEqual(names(22), []);
});

test("one that ends at midnight is not on the next day", () => {
  const entries = entriesOf(all([event("a", { when: timed(21, 23) })]));
  assert.equal(eventsOn(entries, new Date(2026, 11, 22)).length, 0);
});

test("the same event in two accounts shows once, with both colours", () => {
  const twins = [event("guest", { uid: "x", editable: false }), event("own", { uid: "x", calendar: "2/b" }), event("next week", { uid: "x", when: timed(28, 20) })];
  const [entry, other] = entriesOf(all(twins));
  assert.deepEqual([entry.id, entry.colours], ["own", ["#b69cff", "#5ab0ff"]]);
  assert.equal(other.id, "next week");
});

test("joining is offered from ten minutes before until the end", () => {
  const [entry] = entriesOf(all([event("a", { link: "https://zoom.us/j/1" })]));
  const can = (minutes: number) => canJoin(entry, at(21, 20) + minutes * MINUTE);
  assert.deepEqual([-11, -10, 59, 60].map(can), [false, true, true, false]);
  assert.equal(canJoin({ ...entry, link: null }, at(21, 20)), false);
});

test("what comes next is of today", () => {
  const entries = entriesOf(all([event("over", { when: timed(21, 9) }), event("next", { when: timed(21, 22) }), event("tomorrow", { when: timed(22, 9) })]));
  assert.equal(nextToday(entries, at(21, 20))?.id, "next");
  assert.equal(nextToday(entries, at(21, 22)), undefined);
});

test("another day keeps the time and the length", () => {
  assert.deepEqual(movedTo(timed(21, 22, 90), new Date(2026, 11, 23)), timed(23, 22, 90));
  const trip = { kind: "days" as const, first: "2026-12-30", until: "2027-01-02" };
  assert.deepEqual(movedTo(trip, new Date(2026, 11, 23)), { kind: "days", first: "2026-12-23", until: "2026-12-26" });
});

test("a day and hours make an event, and come back from it", () => {
  const day = new Date(2026, 11, 21, 12);
  assert.deepEqual(whenOf(day, { from: 14 * 60, to: 15 * 60 }), timed(21, 14));
  assert.deepEqual(whenOf(day, null), { kind: "days", first: "2026-12-21", until: "2026-12-22" });
  assert.deepEqual(hoursOf(timed(21, 23, 120)), { from: 23 * 60, to: 25 * 60 });
  assert.deepEqual(whenOf(day, { from: 23 * 60, to: 25 * 60 }), timed(21, 23, 120));
});

test("a new event goes to the last calendar, the main one, or this computer", () => {
  const main = all([]);
  main.calendars[1].primary = true;
  assert.equal(firstChoice({ ...main, last: "1/a" }), "1/a");
  assert.equal(firstChoice(main), "2/b");
  assert.equal(firstChoice({ ...main, last: "1/a", problem: "service" }), COMPUTER);
  assert.equal(firstChoice(NONE), COMPUTER);
});

test("a day that was not read of Google", () => {
  const read = all([], { synced: 1, from: at(1, 0), until: at(31, 0) });
  assert.equal(isBeyond(read, new Date(2026, 11, 21, 12)), false);
  assert.equal(isBeyond(read, later(new Date(2026, 11, 31, 12), 1)), true);
  assert.equal(isBeyond(NONE, new Date(2030, 0, 1)), false);
});
