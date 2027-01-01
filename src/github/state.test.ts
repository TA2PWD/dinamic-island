import assert from "node:assert/strict";
import { test } from "node:test";
import type { IslandEvent } from "../events/catalogue.ts";
import { tabOf } from "../events/catalogue.ts";
import { describe } from "../events/describe.ts";
import { EMPTY as NO_EVENTS, receive, traceOf } from "../events/queue.ts";
import { setLanguage } from "../i18n/index.ts";
import { EMPTY, greenOf, isSignedIn, ownersOf, todosOf, toneOfPull, type Issue, type Mention, type Pull, type Run } from "./state.ts";
import { agoText, checksText, issueText, pullText, readyText, repoText, runText, tookText, whenText } from "./text.ts";
import { wantedOf } from "./wanted.ts";

const DAY = 24 * 60 * 60_000;

const pull: Pull = {
  repo: "deniz/knoll",
  number: 42,
  title: "Ada animasyonları",
  author: "deniz",
  created: 0,
  updated: 5,
  merged: null,
  draft: false,
  branch: "ozellik/animasyon",
  base: "main",
  head: "abc",
  foreign: false,
  files: 12,
  added: 248,
  removed: 91,
  checks: { passed: 5, broken: 0, running: 0 },
  approvals: 2,
  unapproved: false,
  conflicts: false,
  ready: true,
  ways: ["squash"],
};
const issue: Issue = { repo: "sirket/api", number: 38, title: "Pil", author: "ali", created: 0, updated: 10, label: null, assignee: "deniz", mine: true, own: true, waits: true };
const mention: Mention = { id: "c1", repo: "sirket/api", number: 112, title: "Giriş", who: "ali", at: 30, text: "@deniz" };
const run: Run = { id: 7, attempt: 2, repo: "sirket/api", name: "Build", branch: "main", commit: "a1b2c3d", title: "x", state: "broken", started: 20, took: 9, who: "deniz", own: true, step: "Testler", waits: true };

test("what waits for the user, the reviews first and then the newest", () => {
  const github = { ...EMPTY, reviews: [pull], issues: [issue, { ...issue, number: 1, waits: false }], mentions: [mention], runs: [run, { ...run, id: 8, waits: false }] };
  // The Rust side knows them by these.
  assert.deepEqual(
    todosOf(github).map(({ key }) => key),
    ["review:deniz/knoll#42", "mention:c1", "run:7/2", "issue:sirket/api#38"],
  );
});

test("the state of a pull request", () => {
  assert.equal(toneOfPull(pull), "success");
  assert.equal(toneOfPull({ ...pull, draft: true, unapproved: true }), "neutral");
  assert.equal(toneOfPull({ ...pull, checks: { passed: 4, broken: 1, running: 0 } }), "error");
  assert.equal(toneOfPull({ ...pull, conflicts: true }), "error");
  assert.equal(toneOfPull({ ...pull, merged: 1, conflicts: true }), "notification");
});

test("the five squares", () => {
  assert.equal(greenOf(248, 91), 4);
  assert.equal(greenOf(1, 1000), 1);
  assert.equal(greenOf(1000, 1), 4);
  assert.equal(greenOf(10, 0), 5);
  assert.equal(greenOf(0, 10), 0);
  assert.equal(greenOf(0, 0), 0);
});

test("the user's own repos come first", () => {
  const repo = (name: string, organisation: boolean) => ({ name, organisation, chosen: false, unapproved: false });
  const owners = ownersOf([repo("sirket/api", true), repo("deniz/web", false), repo("sirket/site", true)], "deniz");
  assert.deepEqual(
    owners.map(({ owner, repos }) => [owner, repos.length]),
    [
      ["deniz", 1],
      ["sirket", 2],
    ],
  );
});

test("signed out when the token has ended", () => {
  assert.equal(isSignedIn(EMPTY), false);
  assert.equal(isSignedIn({ ...EMPTY, way: "gh" }), true);
  assert.equal(isSignedIn({ ...EMPTY, way: "gh", trouble: "ended" }), false);
});

test("texts", () => {
  setLanguage("en");
  assert.equal(repoText("deniz/web", "deniz"), "web");
  assert.equal(repoText("denizli/web", "deniz"), "denizli/web");
  assert.equal(whenText(DAY), "yesterday");
  assert.equal(whenText(15 * DAY), "2 wk");
  assert.equal(agoText(0), "just now");
  assert.equal(agoText(3 * DAY), "3 days ago");
  assert.deepEqual([48_000, 120_000, 134_400].map(tookText), ["48 s", "2 min", "2 min 14 s"]);
  assert.equal(checksText({ passed: 0, broken: 0, running: 0 }), null);
  assert.equal(checksText({ passed: 3, broken: 0, running: 2 }), "tests running 3/5");
  assert.equal(pullText(pull, "deniz"), "knoll, 5/5 tests passed, 2 approvals");
  assert.equal(pullText({ ...pull, checks: { passed: 4, broken: 1, running: 0 }, unapproved: true }, "deniz"), "knoll, 1 test broke, waiting for approval");
  assert.equal(pullText({ ...pull, merged: 1 }, "deniz"), "knoll, merged");
  assert.equal(pullText({ ...pull, repo: "sirket/api", author: "ali", approvals: 1 }, "deniz"), "sirket/api, opened by ali, 5/5 tests passed, 1 approval");
  assert.equal(readyText(pull), "5/5 tests passed, 2 approvals, no conflicts");
  assert.equal(runText(run, "deniz"), "sirket/api, main, broke in the step Testler");
  assert.equal(runText({ ...run, step: null }, "deniz"), "sirket/api, main, a1b2c3d");
  assert.equal(runText({ ...run, who: "ali", own: false }, "deniz"), "sirket/api, started by ali, main, broke in the step Testler");
});

test("whose an issue is", () => {
  setLanguage("en");
  const other = { ...issue, mine: false, own: false };
  assert.equal(issueText(issue, "own", "deniz"), "sirket/api, assigned to you");
  assert.equal(issueText({ ...other, assignee: null }, "own", "deniz"), "sirket/api");
  assert.equal(issueText({ ...other, assignee: null }, "free", "deniz"), "sirket/api, unassigned");
  assert.equal(issueText({ ...other, assignee: "ali" }, "all", "deniz"), "sirket/api, assigned to ali");
});

test("what a capsule opens", () => {
  const broken: IslandEvent = { kind: "github-broken", thing: "run:7/2", run: 7, name: "Build", repo: "sirket/api", branch: "main" };
  const mentioned: IslandEvent = { kind: "github-mention", thing: "mention:c1", repo: "sirket/api", number: 112, who: "ali" };
  assert.deepEqual(wantedOf(broken), { show: "run", repo: "sirket/api", run: 7 });
  assert.deepEqual(wantedOf(mentioned), { show: "comment", mention: "c1" });
  assert.deepEqual([tabOf(broken), wantedOf({ kind: "offline" })], ["github", null]);
  assert.deepEqual(describe(broken).buttons?.[1].toGithub, { do: "rerun", repo: "sirket/api", run: 7, broken: false });
});

test("two runs that broke are two events, and one told again is not", () => {
  const broken = (thing: string): IslandEvent => ({ kind: "github-broken", thing, run: 7, name: "Build", repo: "sirket/api", branch: "main" });
  const state = ["a", "b", "b"].reduce((state, thing) => receive(state, broken(thing), 0), NO_EVENTS);
  assert.equal(state.waiting.length + (state.current ? 1 + state.current.more.length : 0), 2);
});

test("a run that is going leaves a trace in the notch", () => {
  const going: Run = { ...run, state: "running" };
  assert.deepEqual(traceOf(NO_EVENTS, [], null, [], [], 0, [run, going]), { kind: "github", run: going });
  // It goes before the sessions of Claude Code, which come back after it.
  assert.equal(traceOf(NO_EVENTS, [], null, [], [], 1, [going])?.kind, "github");
  assert.equal(traceOf(NO_EVENTS, [], null, [], [], 1, [run])?.kind, "claude");
  assert.equal(traceOf(NO_EVENTS, [], null, ["github-running"], [], 0, [going]), null);
});
