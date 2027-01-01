import assert from "node:assert/strict";
import { test } from "node:test";
import type { Note } from "../../notes/state.ts";
import { heldList, type Held } from "./held.ts";

const note = (id: number, at: number | null, part: Partial<Note> = {}): Note => ({
  id, title: `${id}`, text: "", tag: null, at, repeat: null, done: null, made: id, files: [], snoozed: null, asks: false, ...part,
});
const held = (note: Note, why: Held["why"]): Held => ({ note, why, until: 0 });
const ids = (list: ReturnType<typeof heldList>) => list.map(({ note }) => note.id);

test("a ticked note keeps its place while it is held", () => {
  const [first, second] = [note(1, 10), note(2, 20)];
  const done = { ...first, done: 5 };
  assert.deepEqual(ids(heldList([done, second], [])), [2, 1]);
  const list = heldList([done, second], [held(first, "ticked")]);
  assert.deepEqual(ids(list), [1, 2]);
  assert.deepEqual(list[0], { note: done, ticked: true });
});

test("a repeat shows its old time with a tick, and then the next one without", () => {
  const first = note(1, 10, { repeat: { every: "day" } });
  const next = { ...first, at: 1450 };
  assert.deepEqual(heldList([next, note(2, 20)], [held(first, "ticked")])[0], { note: first, ticked: true });
  assert.deepEqual(heldList([next, note(2, 20)], [])[1], { note: next, ticked: false });
});

test("a deleted note is still there while it is held", () => {
  const [first, second] = [note(1, 10), note(2, 20)];
  assert.deepEqual(ids(heldList([second], [held(first, "deleted")])), [1, 2]);
  assert.deepEqual(ids(heldList([second], [])), [2]);
  // Not twice, before the answer has come.
  assert.deepEqual(ids(heldList([first, second], [held(first, "deleted")])), [1, 2]);
});
