import assert from "node:assert/strict";
import { test } from "node:test";
import { fold, piecesOf } from "./fold.ts";

test("capitals and accents make no difference", () => {
  assert.equal(fold("KADIKÖY İşi Çağrı"), "kadikoy isi cagri");
  assert.equal(fold("o\u0308ykü"), "oyku");
  assert.equal(fold("Straße Привет Łódź"), "straße привет lodz");
});

const marked = (text: string, typed: string) =>
  piecesOf(text, typed).map(({ text, typed }) => (typed ? `[${text}]` : text)).join("");

test("the typed letters are marked where they stand", () => {
  assert.equal(marked("Raporlar", "rap"), "[Rap]orlar");
  assert.equal(marked("İş raporu", "is rap"), "[İş] [rap]oru");
  assert.equal(marked("grafik raf", "raf"), "grafik [raf]");
  assert.equal(marked("grafik", "raf"), "g[raf]ik");
  assert.equal(marked("o\u0308ykü", "yk"), "o\u0308[yk]ü");
  assert.equal(marked("Visual Studio Code", "vs code"), "Visual Studio [Code]");
  assert.equal(marked("rapor", ""), "rapor");
});
