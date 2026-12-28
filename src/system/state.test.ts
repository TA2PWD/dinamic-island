import assert from "node:assert/strict";
import { test } from "node:test";
import { rank, tabOf, type IslandEvent } from "../events/catalogue.ts";
import { describe } from "../events/describe.ts";
import { EMPTY, receive } from "../events/queue.ts";
import { setLanguage } from "../i18n/index.ts";
import { chosenOf, inOrder, isForced, lineOf, listOf, totalOf, type App, type Point, type Space } from "./state.ts";
import { appText, detailOf, frozenText, grownText, loadText, troubleText, wholeText } from "./text.ts";
import { wantedOf } from "./wanted.ts";

const GB = 1024 ** 3;

const app = (id: string, more: Partial<App> = {}): App => ({
  id,
  name: id,
  kind: "other",
  tag: null,
  project: null,
  port: null,
  seen: true,
  own: false,
  closable: true,
  processes: 1,
  memory: 0,
  largest: 0,
  moving: 0,
  processor: 0,
  graphics: 0,
  started: 0,
  path: null,
  frozen: null,
  asked: false,
  stayed: false,
  ...more,
});

const ids = (apps: App[]) => apps.map(({ id }) => id).join(" ");

test("the list has what has a window or a port, or everything", () => {
  const apps = [app("window", { memory: 1 }), app("server", { seen: false, port: 8081, memory: 3 }), app("hidden", { seen: false, memory: 2 })];
  assert.equal(ids(listOf(apps, "memory", false)), "server window");
  assert.equal(ids(listOf(apps, "memory", true)), "server hidden window");
});

test("the list goes by the load that was asked for", () => {
  const apps = [app("a", { memory: 3, processor: 1, moving: 5 }), app("b", { memory: 2, processor: 9, moving: 5 }), app("c", { memory: 1, graphics: 4 })];
  assert.equal(ids(listOf(apps, "processor", false)), "b a c");
  assert.equal(ids(listOf(apps, "graphics", false)), "c a b");
  // As much as another: the one with more memory first.
  assert.equal(ids(listOf(apps, "disk", false)), "a b c");
});

test("rows keep their places under the pointer, and new ones come last", () => {
  assert.equal(ids(inOrder([app("new"), app("c"), app("a")], ["a", "b", "c"])), "a c new");
});

test("only an app with a window that answers is asked to close", () => {
  assert.equal(isForced(app("a")), false);
  assert.equal(isForced(app("a", { seen: false })), true);
  assert.equal(isForced(app("a", { frozen: 1 })), true);
});

const space: Space = {
  projects: [
    { name: "old", bytes: 18, old: true },
    { name: "new", bytes: 5, old: false },
  ],
  temp: 4,
  bin: 2,
};

test("the button names what it deletes, and the Disk screen everything", () => {
  assert.equal(totalOf(space), 24);
  const none = { modules: false, temp: false, bin: false, all: false };
  assert.equal(chosenOf(space, { ...none, modules: true }), 18);
  assert.equal(chosenOf(space, { modules: true, temp: true, bin: true, all: true }), 29);
  assert.equal(chosenOf(space, { ...none, temp: true, all: true }), 4);
  assert.equal(chosenOf(space, { ...none, bin: true }), 2);
  assert.equal(chosenOf(space, { ...none, all: true }), 0);
});

test("a line ends now, at the right", () => {
  const point = (at: number, processor: number): Point => ({ at, processor, memory: 0, graphics: null, disk: 0 });
  const size = { width: 120, height: 60 };
  assert.deepEqual(lineOf([point(30_000, 0), point(60_000, 50), point(90_000, 100)], "processor", size), { path: "M0 60L60 30L120 0", end: [120, 0] });
  // Between two moments, and never further back than a minute.
  assert.deepEqual(lineOf([point(0, 0), point(60_000, 100), point(90_000, 50)], "processor", size, 75_000), { path: "M0 45L90 0L120 15", end: [120, 15] });
  assert.deepEqual(lineOf([point(1_000, 50)], "processor", size, 1_000), { path: "M120 30", end: [120, 30] });
  assert.equal(lineOf([point(0, 0)], "graphics", size), null);
  assert.equal(lineOf([], "processor", size), null);
});

test("what stands under the loads", () => {
  setLanguage("tr");
  const now = { ghz: 3.8, memory: [11.4 * GB, 15.7 * GB] as [number, number], graphics: null, moving: 18 * 1024 ** 2 };
  assert.equal(detailOf("processor", now), "3,8 GHz");
  assert.equal(detailOf("memory", now), "11,4 / 16 GB");
  assert.equal(detailOf("graphics", now), "Yok");
  assert.equal(detailOf("disk", now), "18 MB/sn");
  assert.equal(detailOf("disk", null), "");
});

test("the line under an app", () => {
  setLanguage("tr");
  assert.equal(appText(app("a", { processor: 6.4, processes: 18 }), 0), "İşlemci %6, 18 süreç");
  assert.equal(appText(app("a", { seen: false, port: 8081, project: "eas-app" }), 0), "eas-app, port 8081");
  assert.equal(appText(app("a", { seen: false, port: 5432 }), 0), "port 5432");
  assert.equal(appText(app("a", { frozen: 1_000 }), 41_000), "40 saniyedir");
  assert.equal(wholeText(app("a", { memory: 3.8 * GB, processor: 9, processes: 42 })), "3,8 GB, işlemci %9, 42 süreç");
  assert.equal(loadText(app("a", { memory: 2.1 * GB }), "memory"), "2,1 GB");
  assert.equal(loadText(app("a", { processor: 12 }), "processor"), "%12");
  setLanguage("en");
  assert.equal(appText(app("a", { processor: 6, processes: 1 }), 0), "Processor 6%, 1 process");
  assert.equal(frozenText(200_000), "for 3 minutes");
  setLanguage("tr");
});

test("why an app is ended and not asked", () => {
  setLanguage("tr");
  assert.equal(troubleText(app("a", { frozen: 1_000 }), 41_000), "yanıt vermiyor, 40 sn");
  assert.equal(troubleText(app("a", { frozen: 0 }), 119_000), "yanıt vermiyor, 1 dk");
  assert.equal(troubleText(app("a", { stayed: true }), 0), "kapanmadı");
  assert.equal(troubleText(app("a", { seen: false }), 0), "penceresi yok");
});

test("how much the disk grew", () => {
  setLanguage("tr");
  const disk = { drive: "C:", free: 0, total: 0, grown: 21 * GB, since: Date.UTC(2026, 11, 1) };
  const now = new Date(2026, 11, 28);
  assert.equal(grownText(disk, now), "Bu ay 21 GB arttı");
  assert.equal(grownText({ ...disk, grown: -3 * GB }, now), "Bu ay 3 GB azaldı");
  assert.equal(grownText({ ...disk, grown: 1000 }, now), "Bu ay neredeyse değişmedi");
  assert.equal(grownText({ ...disk, since: Date.UTC(2026, 11, 20) }, now), "20 Aralık gününden beri 21 GB arttı");
  assert.equal(grownText({ ...disk, since: Date.UTC(2026, 11, 28) }, now), "");
});

const hung: IslandEvent = { kind: "app-hung", app: "figma", name: "Figma", seconds: 30 };
const full: IslandEvent = { kind: "memory-full", percent: 92, most: "Chrome", bytes: 3.8 * GB };
const disk: IslandEvent = { kind: "disk-full", drive: "C:", free: 14 * GB, freeable: 24.8 * GB };

test("the capsules say what Figma draws", () => {
  setLanguage("tr");
  const said = (event: IslandEvent) => {
    const { icon, tone, title, detail, buttons = [] } = describe(event);
    return [icon, tone, title, detail, ...buttons.map(({ label }) => label)].join(" | ");
  };
  assert.equal(said(full), "pulse | warning | Bellek %92 dolu | En çok Chrome, 3,8 GB | Sonra | Göster");
  assert.equal(said(disk), "pulse | warning | C: diskinde 14 GB kaldı | 24,8 GB açılabilir | Yer aç");
  assert.equal(said(hung), "broken | error | Figma yanıt vermiyor | 30 saniyedir | Bekle | Zorla kapat");
});

test("ending an app is never one press away in a capsule", () => {
  const [wait, end] = describe(hung).buttons!;
  assert.deepEqual(wait.onSystem, { do: "wait", app: "figma" });
  assert.equal(end.onSystem, undefined);
  assert.deepEqual(wantedOf(hung), { show: "force", app: "figma" });
});

test("a press opens the System tab where the event is about", () => {
  for (const event of [hung, full, disk]) assert.equal(tabOf(event), "system");
  assert.deepEqual(wantedOf(full), { show: "apps" });
  assert.deepEqual(wantedOf(disk), { show: "free" });
  assert.equal(wantedOf({ kind: "online" }), null);
});

test("their places among the events", () => {
  const wind: IslandEvent = { kind: "strong-wind", place: null, offset: 0, at: 0, speed: 0 };
  const low: IslandEvent = { kind: "battery-low", percent: 18 };
  assert.deepEqual(
    [wind, low, full, hung, disk].toSorted((a, b) => rank(a) - rank(b)).map(({ kind }) => kind),
    ["disk-full", "battery-low", "app-hung", "memory-full", "strong-wind"],
  );
});

test("two apps that hang are two events, and one that recovers takes its question back", () => {
  let state = receive(EMPTY, hung, 0, []);
  state = receive(state, { ...hung, app: "slack", name: "Slack" }, 1, []);
  assert.equal(state.waiting.length, 1);
  state = receive(EMPTY, hung, 0, []);
  state = receive(state, { kind: "app-back", app: "figma", name: "Figma" }, 1, []);
  assert.equal(state.current?.event.kind, "app-back");
  assert.equal(state.waiting.length, 0);
});
