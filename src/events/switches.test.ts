import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GROUP_OF, tabOf } from "./catalogue.ts";
import { switchesOf, wayOf, waysOf } from "./switches.ts";

test("every event is listed under the computer or under a tab that exists", () => {
  // The tabs themselves draw, which a test cannot load.
  const tabs = [...readFileSync("src/tabs/index.ts", "utf8").matchAll(/{ id: "([^"]+)"/g)].map(([, id]) => id);
  const groups = new Set(["connection", "power", "keyboard", ...tabs]);
  assert.deepEqual(Object.values(GROUP_OF).filter((group) => !groups.has(group)), []);
  assert.deepEqual(switchesOf("power"), ["battery-low", "charging"]);
  assert.ok(switchesOf("github").includes("github-running"));
  assert.deepEqual([tabOf({ kind: "offline" }), tabOf({ kind: "missed", count: 1 }), tabOf({ kind: "github-merged", thing: "a", repo: "r", number: 1, title: "t" })], [null, null, "github"]);
});

test("only what can be missed has the way between", () => {
  assert.deepEqual(waysOf("claude-stopped"), ["show", "missed", "off"]);
  assert.deepEqual(waysOf("caps-lock"), ["show", "off"]);
  assert.deepEqual(waysOf("claude-running"), ["show", "off"]);
  const settings = { eventsOff: ["github-passed"], eventsOnlyMissed: ["claude-stopped"] };
  assert.deepEqual([wayOf("github-passed", settings), wayOf("claude-stopped", settings), wayOf("rain", settings)], ["off", "missed", "show"]);
});
