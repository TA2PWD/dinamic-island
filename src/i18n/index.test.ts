import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { TEXTS, chooseLanguage, setLanguage, t, type Language } from "./index.ts";

const LANGUAGES = Object.keys(TEXTS) as Language[];
const PLURAL = /_(zero|one|two|few|many|other)$/;
const names = (texts: Record<string, string>) => [...new Set(Object.keys(texts).map((key) => key.replace(PLURAL, "")))].sort();
const valuesIn = (text: string) => [...new Set(text.match(/\{\{\w+\}\}/g))].sort();

afterEach(() => setLanguage("tr"));

test("every language has every text", () => {
  for (const language of LANGUAGES) assert.deepEqual(names(TEXTS[language]), names(TEXTS.tr), language);
});

test("every plural has each form its language uses", () => {
  for (const language of LANGUAGES) {
    const forms = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
    const texts: Record<string, string> = TEXTS[language];
    for (const key of Object.keys(texts).filter((key) => PLURAL.test(key)))
      for (const form of forms) assert.ok(texts[key.replace(PLURAL, `_${form}`)], `${language}: ${key} lacks ${form}`);
  }
});

test("a text takes the same values in every language", () => {
  const wanted = new Map(Object.entries(TEXTS.tr).map(([key, text]) => [key.replace(PLURAL, ""), valuesIn(text)]));
  for (const language of LANGUAGES)
    for (const [key, text] of Object.entries(TEXTS[language]))
      assert.deepEqual(valuesIn(text), wanted.get(key.replace(PLURAL, "")), `${language}: ${key}`);
});

test("values are put in, and the count picks the plural", () => {
  assert.equal(t("battery.percent", { percent: 40 }), "%40");
  assert.equal(t("missed.title", { count: 3 }), "3 olay kaçırdın");
  setLanguage("en");
  assert.equal(t("battery.percent", { percent: 40 }), "40%");
  assert.equal(t("missed.title", { count: 1 }), "1 missed event");
  assert.equal(t("missed.title", { count: 3 }), "3 missed events");
});

test("the setting comes before the language of Windows", () => {
  assert.equal(chooseLanguage("en", "tr-TR"), "en");
  assert.equal(chooseLanguage("system", "tr-TR"), "tr");
  assert.equal(chooseLanguage("system", "en-GB"), "en");
});

test("a language the island does not have", () => {
  assert.equal(chooseLanguage("system", "de-DE"), "en");
  assert.equal(chooseLanguage("de", "tr-TR"), "tr");
  assert.equal(chooseLanguage("toString", "tr-TR"), "tr");
});

test("a text the language lacks is shown in Turkish", () => {
  const texts: Record<string, string> = TEXTS.en;
  const heading = texts["missed.heading"];
  delete texts["missed.heading"];
  try {
    setLanguage("en");
    assert.equal(t("missed.heading"), "Kaçırdıkların");
  } finally {
    texts["missed.heading"] = heading;
  }
});
