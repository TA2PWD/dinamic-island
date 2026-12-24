import assert from "node:assert/strict";
import { test } from "node:test";
import { setLanguage } from "../i18n/index.ts";
import { readNote, typedTag } from "./sentence.ts";
import {
  dateOf,
  firstOf,
  foldersOf,
  freeColour,
  hashOf,
  nearnessOf,
  noteOfText,
  repeatFrom,
  sorted,
  tagNamed,
  tagsLike,
  titleOfFile,
  wallOf,
  type Note,
  type Tag,
} from "./state.ts";
import { repeatText, whenText } from "./text.ts";

/** Thursday, 24 December 2026, 20:10. */
const NOW = new Date(2026, 11, 24, 20, 10);
const now = wallOf(NOW);

const said = (wall: number | null) => {
  if (wall === null) return null;
  const date = dateOf(wall);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
};
const tr = (text: string) => readNote(text, NOW, "tr");
const en = (text: string) => readNote(text, NOW, "en");

test("a note with its time and tag in the sentence", () => {
  const read = tr("yarın 9'da yağ değişimi #araba");
  assert.deepEqual([read.title, said(read.at), read.repeat, read.tag], ["yağ değişimi", "2026-12-25 09:00", null, "araba"]);
  assert.deepEqual(read.marks, [
    { from: 0, until: 10, kind: "time" },
    { from: 24, until: 30, kind: "tag" },
  ]);
  assert.deepEqual(tr("Lastik ölçüsü 205/55 R16"), { title: "Lastik ölçüsü 205/55 R16", at: null, repeat: null, tag: null, marks: [] });
  const english = en("oil change tomorrow at 9 #Car");
  assert.deepEqual([english.title, said(english.at), english.tag], ["oil change", "2026-12-25 09:00", "Car"]);
});

test("a time without a day is the next one, a day without a time is in the morning", () => {
  assert.equal(said(tr("22.00 ilacı al").at), "2026-12-24 22:00");
  assert.equal(said(tr("18.00 kargoyu al").at), "2026-12-25 18:00");
  assert.equal(said(tr("pazartesi dişçiyi ara").at), "2026-12-28 09:00");
  assert.equal(said(tr("20 dk sonra fırını kapat").at), "2026-12-24 20:30");
  // 09.00 has passed: the next hour that begins.
  assert.equal(said(tr("bugün çöpü çıkar").at), "2026-12-24 21:00");
  assert.equal(said(en("call Deniz in 20 min").at), "2026-12-24 20:30");
});

test("repeats in Turkish", () => {
  const read = (text: string) => {
    const { title, at, repeat } = tr(text);
    return [title, said(at), repeat];
  };
  assert.deepEqual(read("her gün 22.00 ilacı al"), ["ilacı al", "2026-12-24 22:00", { every: "day" }]);
  assert.deepEqual(read("her gün ilacı al"), ["ilacı al", "2026-12-25 09:00", { every: "day" }]);
  assert.deepEqual(read("her salı ve cuma 9'da çöpü çıkar"), ["çöpü çıkar", "2026-12-25 09:00", { every: "week", days: [1, 4] }]);
  assert.deepEqual(read("her cumartesi, pazar koşu"), ["koşu", "2026-12-26 09:00", { every: "week", days: [5, 6] }]);
  assert.deepEqual(read("pazartesileri 10.00 toplantı"), ["toplantı", "2026-12-28 10:00", { every: "week", days: [0] }]);
  assert.deepEqual(read("hafta içi 8.30 alarm"), ["alarm", "2026-12-25 08:30", { every: "weekdays" }]);
  assert.deepEqual(read("her sabah 8'de vitamin"), ["vitamin", "2026-12-25 08:00", { every: "day" }]);
  assert.deepEqual(read("her ayın 5'inde kira"), ["kira", "2027-01-05 09:00", { every: "month", day: 5 }]);
  assert.deepEqual(read("her ayın 31'inde rapor"), ["rapor", "2026-12-31 09:00", { every: "month", day: 31 }]);
  assert.deepEqual(read("her yıl 3 mart doğum günü"), ["doğum günü", "2027-03-03 09:00", { every: "year", month: 3, day: 3 }]);
  // Only a word that looks like one.
  assert.deepEqual(read("her günlüğü oku"), ["her günlüğü oku", null, null]);
});

test("repeats in English", () => {
  const read = (text: string) => {
    const { title, at, repeat } = en(text);
    return [title, said(at), repeat];
  };
  assert.deepEqual(read("every Tuesday and Friday at 9 take out the bins"), ["take out the bins", "2026-12-25 09:00", { every: "week", days: [1, 4] }]);
  assert.deepEqual(read("pill every day at 22:00"), ["pill", "2026-12-24 22:00", { every: "day" }]);
  assert.deepEqual(read("standup on weekdays 9:30"), ["standup", "2026-12-25 09:30", { every: "weekdays" }]);
  assert.deepEqual(read("rent every month on the 5th"), ["rent", "2027-01-05 09:00", { every: "month", day: 5 }]);
  assert.deepEqual(read("yoga on Mondays and Wednesdays 18:00"), ["yoga", "2026-12-28 18:00", { every: "week", days: [0, 2] }]);
});

test("the tag being typed", () => {
  assert.deepEqual(typedTag("yağ değişimi #ar", 16), { from: 13, name: "ar" });
  assert.deepEqual(typedTag("#", 1), { from: 0, name: "" });
  assert.equal(typedTag("#araba ", 7), null);
  assert.equal(typedTag("a#b", 3), null);
  assert.equal(tr("C#5 akoru").tag, null);
});

const TAGS: Tag[] = [
  { id: 1, name: "Ev işleri", colour: "yellow" },
  { id: 2, name: "Araba", colour: "blue" },
  { id: 3, name: "Pazar", colour: "yellow" },
];

test("tags by their names", () => {
  assert.equal(tagNamed(TAGS, "ev_işleri")?.id, 1);
  assert.equal(tagNamed(TAGS, "EV İŞLERİ")?.id, 1);
  assert.equal(tagNamed(TAGS, "ev"), undefined);
  assert.deepEqual(tagsLike(TAGS, "ar").map(({ id }) => id), [2, 3]);
  assert.deepEqual(tagsLike(TAGS, "isl").map(({ id }) => id), [1]);
  assert.equal(tagsLike(TAGS, "").length, 3);
  assert.equal(tr(`not ${hashOf(TAGS[0])}`).tag, "Ev_işleri");
  assert.equal(freeColour(TAGS), "orange");
});

const note = (id: number, part: Partial<Note>): Note => ({
  id,
  title: `n${id}`,
  text: "",
  tag: null,
  at: null,
  repeat: null,
  done: null,
  made: id,
  files: [],
  snoozed: null,
  asks: false,
  ...part,
});

test("overdue notes come first and done ones last", () => {
  const notes = [note(1, {}), note(2, { at: now + 90 }), note(3, { done: 5 }), note(4, { at: now - 90 }), note(5, {}), note(6, { done: 9, at: now - 500 })];
  assert.deepEqual(sorted(notes).map(({ id }) => id), [4, 2, 5, 1, 6, 3]);
  assert.deepEqual(notes.map((one) => nearnessOf(one, now)), [null, null, null, "past", null, null]);
  assert.equal(nearnessOf(note(1, { at: now + 20 }), now), "near");
  assert.equal(nearnessOf(note(1, { at: now - 20, snoozed: now + 10 }), now), "near");
});

test("a folder for each tag, and one for the rest", () => {
  const notes = [note(1, { tag: 2, at: now + 50 }), note(2, { tag: 2, at: now + 5 }), note(3, {})];
  const folders = foldersOf({ notes, tags: TAGS });
  assert.deepEqual(folders.map(({ tag, notes, next }) => [tag?.id ?? null, notes.length, next?.id ?? null]), [
    [1, 0, null],
    [2, 2, 2],
    [3, 0, null],
    [null, 1, null],
  ]);
});

test("the last day of a short month stands for the 31st", () => {
  const last = wallOf(new Date(2027, 0, 31, 9));
  assert.equal(said(firstOf(repeatFrom("month", last), last, last)), "2027-02-28 09:00");
});

test("a copied text as a note", () => {
  assert.deepEqual(noteOfText("\nAlınacaklar\r\nsüt\r\nekmek\n"), { title: "Alınacaklar", text: "süt\nekmek" });
  const long = "a".repeat(201);
  assert.deepEqual(noteOfText(long), { title: long, text: long });
});

test("how times and repeats are written", () => {
  setLanguage("tr");
  const text = (date: Date, near = false) => whenText(wallOf(date), now, "tr", false, near);
  assert.equal(text(new Date(2026, 11, 24, 22)), "22.00");
  assert.equal(text(new Date(2026, 11, 25, 9)), "Yarın 09.00");
  assert.equal(text(new Date(2026, 11, 23, 9)), "Dün 09.00");
  assert.equal(text(new Date(2026, 11, 30, 10)), "Çar 10.00");
  assert.equal(text(new Date(2027, 0, 5, 9)), "5 Oca 09.00");
  assert.equal(text(new Date(2026, 11, 24, 20, 30), true), "20 dk sonra");
  assert.equal(repeatText({ every: "week", days: [1, 4] }, "tr"), "Sal, Cum");
  assert.equal(repeatText({ every: "day" }, "tr"), "Her gün");
  assert.equal(titleOfFile("servis fişi.pdf"), "servis fişi");
  assert.equal(titleOfFile(".gitignore"), ".gitignore");
});
