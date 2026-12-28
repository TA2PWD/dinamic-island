import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { setLanguage } from "../i18n/index.ts";
import type { Timer } from "../timers/state.ts";
import { endOf, lineOf } from "./losses.ts";

afterEach(() => setLanguage("tr"));

const timer = (name: string | null): Timer => ({ id: 1, name, set: 1000, length: 1000, run: { state: "running", ends: 760_000 }, focus: null });

test("one of a kind is told by its name", () => {
  assert.deepEqual(lineOf({ kind: "timers", timers: [timer(null)] }, 0), { icon: "timer", label: "Zamanlayıcı", value: "çalmaz, 12:40 kaldı" });
  assert.equal(lineOf({ kind: "timers", timers: [timer("Çay")] }, 0).label, "Çay");
  assert.deepEqual(lineOf({ kind: "commands", commands: ["npm run dev"] }, 0), { icon: "github", label: "npm run dev", value: "durur" });
  assert.deepEqual(lineOf({ kind: "clones", repos: ["deniz/site"] }, 0), { icon: "github", label: "site", value: "klonlama durur" });
  assert.deepEqual(lineOf({ kind: "permissions", count: 1 }, 0), { icon: "claude", label: "Claude izni", value: "terminale geçer" });
});

test("more of a kind are counted on one line", () => {
  assert.deepEqual(lineOf({ kind: "timers", timers: [timer(null), timer("Çay")] }, 0), { icon: "timer", label: "2 zamanlayıcı", value: "çalmaz" });
  assert.equal(lineOf({ kind: "commands", commands: ["npm run dev", "npm run test"] }, 0).label, "2 komut");
  assert.equal(lineOf({ kind: "clones", repos: ["deniz/site", "deniz/app"] }, 0).label, "2 repo");
  assert.equal(lineOf({ kind: "permissions", count: 3 }, 0).label, "3 Claude izni");
});

test("only the time of a single timer is told", () => {
  assert.equal(endOf([{ kind: "commands", commands: ["npm run dev"] }, { kind: "timers", timers: [timer(null)] }]), 760_000);
  assert.equal(endOf([{ kind: "timers", timers: [timer(null), timer(null)] }]), null);
  assert.equal(endOf([]), null);
});

test("in English", () => {
  setLanguage("en");
  assert.equal(lineOf({ kind: "permissions", count: 1 }, 0).label, "Claude permission");
  assert.equal(lineOf({ kind: "permissions", count: 2 }, 0).label, "2 Claude permissions");
  assert.equal(lineOf({ kind: "timers", timers: [timer(null)] }, 0).value, "will not ring, 12:40 left");
});
