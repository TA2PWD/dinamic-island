import assert from "node:assert/strict";
import { test } from "node:test";
import { moved, serviceOf } from "./services.ts";
import { isClient } from "./spotify.ts";
import { GAP_MS, NONE, PAUSED_TRACE_MS, digits, dimOf, musicTrace, positionAt, rowAt, rowsOf, shareOf, tintOf, type Line, type Music, type Row } from "./state.ts";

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

/** A picture of so many pixels of each colour. */
const picture = (...parts: [count: number, r: number, g: number, b: number][]) =>
  parts.flatMap(([count, r, g, b]) => Array.from({ length: count }, () => [r, g, b, 255]).flat());

test("the progress bar takes the colour that stands out in the cover", () => {
  // The covers in the design: a small pink sun on dark purple, and light green on dark green.
  assert.equal(tintOf(picture([45, 58, 47, 134], [40, 29, 31, 85], [15, 255, 125, 156])), "rgb(255 125 156)");
  const [r, g, b] = tintOf(picture([60, 15, 61, 58], [20, 77, 209, 181], [20, 247, 227, 161]))!.match(/\d+/g)!.map(Number);
  assert.ok(g > r && g > b);
});

test("a dark colour is made light enough to be seen, and a grey cover has none", () => {
  const [r, g, b] = tintOf(picture([10, 120, 0, 0]))!.match(/\d+/g)!.map(Number);
  assert.ok(r === 255 && g > 40 && g === b);
  assert.equal(tintOf(picture([5, 10, 10, 10], [5, 240, 240, 240])), null);
  assert.equal(tintOf([]), null);
});

test("the playlists follow the player, unless the user picked the other service", () => {
  const both = { spotify: "on", youtube: "on" } as const;
  assert.equal(serviceOf(both, "youtube", null), "youtube");
  assert.equal(serviceOf(both, "youtube", "spotify"), "spotify");
  assert.equal(serviceOf(both, null, null), "spotify");
  // Something plays in Spotify, but only YouTube Music is connected.
  assert.equal(serviceOf({ spotify: "off", youtube: "on" }, "spotify", null), "youtube");
  assert.equal(serviceOf({ spotify: "ended", youtube: "on" }, null, null), "youtube");
  assert.equal(serviceOf({ spotify: "ended", youtube: "off" }, null, null), "spotify");
  assert.equal(serviceOf({ spotify: "waiting", youtube: "off" }, "spotify", null), null);
});
