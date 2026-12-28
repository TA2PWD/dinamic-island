import assert from "node:assert/strict";
import { test } from "node:test";
import { move } from "./move.ts";

const LINES = [["open"], ["mute"], ["half", "hour", "tomorrow"], ["quit"]];

test("up and down go from line to line, and round", () => {
  assert.equal(move(LINES, "open", "ArrowDown"), "mute");
  assert.equal(move(LINES, "mute", "ArrowDown"), "half");
  assert.equal(move(LINES, "hour", "ArrowDown"), "quit");
  assert.equal(move(LINES, "hour", "ArrowUp"), "mute");
  assert.equal(move(LINES, "quit", "ArrowDown"), "open");
  assert.equal(move(LINES, "open", "ArrowUp"), "quit");
});

test("nothing is chosen when the menu opens", () => {
  assert.equal(move(LINES, null, "ArrowDown"), "open");
  assert.equal(move(LINES, null, "ArrowUp"), "quit");
  assert.equal(move(LINES, null, "ArrowRight"), null);
});

test("left and right stay in the line", () => {
  assert.equal(move(LINES, "half", "ArrowRight"), "hour");
  assert.equal(move(LINES, "tomorrow", "ArrowRight"), null);
  assert.equal(move(LINES, "hour", "ArrowLeft"), "half");
  assert.equal(move(LINES, "half", "ArrowLeft"), null);
  assert.equal(move(LINES, "open", "ArrowLeft"), null);
});

test("to the first and the last", () => {
  assert.equal(move(LINES, "hour", "Home"), "open");
  assert.equal(move(LINES, null, "End"), "quit");
});

test("rows that are off are passed over", () => {
  assert.equal(move([[], ["hide"], [], ["quit"]], "hide", "ArrowDown"), "quit");
  assert.equal(move([[], ["hide"]], null, "ArrowDown"), "hide");
  assert.equal(move([[]], null, "ArrowDown"), null);
});
