import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOf, type IslandEvent } from "../events/catalogue.ts";
import { describe } from "../events/describe.ts";
import { EMPTY as NO_EVENTS, receive } from "../events/queue.ts";
import type { Repo } from "../github/state.ts";
import { wantedOf } from "../github/wanted.ts";
import { setLanguage } from "../i18n/index.ts";
import { cardsOf, EMPTY, inPlace, isBehind, runOf, type Local, type Running } from "./state.ts";
import { endText, fromFirst, isAside, lineText, scriptText, standsText, stateText, toneOfLine, whyText } from "./text.ts";

const local: Local = { path: "C:\\web", name: "web", github: "deniz/web", branch: "main", sent: true, ahead: 0, behind: 0, changes: 0 };
const run: Running = { id: 1, path: "C:\\web", project: "web", folder: "", name: "dev", with: "npm", started: 0, port: 5173, ended: null };
const repo = (name: string, chosen: boolean) => ({ name, chosen }) as Repo;

test("the cards: those on the computer first, then what is to be cloned, then strangers", () => {
  const other = { ...local, path: "C:\\baska", github: "ali/baska" };
  const unchosen = { ...local, path: "C:\\eski", github: "deniz/eski" };
  const none = { ...local, path: "C:\\yeni", github: null };
  const clone = { repo: "deniz/api", percent: 42, failed: null, into: "C:\\" };
  const state = { ...EMPTY, repos: [other, unchosen, none, local], clones: [clone] };
  // GitHub does not tell large letters from small ones.
  const repos = [repo("deniz/api", true), repo("Deniz/Web", true), repo("deniz/eski", false)];
  assert.deepEqual(cardsOf(state, repos), [
    { key: "Deniz/Web", local },
    { key: "deniz/api", local: null, repo: "deniz/api", clone },
  ]);
  assert.deepEqual(
    cardsOf({ ...state, others: true }, repos).map(({ key }) => key),
    ["Deniz/Web", "deniz/api", "C:\\baska", "C:\\yeni"],
  );
});

test("a cloned repo stays where its card was", () => {
  const repos = [repo("deniz/not", true), repo("deniz/api", true), repo("deniz/web", true)];
  const keys = (state: typeof EMPTY, before: string[]) => inPlace(cardsOf(state, repos), before).map(({ key }) => key);
  const before = keys({ ...EMPTY, repos: [local] }, []);
  assert.deepEqual(before, ["deniz/web", "deniz/not", "deniz/api"]);
  const cloned = { ...local, path: "C:\\api", github: "deniz/api" };
  assert.deepEqual(keys({ ...EMPTY, repos: [cloned, local] }, before), before);
  assert.deepEqual(keys({ ...EMPTY, repos: [cloned, local] }, []), ["deniz/api", "deniz/web", "deniz/not"]);
});

test("how a repo stands", () => {
  setLanguage("tr");
  const text = (some: Partial<Local>, commands: Running[] = []) => stateText({ ...local, ...some }, commands)?.text;
  assert.equal(text({}), undefined);
  assert.equal(text({ changes: 3 }), "3 değişiklik");
  assert.equal(text({ changes: 3, behind: 4 }), "4 geride");
  assert.equal(text({ behind: 4 }, [run]), "dev çalışıyor");
  assert.equal(text({ ahead: 2 }, [{ ...run, ended: { at: 1, code: 0 } }]), "2 gönderilmedi");
  assert.equal(standsText({ ...local, ahead: 2 }).join(""), "main, 2 commit gönderilmedi");
  assert.equal(standsText({ ...local, ahead: 2, behind: 4 }).join(""), "main, 2 gönderilmedi, 4 geride");
  assert.equal(standsText({ ...local, sent: false }).join(""), "main, dal GitHub’da yok");
  assert.equal(standsText({ ...local, branch: null }).join(""), "dal seçili değil");
  assert.deepEqual([isBehind({ ...local, behind: 1 }), isBehind({ ...local, behind: 1, ahead: 1 }), isBehind(local)], [true, false, false]);
  setLanguage("en");
  assert.equal(standsText({ ...local, ahead: 1 }).join(""), "main, 1 commit not pushed");
});

test("commands", () => {
  assert.equal(scriptText({ folder: "web", name: "dev" }), "web: dev");
  assert.equal(lineText({ with: "pnpm", name: "build" }), "pnpm run build");
  assert.equal(runOf([run], "C:\\web", { folder: "", name: "dev" }), run);
  assert.equal(runOf([run], "C:\\web", { folder: "web", name: "dev" }), undefined);
  assert.deepEqual([endText({ code: 0 }), endText({ code: 1 }), endText({ code: null })], ["done", "exit 1", "broke"]);
  assert.deepEqual(["src/a.ts(3,1): error TS2304", "Found 0 errors.", "VITE ready in 300 ms", "listening"].map(toneOfLine), ["error", undefined, "success", undefined]);
  assert.deepEqual(["> vite", "    at Server.emit (node:events:518:28)", "20:07:12 [vite] hmr update", "  Local: x"].map(isAside), [true, true, true, false]);
  assert.deepEqual([fromFirst(["", " ", "a", "", "b"]), fromFirst([])], [["a", "", "b"], []]);
});

test("why something was not done", () => {
  assert.equal(whyText({ why: "offline", said: null }), "No internet.");
  assert.equal(whyText({ why: "other", said: "bad object" }), "bad object");
  assert.equal(whyText({ why: "other", said: null }), "Git could not do it.");
});

test("a command that broke", () => {
  setLanguage("tr");
  const event: IslandEvent = { kind: "github-command", command: 7, name: "npm run dev", project: "web", code: 1 };
  const { title, detail, tone } = describe(event, false);
  assert.deepEqual([title, detail, tone], ["npm run dev durdu", "web, çıkış 1", "error"]);
  assert.equal(tabOf(event), "github");
  assert.deepEqual(wantedOf(event), { show: "command", id: 7 });
});

test("two commands that broke are two things", () => {
  const broken = (command: number): IslandEvent => ({ kind: "github-command", command, name: "npm run dev", project: "web", code: 1 });
  const state = [1, 2, 2].reduce((state, command) => receive(state, broken(command), 0), NO_EVENTS);
  assert.equal(state.waiting.length + (state.current ? 1 + state.current.more.length : 0), 2);
});
