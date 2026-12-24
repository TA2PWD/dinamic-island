import assert from "node:assert/strict";
import { test } from "node:test";
import type { Language } from "../i18n/index.ts";
import { readDay, readHours, readSentence } from "./sentence.ts";
import { keyOf } from "./state.ts";

/** Monday 21 December 2026, 20:09. */
const NOW = new Date(2026, 11, 21, 20, 9);
const clock = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

/** "title | day | hours" */
function said(text: string, language: Language): string {
  const { title, day, hours } = readSentence(text, NOW, language);
  const time = hours === undefined ? "-" : hours === null ? "all" : `${clock(hours.from)}-${clock(hours.to)}`;
  return `${title} | ${day ? keyOf(day).slice(5) : "-"} | ${time}`;
}

const check = (language: Language, sentences: Record<string, string>) => {
  for (const [text, wanted] of Object.entries(sentences)) assert.equal(said(text, language), wanted, text);
};

test("Turkish days", () => {
  check("tr", {
    "Diş randevusu yarın 14.00": "Diş randevusu | 12-22 | 14:00-15:00",
    "Dis randevusu yarin": "Dis randevusu | 12-22 | -",
    "Öbür gün pazar alışverişi": "pazar alışverişi | 12-23 | -",
    "Cuma günü sunum": "sunum | 12-25 | -",
    "cumartesiye bilet al": "bilet al | 12-26 | -",
    "haftaya salı veli toplantısı": "veli toplantısı | 12-29 | -",
    "Haftaya bakım": "bakım | 12-28 | -",
    "3 gün sonra kargo": "kargo | 12-24 | -",
    "Yılbaşı 31 Aralık'ta": "Yılbaşı | 12-31 | -",
    "Muayene 5 Ocak": "Muayene | 01-05 | -",
    "Uçuş 25.12.2026": "Uçuş | 12-25 | -",
    "Uçuş 25.12": "Uçuş | 12-25 | -",
    "Uçuş 05/01": "Uçuş | 01-05 | -",
    "Cuma 25 Aralık uçuş": "uçuş | 12-25 | -",
    "Pazar 25 Aralık": "Pazar | 12-25 | -",
  });
  assert.equal(readSentence("5 Ocak", NOW, "tr").day?.getFullYear(), 2027);
  assert.equal(readSentence("5 Ocak 2028", NOW, "tr").day?.getFullYear(), 2028);
  assert.equal(readSentence("30 Şubat", NOW, "tr").day, null);
});

test("Turkish times", () => {
  check("tr", {
    "Spor 17.30-19.00": "Spor | - | 17:30-19:00",
    "Spor 9-10": "Spor | - | 9:00-10:00",
    "Mesai 9-5": "Mesai | - | 9:00-17:00",
    "Nöbet 22-02": "Nöbet | - | 22:00-26:00",
    "Yemek akşam 8'de": "Yemek | - | 20:00-21:00",
    "Kahvaltı sabah 9 buçukta": "Kahvaltı | - | 9:30-10:30",
    "Toplantı saat 3'te": "Toplantı | - | 15:00-16:00",
    "Uçuş 03.00": "Uçuş | - | 3:00-4:00",
    "Film gece 11": "Film | - | 23:00-24:00",
    "Ders 14'ten 16'ya kadar": "Ders | - | 14:00-16:00",
    "Kuaför yarın 10.00 2 saat": "Kuaför | 12-22 | 10:00-12:00",
    "Yürüyüş 18.00 yarım saat": "Yürüyüş | - | 18:00-18:30",
    "Tatil cuma tüm gün": "Tatil | 12-25 | all",
    "İlaç 2 saat sonra": "İlaç | 12-21 | 22:09-23:09",
  });
});

test("what only looks like a time stays in the title", () => {
  check("tr", {
    "Akşam yemeği": "Akşam yemeği | - | -",
    "3 kişilik masa": "3 kişilik masa | - | -",
    "Matematik 2 saat": "Matematik 2 saat | - | -",
    "Masal okuma": "Masal okuma | - | -",
    "Saat 99'da": "Saat 99'da | - | -",
  });
  check("en", { "Dinner for 4": "Dinner for 4 | - | -", "Sun cream": "Sun cream | - | -", "9 to 5 film": "9 to 5 film | - | -" });
});

test("English days and times", () => {
  check("en", {
    "Dentist tomorrow 2pm": "Dentist | 12-22 | 14:00-15:00",
    "Dentist tomorrow at 14:00": "Dentist | 12-22 | 14:00-15:00",
    "Standup on Friday at 9": "Standup | 12-25 | 9:00-10:00",
    "Review next Tuesday 2-3pm": "Review | 12-29 | 14:00-15:00",
    "Lunch 11-1pm": "Lunch | - | 11:00-13:00",
    "Class from 9 to 10": "Class | - | 9:00-10:00",
    "Party 31st of December at 9.30 pm": "Party | 12-31 | 21:30-22:30",
    "Trip January 5th all day": "Trip | 01-05 | all",
    "Call in 3 days": "Call | 12-24 | -",
    "Walk at 6 for 30 min": "Walk | - | 18:00-18:30",
    "Day after tomorrow haircut": "haircut | 12-23 | -",
    "Flight 12:15 am": "Flight | - | 0:15-1:15",
  });
});

test("today's weekday is today only while its time is ahead", () => {
  check("tr", { "Dizi pazartesi 21.00": "Dizi | 12-21 | 21:00-22:00", "Ders pazartesi 10.00": "Ders | 12-28 | 10:00-11:00" });
});

test("the marks are where the words are", () => {
  const text = "İş çıkışı YARIN saat 14.00'te diş";
  const { marks, title } = readSentence(text, NOW, "tr");
  assert.deepEqual(marks.map(([from, until]) => text.slice(from, until)), ["YARIN", "saat 14.00'te"]);
  assert.equal(title, "İş çıkışı diş");
});

test("a day or a time typed on its own", () => {
  const day = (text: string) => { const found = readDay(text, NOW, "tr"); return found && keyOf(found); };
  assert.deepEqual(["22", "5", "yarın", "23 Ara Çar", "99", "elma"].map(day), ["2026-12-22", "2027-01-05", "2026-12-22", "2026-12-23", null, null]);
  assert.deepEqual(readHours("14", NOW, "tr"), { from: 840, to: 900 });
  assert.deepEqual(readHours("14.30 – 16", NOW, "tr"), { from: 870, to: 960 });
  assert.equal(readHours("tüm gün", NOW, "tr"), null);
  assert.deepEqual(readHours("ÖS 9:30 – ÖS 10:30", NOW, "tr"), { from: 1290, to: 1350 });
  assert.deepEqual(readHours("9:30 pm – 10:30 pm", NOW, "en"), { from: 1290, to: 1350 });
  assert.equal(readHours("elma", NOW, "tr"), undefined);
});
