import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SHOULDER, SIZES, insideOf, regionsFor, shapeFor, type Shape } from "./shape.ts";

const widths = { idle: SIZES.idle.width, capsule: SIZES.capsule.width };

test("closed, it is the clock, or a thin line over a maximised window", () => {
  assert.equal(shapeFor("normal", false, false), "idle");
  assert.equal(shapeFor("slim", false, false), "slim");
});

test("it opens over a maximised window too", () => {
  assert.equal(shapeFor("normal", true, false), "open");
  assert.equal(shapeFor("slim", true, true), "open");
});

test("a capsule comes out of the thin line as well", () => {
  assert.equal(shapeFor("normal", false, true), "capsule");
  assert.equal(shapeFor("slim", false, true), "capsule");
});

test("the side island is a region of its own, with a gap between", () => {
  assert.deepEqual(regionsFor("open", widths, null), [{ part: "island", x: -320, y: 0, width: 640, height: 300 }]);
  assert.deepEqual(regionsFor("idle", { ...widths, idle: 140 }, "one"), [
    { part: "island", x: -70, y: 0, width: 140, height: 32 },
    { part: "side", x: 100, y: 0, width: 36, height: 32 },
  ]);
  assert.deepEqual(regionsFor("capsule", { ...widths, capsule: 200 }, "one"), [
    { part: "island", x: -100, y: 8, width: 200, height: 36 },
    { part: "side", x: 108, y: 8, width: 36, height: 36 },
  ]);
  assert.deepEqual(regionsFor("open", widths, "one")[1], { part: "side", x: 328, y: 0, width: 36, height: 32 });
});

test("the side island hides behind the right end of the island before it splits off", () => {
  assert.equal(insideOf("idle", { ...widths, idle: 140 }, "one"), 34);
  assert.equal(insideOf("slim", widths, "one"), 40);
});

test("every shape fits in the window, with the side island and the shoulders", () => {
  const config = JSON.parse(readFileSync(new URL("../../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
  const { width, height } = config.app.windows[0];
  const rust = readFileSync(new URL("../../src-tauri/src/geometry.rs", import.meta.url), "utf8");
  const frame = rust.match(/FRAME_CSS: \(f64, f64\) = \((\d+)\.0, (\d+)\.0\)/);
  assert.deepEqual([Number(frame?.[1]), Number(frame?.[2])], [width, height], "geometry.rs and tauri.conf.json agree");
  for (const shape of Object.keys(SIZES) as Shape[]) {
    for (const r of regionsFor(shape, widths, "both")) {
      assert.ok(r.x + r.width + SHOULDER <= width / 2 && r.x - SHOULDER >= -width / 2, `${shape} ${r.part}`);
      assert.ok(r.y + r.height <= height, `${shape} ${r.part}`);
    }
  }
});
