import assert from "node:assert/strict";
import { test } from "node:test";
import { islandVariables } from "./island.ts";

test("the island's sizes become CSS variables under their Figma names", () => {
  const variables = islandVariables();
  assert.equal(variables["--size-notch-height"], "32px");
  assert.equal(variables["--size-capsule-top-offset"], "8px");
  assert.equal(variables["--size-side-notch-gap"], "30px");
  assert.equal(variables["--size-panel-padding"], "16px");
  assert.equal(variables["--size-shoulder"], "12px");
  assert.equal(variables["--size-notch-status-gap"], "10px");
  assert.equal(variables["--size-panel-content-height"], "224px");
  assert.equal(variables["--size-tip-padding-x"], "10px");
  assert.equal(variables["--size-capsule-padding-end-action"], "6px");
});
