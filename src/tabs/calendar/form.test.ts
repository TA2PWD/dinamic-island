import assert from "node:assert/strict";
import { test } from "node:test";
import { NONE, type Entry } from "../../calendar/state.ts";
import { editForm, newForm, nextReminder, readForm } from "./form.ts";

/** Monday 21 December 2026, 20:09. */
const NOW = new Date(2026, 11, 21, 20, 9);
const DAY = new Date(2026, 11, 23, 12);
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();
const read = (form: Parameters<typeof readForm>[0]) => readForm(form, NOW, "tr").draft;

test("a new event takes its day from the sentence, or from the month", () => {
  assert.deepEqual(read(newForm(NONE, DAY, "Diş yarın 14.00")), {
    id: null,
    calendar: "computer",
    title: "Diş",
    when: { kind: "timed", start: at(22, 14), end: at(22, 15) },
    reminders: [10],
  });
  const whole = read(newForm(NONE, DAY, "Diş"));
  assert.deepEqual(whole.when, { kind: "days", first: "2026-12-23", until: "2026-12-24" });
  // Nothing reminds of a whole day.
  assert.equal(whole.reminders, null);
});

test("what is changed by hand wins over the sentence", () => {
  const form = { ...newForm(NONE, DAY, "Diş yarın 14.00"), day: new Date(2026, 11, 30, 12), hours: { from: 600, to: 630 }, reminder: null };
  const { when, reminders, title } = read(form);
  assert.deepEqual(when, { kind: "timed", start: at(30, 10), end: at(30, 10) + 30 * 60_000 });
  assert.deepEqual([title, reminders], ["Diş", []]);
});

const EVENT: Entry = {
  id: "computer 1",
  calendar: "computer",
  uid: "computer 1",
  title: "Cuma sunumu",
  when: { kind: "timed", start: at(21, 22), end: at(21, 23) },
  link: null,
  reminders: [30, 5],
  editable: true,
  colours: [null],
};

test("the name of an event that exists says nothing of its day", () => {
  const same = read(editForm(EVENT));
  assert.deepEqual([same.title, same.when, same.reminders], ["Cuma sunumu", EVENT.when, null]);
  assert.deepEqual(read({ ...editForm(EVENT), day: DAY }).when, { kind: "timed", start: at(23, 22), end: at(23, 23) });
});

test("several days keep their number", () => {
  const trip = { ...EVENT, when: { kind: "days" as const, first: "2026-12-21", until: "2026-12-24" } };
  assert.deepEqual(read(editForm(trip)).when, trip.when);
  assert.deepEqual(read({ ...editForm(trip), day: DAY }).when, { kind: "days", first: "2026-12-23", until: "2026-12-26" });
  assert.deepEqual(read({ ...editForm(trip), hours: { from: 600, to: 660 } }).when, { kind: "timed", start: at(21, 10), end: at(21, 11) });
});

test("a click goes to the next reminder", () => {
  assert.deepEqual([null, 0, 10, 1440, 15, 2000].map(nextReminder), [0, 5, 30, null, 30, null]);
});
