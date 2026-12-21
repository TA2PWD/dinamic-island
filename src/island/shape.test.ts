import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SIZES, shapeFor } from "./shape.ts";

test("closed, it is the clock, or a thin line over a maximised window", () => {
  assert.equal(shapeFor("normal", false), "idle");
  assert.equal(shapeFor("slim", false), "slim");
});

test("it opens over a maximised window too", () => {
  assert.equal(shapeFor("normal", true), "open");
  assert.equal(shapeFor("slim", true), "open");
});

test("every size and its shoulders fit in the window", () => {
  const config = JSON.parse(readFileSync(new URL("../../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
  const { width, height } = config.app.windows[0];
  const rust = readFileSync(new URL("../../src-tauri/src/geometry.rs", import.meta.url), "utf8");
  const frame = rust.match(/FRAME_CSS: \(f64, f64\) = \((\d+)\.0, (\d+)\.0\)/);
  assert.deepEqual([Number(frame?.[1]), Number(frame?.[2])], [width, height], "geometry.rs and tauri.conf.json agree");
  for (const size of Object.values(SIZES)) {
    assert.ok(size.width + 24 <= width && size.height <= height);
  }
});
