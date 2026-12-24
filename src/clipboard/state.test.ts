import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY, appsToSkip, codesOf, endingOf, filtered, folderOf, searched, shortLink, siteOf, sizeText, stepTo, type Copy } from "./state.ts";

const copy = (id: number, more: Partial<Copy>): Copy => ({
  id,
  kind: "text",
  text: "",
  title: null,
  colour: null,
  app: null,
  at: 0,
  pinned: false,
  name: "",
  size: null,
  bytes: null,
  paths: [],
  ...more,
});
const ids = (copies: Copy[]) => copies.map(({ id }) => id);

test("a colour is among the texts", () => {
  const copies = [copy(1, {}), copy(2, { kind: "colour", pinned: true }), copy(3, { kind: "file" })];
  assert.deepEqual(ids(filtered(copies, "all")), [1, 2, 3]);
  assert.deepEqual(ids(filtered(copies, "text")), [1, 2]);
  assert.deepEqual(ids(filtered(copies, "pinned")), [2]);
  assert.deepEqual(ids(filtered(copies, "file")), [3]);
});

test("the search finds words anywhere, without accents and capitals", () => {
  const copies = [copy(1, { text: "Moda Cad. No 12, KADIKÖY" }), copy(2, { text: "TR00", name: "IBAN" }), copy(3, { app: { exe: "a", name: "Word" } })];
  assert.deepEqual(ids(searched(copies, "kadikoy 12")), [1]);
  assert.deepEqual(ids(searched(copies, "ıban")), [2]);
  assert.deepEqual(ids(searched(copies, "word")), [3]);
  assert.deepEqual(ids(searched(copies, "moda word")), []);
  assert.deepEqual(ids(searched(copies, " ")), [1, 2, 3]);
});

test("links are short to read", () => {
  assert.equal(shortLink("https://www.github.com/tauri-apps/"), "github.com/tauri-apps");
  assert.equal(siteOf("http://ornek.com?a=1"), "ornek.com");
});

test("a colour in each of its ways", () => {
  const { hex, rgb, hsl } = codesOf([63, 217, 200]);
  assert.deepEqual([hex.shown, rgb.shown, hsl.shown], ["#3FD9C8", "63, 217, 200", "173, 67, 55"]);
  assert.equal(hsl.written, "hsl(173, 67%, 55%)");
  assert.equal(codesOf([128, 128, 128]).hsl.shown, "0, 0, 50");
  assert.equal(codesOf([255, 0, 1]).hsl.shown, "0, 100, 50");
});

test("files: size, folder and ending", () => {
  assert.equal(sizeText(4_404_019, "tr"), "4,2 MB");
  assert.equal(sizeText(500, "en"), "500 B");
  assert.equal(sizeText(1_020, "en"), "1 KB");
  assert.equal(folderOf("C:\\Users\\deniz\\Belgeler\\Raporlar\\rapor.pdf"), "Belgeler › Raporlar");
  assert.equal(folderOf("D:\\rapor.pdf"), "D:");
  assert.deepEqual(["a\\rapor.pdf", "a.b\\rapor", "a\\.env", "a\\x.backup"].map(endingOf), ["PDF", null, null, null]);
});

test("apps to skip come once each, without the skipped ones", () => {
  const [word, bank] = [{ exe: "word.exe", name: "Word" }, { exe: "bank.exe", name: "Banka" }];
  const copies = [copy(1, { app: word }), copy(2, { app: bank }), copy(3, { app: word }), copy(4, {})];
  assert.deepEqual(appsToSkip({ ...EMPTY, copies }), [word, bank]);
  assert.deepEqual(appsToSkip({ ...EMPTY, copies, choices: { ...EMPTY.choices, skipped: [bank] } }), [word]);
});

test("the arrow keys walk over the cards", () => {
  assert.equal(stepTo(0, "ArrowRight", 6), 1);
  assert.equal(stepTo(0, "ArrowLeft", 6), null);
  assert.equal(stepTo(1, "ArrowDown", 6), 5);
  assert.equal(stepTo(3, "ArrowDown", 6), 5);
  assert.equal(stepTo(5, "ArrowDown", 6), null);
  assert.equal(stepTo(2, "ArrowUp", 6), null);
  assert.equal(stepTo(2, "a", 6), null);
});
