import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entry } from "../calendar/state.ts";
import type { Copy } from "../clipboard/state.ts";
import type { Language } from "../i18n/index.ts";
import type { Note } from "../notes/state.ts";
import { answerOf, plannedIn } from "./answer.ts";
import { SETTINGS_PAGES, levelOf, readCommand } from "./commands.ts";
import { amountText, exchanged, moneyText, oneText, readExchange } from "./money.ts";
import { numberText, readNumber, roughText } from "./numbers.ts";
import { findCopies, findEvents, findNotes, findSettings, rankOf, varied, type Found } from "./rank.ts";
import type { FoundFile, Rank } from "./state.ts";
import { readSum } from "./sums.ts";
import { readTimer } from "./timer.ts";
import { UNITS, readConversion } from "./units.ts";

/** Wednesday 30 December 2026, 14:00. */
const NOW = new Date(2026, 11, 30, 14, 0);
const MINUTE = 60_000;

test("numbers are read as each language writes them", () => {
  const read = (text: string) => [readNumber(text, "tr"), readNumber(text, "en")];
  assert.deepEqual(read("1.250"), [1250, 1.25]);
  assert.deepEqual(read("1,250"), [1.25, 1250]);
  assert.deepEqual(read("3.5"), [3.5, 3.5]);
  assert.deepEqual(read("1.250.000"), [1250000, 1250000]);
  assert.deepEqual(read("1.250,75"), [1250.75, 1250.75]);
  assert.deepEqual(read("0.125"), [0.125, 0.125]);
  assert.deepEqual(read("1.2.3"), [null, null]);
  assert.deepEqual([numberText(0.1 + 0.2, "tr"), numberText(-0, "tr"), numberText(4320, "tr")], ["0,3", "0", "4.320"]);
  assert.deepEqual([roughText(3.10686, "tr"), roughText(0.0352739, "tr")], ["3,11", "0,0353"]);
});

test("sums", () => {
  const sum = (text: string, language: Language = "tr") => {
    const read = readSum(text, language);
    return read && `${read.label} = ${numberText(read.value, language)}`;
  };
  assert.equal(sum("240*18"), "240 × 18 = 4.320");
  assert.equal(sum("2+3*4^2"), "2 + 3 × 4^2 = 50");
  assert.equal(sum("(3+4)/2 ="), "(3 + 4) ÷ 2 = 3,5");
  assert.equal(sum("-5 + 3"), "−5 + 3 = -2");
  assert.equal(sum("4*-2"), "4 × −2 = -8");
  assert.equal(sum("12x5"), "12 × 5 = 60");
  assert.equal(sum("7 çarpı 8"), "7 × 8 = 56");
  assert.equal(sum("250 + %20"), "250 + %20 = 300");
  assert.equal(sum("250 - 20%", "en"), "250 − 20% = 200");
  assert.equal(sum("1.250,5 + 1"), "1.250,5 + 1 = 1.251,5");
  assert.equal(sum("200'ün %15'i"), "200 × %15 = 30");
  assert.equal(sum("15% of 200", "en"), "200 × 15% = 30");
});

test("what only looks like a sum is none", () => {
  for (const text of ["240", "-5", "1/0", "12/05/2026", "12-5-2026", "2025-2026", "0532 123 45 67", "rapor-2", "3+", "(3+4", "x", ""]) assert.equal(readSum(text, "tr"), null, text);
});

test("units", () => {
  const turned = (text: string, language: Language = "tr") => {
    const read = readConversion(text, language);
    return read && `${roughText(read.value, language)} ${read.to.id}`;
  };
  assert.equal(turned("12 inç"), "30,48 cm");
  assert.equal(turned("12 in", "en"), "30.48 cm");
  assert.equal(turned("5 km kaç mil"), "3,11 mi");
  assert.equal(turned("5 km'yi metreye çevir"), "5.000 m");
  assert.equal(turned("12 cm in inches", "en"), "4.72 in");
  assert.equal(turned("30 derece"), "86 f");
  assert.equal(turned("-5 c in f", "en"), "23 f");
  assert.equal(turned("300 k"), "26,85 c");
  assert.equal(turned("3 saat kaç dakika"), "180 min");
  assert.equal(turned("70 kilo"), "154,32 lb");
  assert.equal(turned("100 km/h kaç m/s"), "27,78 ms");
  for (const text of ["12", "inç", "12 elma", "5 km kaç kilo", "3 saat", "5 km koşu", "-3 kg"]) assert.equal(readConversion(text, "tr"), null, text);
});

test("each unit becomes another one of its kind", () => {
  for (const { id, into, kind } of UNITS) if (into) assert.equal(UNITS.find((unit) => unit.id === into)?.kind, kind, id);
});

test("money", () => {
  const read = (text: string, language: Language = "tr") => {
    const exchange = readExchange(text, language);
    return exchange && `${exchange.amount} ${exchange.from} ${exchange.to}`;
  };
  assert.equal(read("50 dolar"), "50 USD TRY");
  assert.equal(read("$50", "en"), "50 USD TRY");
  assert.equal(read("1.500 tl"), "1500 TRY USD");
  assert.equal(read("50 dolar kaç euro"), "50 USD EUR");
  assert.equal(read("50 doları euroya çevir"), "50 USD EUR");
  assert.equal(read("20 usd to gbp", "en"), "20 USD GBP");
  assert.equal(read("20 euro kaç para"), null);
  assert.equal(read("20 dolar kaç dolar"), null);
  const rates = { date: "2026-12-30", rates: { EUR: 1, USD: 1.25, TRY: 50 } };
  assert.equal(exchanged({ amount: 50, from: "USD", to: "TRY" }, rates), 2000);
  assert.equal(exchanged({ amount: 50, from: "USD", to: "JPY" }, rates), null);
  assert.equal(exchanged({ amount: 50, from: "USD", to: "TRY" }, null), null);
  assert.deepEqual([moneyText(2000, "TRY", "tr"), moneyText(46.8, "USD", "en"), oneText("USD", "tr"), oneText("CHF", "tr")], ["2.000,00 TL", "46.80 USD", "1 dolar", "1 CHF"]);
  assert.match(amountText(50, "USD", "tr"), /^50 ABD doları$/i);
});

test("timers", () => {
  const read = (text: string) => {
    const timer = readTimer(text, NOW);
    return timer && [timer.length && timer.length / MINUTE, timer.name, timer.focus];
  };
  assert.deepEqual(read("25 dk odak"), [25, null, true]);
  assert.deepEqual(read("25 min focus"), [25, null, true]);
  assert.deepEqual(read("çay 4 dk"), [4, "çay", false]);
  assert.deepEqual(read("10 dakikalık Mola"), [10, "Mola", false]);
  assert.deepEqual(read("1 sa 20 dk"), [80, null, false]);
  assert.deepEqual(read("15 dk zamanlayıcı kur"), [15, null, false]);
  assert.deepEqual(read("pomodoro"), [null, null, true]);
  for (const text of ["25", "5 m", "1 saat sonra ara", "rapor", "9 saat", "saat 9'da toplantı"]) assert.equal(read(text), null, text);
});

test("commands", () => {
  const said = (text: string) => JSON.stringify(readCommand(text));
  assert.equal(said("sesi kapat"), '{"what":"mute"}');
  assert.equal(said("Sesi Aç"), '{"what":"unmute"}');
  assert.equal(said("mute"), '{"what":"mute"}');
  assert.equal(said("ses 40"), '{"what":"volume","to":40}');
  assert.equal(said("sesi %40 yap"), '{"what":"volume","to":40}');
  assert.equal(said("set volume to 40"), '{"what":"volume","to":40}');
  assert.equal(said("sesi kıs"), '{"what":"volume","by":-10}');
  assert.equal(said("parlaklığı 50 yap"), '{"what":"brightness","to":50}');
  assert.equal(said("kilitle"), '{"what":"lock"}');
  assert.equal(said("lock the computer"), '{"what":"lock"}');
  assert.equal(said("uyku modu"), '{"what":"sleep"}');
  assert.equal(said("put the computer to sleep"), '{"what":"sleep"}');
  assert.equal(said("yeniden başlat"), '{"what":"restart"}');
  assert.equal(said("Bilgisayarı kapat"), '{"what":"shut-down"}');
  assert.equal(said("turn off the pc"), '{"what":"shut-down"}');
  for (const text of ["kapat", "ses", "ses 140", "ses kaydı 40", "turn off", "bilgisayar", "lockdown.pdf"]) assert.equal(readCommand(text), null, text);
  assert.deepEqual([levelOf({ by: -10 }, 4), levelOf({ to: 40 }, 90), levelOf({ by: 10 }, 60)], [0, 40, 70]);
});

test("a text is one question at most", () => {
  const is = (text: string) => answerOf(text, NOW, "tr")?.is ?? null;
  assert.deepEqual(["240*18", "12 inç", "50 dolar", "25 dk odak", "sesi kapat", "10 pound", "rapor", "wor"].map(is), ["sum", "conversion", "money", "timer", "command", "conversion", null, null]);
  assert.equal(plannedIn("yarın 9'da kargoyu al", NOW, "tr")?.title, "kargoyu al");
  assert.equal(plannedIn("rapor", NOW, "tr"), null);
  assert.equal(plannedIn("yarın", NOW, "tr"), null);
});

test("a name fits better the nearer it is", () => {
  assert.equal(rankOf("Rapor.pdf", "rapor"), 0);
  assert.equal(rankOf("Raporlar", "rapor"), 1);
  assert.equal(rankOf("rapor.2.pdf", "rapor"), 1);
  assert.equal(rankOf("eski-rapor.pdf", "rapor"), 2);
  assert.equal(rankOf("rapor.pdf", "apor"), 3);
  assert.equal(rankOf("rapor.pdf", "rapor 2"), null);
  assert.equal(rankOf("rapor.pdf", " "), null);
});

const file = (name: string, rank: Rank, folder = false, opens = 0): Found => {
  const found: FoundFile = { path: `C:\\${name}`, name, folder, within: "C:", rank, opens, changed: 0, bytes: 0, count: null };
  return { key: name, is: "file", file: found, rank, opens };
};
const note = (id: number, title: string, text = "", done: number | null = null) => ({ id, title, text, done }) as Note;
const event = (id: string, title: string, start: number) => ({ id, title, when: { kind: "timed", start, end: start + MINUTE } }) as Entry;
const copy = (id: number, text: string) => ({ id, text, name: "", title: null }) as Copy;

test("notes, events and copies are searched too", () => {
  const keys = (found: Found[]) => found.map(({ key, rank }) => `${key} ${rank}`);
  assert.deepEqual(keys(findNotes([note(1, "Raporu gönder"), note(2, "Liste", "rapor yaz"), note(3, "Rapor", "", 5)], "rapor")), ["note 1 1", "note 2 3"]);
  const now = NOW.getTime();
  const events = [event("past", "Toplantı", now - 9 * MINUTE), event("next", "Toplantı", now + 9 * MINUTE), event("soon", "Toplantı", now + 5 * MINUTE), event("other", "Rapor toplantısı", now + MINUTE)];
  assert.deepEqual(keys(findEvents(events, "topl", now)), ["event other 2", "event soon 1"]);
  assert.deepEqual(keys(findCopies([copy(1, "Toplantı yarın"), copy(2, "x stoplar")], "topl")), ["copy 1 2", "copy 2 3"]);
  assert.deepEqual(findSettings("ses ay", (page) => (page === "sound" ? "Ses ayarları" : page)).map(({ key }) => key), ["setting sound"]);
  assert.deepEqual(findSettings("wifi", (page) => page).map(({ key }) => key), ["setting network-wifi"]);
  assert.deepEqual(findSettings("se", () => "Ses ayarları"), []);
});

test("the best comes first, and one of each kind before a second one", () => {
  const names = (all: Found[], room: number) => varied(all, room).map(({ key }) => key);
  const files = [file("rapor.pdf", 0), file("rapor 1", 1), file("rapor 2", 1), file("rapor 3", 1), file("Raporlar", 1, true)];
  const notes = findNotes([note(1, "Aylık rapor")], "rapor");
  assert.deepEqual(names([...files, ...notes], 4), ["rapor.pdf", "rapor 1", "Raporlar", "note 1"]);
  assert.deepEqual(names([file("a", 1), file("b", 1, false, 3), file("c", 3, true)], 2), ["b", "a"]);
  assert.deepEqual(names([], 4), []);
});

test("every page of the settings has an address Windows can read", () => {
  for (const page of SETTINGS_PAGES) assert.match(page, /^[a-z-]+$/);
});
