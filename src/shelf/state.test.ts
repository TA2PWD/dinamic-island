import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesOf, placesFor, shortName, tileOf, zipDate, type Item } from "./state.ts";

const item = (kind: Item["kind"], name: string, bytes = 0): Item => ({ id: 1, kind, name, bytes, words: 0, from: null, copying: null });

test("each kind has its tile", () => {
  assert.deepEqual(tileOf(item("file", "Afiş.PNG")), ["image", "notification"]);
  assert.deepEqual(tileOf(item("file", "logo.tar.gz")), ["box", "progress"]);
  assert.deepEqual(tileOf(item("file", "tanitim.mp4")), ["video", "error"]);
  assert.deepEqual(tileOf(item("file", "rapor.pdf")), ["file", "info"]);
  assert.deepEqual(tileOf(item("file", "LICENSE")), ["file", "info"]);
  // A folder is one whatever its name ends with.
  assert.deepEqual(tileOf(item("folder", "site.zip")), ["folder", "info"]);
  assert.deepEqual(tileOf(item("link", "figma.com")), ["link", "info"]);
  assert.deepEqual(tileOf(item("text", "Toplantı")), ["text", "neutral"]);
});

test("the sizes are added up", () => {
  assert.equal(bytesOf([]), 0);
  assert.equal(bytesOf([item("file", "a", 3), item("text", "b"), item("folder", "c", 4)]), 7);
});

test("a long name is cut in its middle", () => {
  assert.equal(shortName("rapor.pdf"), "rapor.pdf");
  assert.equal(shortName("rapor-2026-son-hali-duzeltilmis.pdf"), "rapor-2026-s…lmis.pdf");
});

test("the date of a zip has plain letters", () => {
  assert.equal(zipDate(new Date(2026, 11, 24), "tr"), "24-aralik");
  assert.equal(zipDate(new Date(2026, 7, 5), "tr"), "5-agustos");
  assert.equal(zipDate(new Date(2026, 11, 24), "en"), "december-24");
});

test("only what is used has a place to drop on", () => {
  const without = (...off: string[]) => (tab: string) => !off.includes(tab);
  assert.deepEqual(placesFor(without(), true), ["shelf", "note", "device"]);
  assert.deepEqual(placesFor(without(), false), ["shelf", "note"]);
  assert.deepEqual(placesFor(without("notes"), true), ["shelf", "device"]);
  assert.deepEqual(placesFor(without("shelf", "tailscale"), true), ["note"]);
  assert.deepEqual(placesFor(without("shelf", "notes", "tailscale"), true), []);
});
