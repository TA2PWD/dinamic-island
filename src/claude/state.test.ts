import assert from "node:assert/strict";
import { test } from "node:test";
import { addedTo, lineOf, projectsOf, reachedOf, shortFolder, toneOf, usedOf, type Item, type Past, type Session } from "./state.ts";
import { agoText, doingText, itemText, sinceText } from "./text.ts";
import { setLanguage } from "../i18n/index.ts";

const asked = { tool: "Bash", file: null, text: "npm run tauri build", whole: true };

test("a capsule shows a request only when all of it fits", () => {
  assert.equal(lineOf(asked), "Bash: npm run tauri build");
  assert.equal(lineOf({ ...asked, text: "a".repeat(38) })?.length, 44);
  assert.equal(lineOf({ ...asked, text: "a".repeat(39) }), null);
  assert.equal(lineOf({ ...asked, text: "npm test\nrm -rf ." }), null);
  assert.equal(lineOf({ ...asked, text: "echo \u202e1" }), null);
  assert.equal(lineOf({ ...asked, whole: false }), null);
  assert.equal(lineOf({ ...asked, tool: "Write", file: "a.txt", text: "a" }), null);
});

test("a limit is empty again once its time has come", () => {
  const limit = { used_percentage: 79.6, resets_at: 100 };
  assert.deepEqual(usedOf(limit, 99_999), { percent: 80, resets: 100 });
  assert.deepEqual(usedOf(limit, 100_000), { percent: 0, resets: null });
  assert.deepEqual(usedOf({ ...limit, resets_at: null }, 0), { percent: 80, resets: null });
  assert.deepEqual([59, 60].map(toneOf), ["notification", "warning"]);
});

const session: Session = {
  id: "a",
  project: "ssh-control",
  folder: "C:\\Users\\deniz\\Github\\ssh-control",
  place: "terminal",
  state: "running",
  since: 0,
  model: null,
  agents: 0,
  tools: [{ tool: "Edit", target: "src/cli/mod.rs" }],
  message: null,
  files: [],
};

test("what a session is doing", () => {
  setLanguage("en");
  assert.equal(doingText(session), "Edit, src/cli/mod.rs");
  assert.equal(doingText({ ...session, tools: [] }), "Running");
  assert.equal(doingText({ ...session, state: "done", files: ["a", "b", "c"] }), "Done, 3 files changed");
  assert.equal(doingText({ ...session, state: "done" }), "Done");
  assert.equal(doingText({ ...session, state: "waiting" }), "Waits for an answer");
});

test("a running session counts up, one that is done looks back", () => {
  setLanguage("en");
  const minutes = 60_000;
  assert.equal(sinceText(session, 4 * minutes), "4 min");
  assert.equal(sinceText({ ...session, state: "done" }, 2 * minutes), "2 min ago");
  // Rust may be a moment ahead of the clock the screen was drawn with.
  assert.equal(sinceText({ ...session, state: "done", since: 5 }, 0), "just now");
  assert.deepEqual([agoText(30 * 60 * minutes), agoText(50 * 60 * minutes)], ["yesterday", "2 days ago"]);
});

test("what runs in the background", () => {
  setLanguage("en");
  const item: Item = { id: "x", project: "p", kind: "command", name: "npm run dev", state: "running", code: null, port: null, read: 0, since: 0, output: true };
  assert.equal(itemText(item), "p, running");
  assert.equal(itemText({ ...item, port: 5173 }), "p, port 5173");
  assert.equal(itemText({ ...item, state: "failed", code: 101 }), "p, exit 101");
  assert.equal(itemText({ ...item, state: "failed" }), "p, failed");
  assert.equal(itemText({ ...item, kind: "agent", read: 12 }), "p, 12 files read");
  assert.equal(itemText({ ...item, kind: "agent", state: "done", read: 12 }), "p, report ready");
});

test("a new session can start in every folder once, the open ones first", () => {
  const past: Past = { id: "b", project: "eas-app", folder: "C:\\x\\eas-app", place: "editor", title: null, at: 0, pinned: false };
  const same = { ...past, project: "ssh-control", folder: session.folder.toUpperCase() };
  assert.deepEqual(projectsOf([session], [same, past, past]).map(({ project }) => project), ["ssh-control", "eas-app"]);
  // A pinned one is listed first, however old it is.
  const pinned = { ...past, project: "old", folder: "C:\\x\\old", pinned: true, at: -1 };
  assert.deepEqual(projectsOf([], [pinned, past]).map(({ project }) => project), ["eas-app", "old"]);
  assert.equal(shortFolder(session.folder), "~/Github/ssh-control");
  assert.equal(shortFolder("D:\\x"), "D:/x");
});

test("with both limits reached, the later one counts", () => {
  const full = (resets_at: number | null) => ({ used_percentage: 100, resets_at });
  assert.equal(reachedOf({ five_hour: { used_percentage: 99, resets_at: 9 }, seven_day: null }, 0), null);
  assert.deepEqual(reachedOf({ five_hour: full(9), seven_day: full(90) }, 0), { resets: 90 });
  assert.deepEqual(reachedOf({ five_hour: full(9), seven_day: full(90) }, 9_000), { resets: 90 });
  assert.equal(reachedOf({ five_hour: full(9), seven_day: null }, 9_000), null);
});

test("what is new at the start of a list that keeps only the newest", () => {
  assert.equal(addedTo([], []), 0);
  assert.equal(addedTo([], ["a", "b"]), 2);
  assert.equal(addedTo(["c", "b", "a"], ["c", "b", "a"]), 0);
  assert.equal(addedTo(["c", "b", "a"], ["d", "c", "b"]), 1);
  assert.equal(addedTo(["c", "b", "a"], ["d", "c", "b", "a"]), 1);
  assert.equal(addedTo(["b", "a"], ["b", "b", "a"]), 1);
  assert.equal(addedTo(["c", "b", "a"], ["f", "e", "d"]), 3);
});
