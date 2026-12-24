import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { ICON_NAMES, TAB_ICON_NAMES, WEATHER_ICON_NAMES } from "./names.ts";

const files = (folder: string) =>
  readdirSync(new URL(folder, import.meta.url))
    .map((file) => file.replace(/\.svg$/, ""))
    .sort();

test("every small icon name has a file, and every file a name", () => {
  assert.deepEqual(files("./ui/"), [...ICON_NAMES].sort());
});

test("every weather icon name has a file, and every file a name", () => {
  assert.deepEqual(files("./weather/"), [...WEATHER_ICON_NAMES].sort());
});

test("every tab icon has a normal and a selected file, and nothing else is there", () => {
  const expected = TAB_ICON_NAMES.flatMap((name) => [name, `${name}-selected`]).sort();
  assert.deepEqual(files("./tabs/"), expected);
});
