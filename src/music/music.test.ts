import assert from "node:assert/strict";
import { test } from "node:test";
import { isClient, moved } from "./spotify.ts";
import { GAP_MS, NONE, PAUSED_TRACE_MS, digits, dimOf, musicTrace, positionAt, rowAt, rowsOf, shareOf, type Line, type Music, type Row } from "./state.ts";

const song = { title: "Sürahi", artist: "Sagopa Kajmer", album: "", length: 200_000 };
const music: Music = { ...NONE, song, here: true, playing: true, position: 10_000, at: 1_000 };

test("the position is counted on while it plays, and not past the end", () => {
  assert.equal(positionAt(music, 6_000), 15_000);
  assert.equal(positionAt({ ...music, rate: 2 }, 6_000), 20_000);
  assert.equal(positionAt({ ...music, playing: false }, 6_000), 10_000);
  assert.equal(positionAt(music, 900_000), 200_000);
  assert.equal(shareOf(music, 91_000), 0.5);
  assert.equal(shareOf({ ...music, song: { ...song, length: 0 } }, 91_000), 0);
});

test("times are written as minutes and seconds", () => {
  assert.equal(digits(92_900), "1:32");
  assert.equal(digits(3_723_000), "1:02:03");
});

test("the notch shows music, a pause for a while, and no video", () => {
  assert.equal(musicTrace(music, 0), "playing");
  const paused = { ...music, playing: false, pausedAt: 1_000 };
  assert.equal(musicTrace(paused, 1_000 + PAUSED_TRACE_MS - 1), "paused");
  assert.equal(musicTrace(paused, 1_000 + PAUSED_TRACE_MS), null);
  assert.equal(musicTrace({ ...music, isMusic: false }, 0), null);
  assert.equal(musicTrace({ ...music, here: false }, 0), null);
});

const line = (at: number, text: string): Line => ({ at, text });
const lines = [line(20_000, "Bir"), line(23_000, "İki"), line(26_000, ""), line(40_000, "Üç"), line(43_000, ""), line(44_000, "Dört")];
const texts = (rows: Row[]) => rows.map(({ at, text, until }) => [at, text, until]);

test("a long silence is a row of its own, and a short one keeps its line", () => {
  assert.deepEqual(texts(rowsOf(lines, 46_000)), [
    [0, null, 20_000],
    [20_000, "Bir", 23_000],
    [23_000, "İki", 26_000],
    [26_000, null, 40_000],
    [40_000, "Üç", 44_000],
    [44_000, "Dört", null],
  ]);
  // The end of the song, if its length is known.
  const ending = [line(1_000, "Bir"), line(5_000, "")];
  assert.deepEqual(texts(rowsOf(ending, 20_000)).at(-1), [5_000, null, 20_000]);
  assert.deepEqual(texts(rowsOf(ending, 0)), [[1_000, "Bir", null]]);
});

test("the row that plays, and the first one a little early", () => {
  const rows = rowsOf(lines, 0);
  assert.equal(rowAt(rows, 0), 0);
  assert.equal(rowAt(rows, 24_000), 2);
  assert.equal(rowAt(rows, 43_500), 4);
  assert.equal(rowAt(rows, 90_000), 5);
  assert.equal(rowAt(rowsOf([line(GAP_MS - 1, "Bir"), line(9_000, "İki")], 0), 0), 0);
});

test("a bright cover is dimmed behind the words, a dark one is not", () => {
  assert.equal(dimOf([40, 40, 40, 255]), 1);
  assert.ok(Math.abs(dimOf([40, 40, 40, 255, 255, 255, 255, 255]) - 0.6) < 0.001);
  assert.equal(dimOf([]), 1);
});

test("a client ID, and a playlist moved to another place", () => {
  assert.ok(isClient(" 0123456789abcdef0123456789ABCDEF "));
  assert.ok(!isClient("0123456789abcdef"));
  assert.deepEqual(moved(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moved(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
});
