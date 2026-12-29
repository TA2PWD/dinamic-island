import assert from "node:assert/strict";
import { test } from "node:test";
import { NONE as NO_CALENDARS } from "../../calendar/state.ts";
import type { Copy } from "../../clipboard/state.ts";
import type { Note } from "../../notes/state.ts";
import { NOTHING, type FoundApp, type FoundFile, type Rates, type Results } from "../../search/state.ts";
import { NONE as NO_SOUND, type Device } from "../../sound/state.ts";
import { NONE as NO_TIMERS, type Timer } from "../../timers/state.ts";
import { listFor } from "./list.ts";
import type { Around } from "./shown.ts";

const NOW = new Date(2026, 11, 30, 14, 0);
const DAY = 24 * 3600_000;
const RATES: Rates = { date: "2026-12-30", rates: { EUR: 1, USD: 1.175, TRY: 47 } };

const app = (name: string, more: Partial<FoundApp> = {}): FoundApp => ({ id: name, name, admin: true, last: null, rank: 1, opens: 0, ...more });
const file = (name: string, more: Partial<FoundFile> = {}): FoundFile => ({
  path: `C:\\${name}`, name, folder: false, within: "Belgeler", rank: 1, opens: 0, changed: NOW.getTime() - DAY, bytes: 4_404_019, count: null, ...more,
});
const note = (title: string): Note => ({ id: 7, title, text: "", tag: null, at: null, repeat: null, done: null, made: 0, files: [], snoozed: null, asks: false });
const copy = (text: string): Copy => ({
  id: 5, kind: "text", text, title: null, colour: null, app: { exe: "w", name: "WhatsApp" }, at: NOW.getTime() - 2 * 3600_000, pinned: false, name: "", size: null, bytes: null, paths: [],
});
const speaker: Device = { id: "d", input: false, current: true, name: "", kind: "speaker", link: "built-in", battery: null, volume: 64, muted: false };

const around = (typed: string, more: Partial<Around> = {}): Around => ({
  typed, now: NOW, language: "tr", hour12: false, tags: [], calendars: NO_CALENDARS, accounts: [], sound: { ...NO_SOUND, devices: [speaker] }, timers: NO_TIMERS,
  rates: RATES, noRates: false, brightness: undefined, openTab: () => {}, done: () => {}, failed: () => {}, ...more,
});
const list = (typed: string, results: Partial<Results> = {}, kept: { notes?: Note[]; copies?: Copy[]; reading?: boolean } = {}, more: Partial<Around> = {}) =>
  listFor("all", { ...NOTHING, ...results }, { notes: [], copies: [], reading: false, ...kept }, around(typed, more));
const titles = (typed: string, ...rest: Parameters<typeof list> extends [string, ...infer Rest] ? Rest : never) => list(typed, ...rest).map(({ title }) => title);

test("the best is first, the web last, and there are five at most", () => {
  const files = ["rapor.pdf", "rapor 2.pdf", "rapor 3.pdf", "rapor 4.pdf", "rapor 5.pdf"].map((name) => file(name));
  assert.deepEqual(titles("rap", { files, apps: [app("Rapid", { opens: 3 })] }), ["Rapid", "rapor.pdf", "rapor 2.pdf", "rapor 3.pdf", "“rap” için internette ara"]);
  // The row about the first reading takes a place.
  assert.equal(list("rap", { files }, { reading: true }).length, 4);
  assert.deepEqual(list("qqq"), []);
});

test("with a filter there is only that kind, and no web", () => {
  const files = Array.from({ length: 9 }, (_, at) => file(`rapor ${at}.pdf`));
  const all = listFor("file", { apps: [], files }, { notes: [note("Rapor")], copies: [], reading: false }, around("rap"));
  assert.equal(all.length, 9);
  assert.ok(all.every(({ key }) => key.startsWith("file ")));
});

test("answers come as they are written in Turkish", () => {
  assert.deepEqual([list("240*18")[0].title, list("240*18")[0].answer], ["240 × 18", "4.320"]);
  const [money] = list("50 dolar");
  assert.deepEqual([money.title, money.answer, money.detail], ["50 ABD doları", "2.000,00 TL", "1 dolar 40,00 TL, 30 Aralık kuru"]);
  assert.equal(list("100 lira kaç dolar")[0].detail, "1 dolar 40,00 TL, 30 Aralık kuru");
  assert.deepEqual([list("12 inç")[0].answer, list("12 inç")[0].detail], ["30,48 cm", "Uzunluk"]);
});

test("without the rates there is nothing to paste", () => {
  const [asking] = list("50 dolar", {}, {}, { rates: null });
  assert.deepEqual([asking.main, asking.lines], [null, ["Kur alınıyor"]]);
  assert.deepEqual(list("50 dolar", {}, {}, { rates: null, noRates: true })[0].lines, ["Kur alınamadı, internet gerekiyor"]);
});

test("a timer starts only while there is room for it", () => {
  const [timer, row] = list("25 dk odak");
  assert.deepEqual([timer.title, timer.main?.text, row.title], ["25 dakikalık odak", "Başlat", "“25 dk odak” notu ekle"]);
  assert.equal(list("çay 4 dk")[0].title, "4 dakikalık çay");
  const running: Timer = { id: 1, name: null, set: 0, length: 1, run: { state: "running", ends: 0 }, focus: null };
  const full = list("25 dk odak", {}, {}, { timers: { ...NO_TIMERS, timers: [running, running, running] } })[0];
  assert.deepEqual([full.main, full.lines[1]], [null, "Üç zamanlayıcı da dolu"]);
});

test("a plan is a note and an event, unless something has that name", () => {
  const plan = titles("yarın 9'da kargoyu al");
  assert.deepEqual(plan.slice(0, 2), ["Kargoyu al", "“Kargoyu al” etkinliği ekle"]);
  assert.deepEqual(list("yarın 9'da kargoyu al")[0].lines, ["Yarın 09.00", "Hatırlatmalı not"]);
  assert.equal(titles("yarın toplantı", { files: [file("yarın toplantı.docx", { rank: 0 })] })[0], "yarın toplantı.docx");
});

test("commands say how it is now, and those that stop the computer ask", () => {
  const [mute, page] = list("sesi kapat");
  assert.deepEqual([mute.title, mute.lines[1], page.title], ["Sesi kapat", "Şu an %64", "Ses ayarları"]);
  assert.equal(list("ses 30")[0].title, "Sesi %30 yap");
  assert.equal(list("parlaklık 50", {}, {}, { brightness: 80 })[0].title, "Parlaklığı %50 yap");
  const still = list("parlaklık 50", {}, {}, { brightness: null })[0];
  assert.deepEqual([still.title, still.main], ["Parlaklık", null]);
  assert.equal(list("bilgisayarı kapat")[0].asks, "shut-down");
  assert.equal(list("kilitle")[0].asks, undefined);
});

test("Enter ticks a note in the card, and opens it in a row", () => {
  assert.equal(list("rapor", {}, { notes: [note("Raporu gönder")] })[0].main?.text, "Tamamlandı");
  const [, row] = list("rapor", { files: [file("rapor.pdf", { rank: 0 })] }, { notes: [note("Raporu gönder")] });
  assert.deepEqual([row.main?.text, row.other?.text], ["Aç", "Tamamlandı"]);
});

test("what is said under a result", () => {
  const [folder] = list("rap", { files: [file("Raporlar", { folder: true, count: 14 })] });
  assert.deepEqual([folder.detail, folder.kind], ["Belgeler, 14 öğe", "Klasör"]);
  assert.deepEqual(list("rap", { files: [file("rapor.pdf")] })[0].lines, ["4,2 MB, dün", "Belgeler"]);
  assert.equal(list("wor", { apps: [app("Word", { last: NOW.getTime() })] })[0].detail, "Bugün açıldı");
  const [text] = list("hazır", {}, { copies: [copy("Hepsi yarın hazır olur")] });
  assert.deepEqual([text.detail, text.lines], ["WhatsApp, 2 sa", ["WhatsApp", "2 saat önce"]]);
});
