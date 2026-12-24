import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { describe } from "../events/describe.ts";
import { setLanguage } from "../i18n/index.ts";
import { daysFrom, hoursFrom, outlook, placeTime, weekOutlook, type Forecast, type Hour } from "./state.ts";
import { degrees, fullNameOf, iconOf, regionOf, summary, weekSummary } from "./text.ts";

afterEach(() => setLanguage("tr"));

/** 20:00 on Monday 21 December 2026 at the place, whose clock is 3 hours ahead. */
const OFFSET = 10_800;
const START = Date.UTC(2026, 11, 21, 20) / 1000 - OFFSET;
const NOW = START + 600;
const HOUR = 3600;

function forecast(change: (hour: Hour, i: number) => Partial<Hour> = () => ({}), code = 3): Forecast {
  const hours = Array.from({ length: 48 }, (_, i) => {
    const hour: Hour = { at: START + i * HOUR, temperature: 8, chance: 10, code: 3, day: false, wind: 10, gusts: 20 };
    return { ...hour, ...change(hour, i) };
  });
  const days = Array.from({ length: 7 }, (_, i) => ({ at: START - 20 * HOUR + i * 24 * HOUR, high: 11, low: 5, chance: 10, code: 3 }));
  return { read: START, offset: OFFSET, now: { temperature: 9, feels: 7, humidity: 72, wind: 14, code, day: false }, hours, days };
}
const says = (of: Forecast) => summary(of, NOW, false);

test("the first thing that fits is what the hours say", () => {
  const rain = forecast((_, i) => (i >= 3 && i < 8 ? { chance: 80, code: 61 } : { temperature: -1 }));
  assert.equal(says(rain), "Yağmur 23.00'te başlıyor");
  assert.equal(says(forecast((_, i) => (i === 4 ? { chance: 60, code: 73 } : {}))), "Kar 00.00'da başlıyor");
  assert.equal(says(forecast((_, i) => ({ chance: i < 6 ? 90 : 20 }), 61)), "Yağmur 02.00'de duruyor");
  assert.equal(says(forecast(() => ({ chance: 90 }), 71)), "Kar gün boyu sürüyor");
  assert.equal(says(forecast((_, i) => (i >= 8 ? { temperature: -2, gusts: 90 } : {}))), "04.00'te don bekleniyor");
  assert.equal(says(forecast(() => ({ temperature: -2 }))), "Don var");
  assert.equal(says(forecast((_, i) => (i === 10 ? { gusts: 60 } : {}))), "06.00'da kuvvetli rüzgâr");
  assert.equal(says(forecast()), "Gün boyu bulutlu");
  setLanguage("en");
  assert.equal(says(rain), "Rain starts at 23:00");
});

test("rain far away, and frost and wind later than 12 hours, are not told yet", () => {
  assert.equal(outlook(forecast((_, i) => (i === 24 ? { chance: 90 } : {})), NOW).what, "sky");
  assert.equal(outlook(forecast((_, i) => (i === 12 ? { temperature: -5, wind: 80 } : {})), NOW).what, "sky");
});

test("the week tells of snow, then rain, then frost", () => {
  const week = (...changes: [number, object][]) => {
    const of = forecast();
    for (const [i, change] of changes) Object.assign(of.days[i], change);
    return weekSummary(of, NOW);
  };
  assert.equal(week([0, { chance: 90, code: 61 }], [3, { chance: 70, code: 73 }]), "Perşembe kar bekleniyor");
  assert.equal(week([0, { chance: 90, code: 61 }]), "Bugün yağmur bekleniyor");
  assert.equal(week([1, { low: -1 }]), "Salı don bekleniyor");
  assert.equal(week(), "Haftanın çoğu bulutlu");
  assert.equal(weekOutlook(forecast(), NOW).what, "sky");
});

test("hours and days that are over since the reading are left out", () => {
  assert.equal(hoursFrom(forecast(), START + 2.5 * HOUR)[0].at, START + 2 * HOUR);
  assert.equal(daysFrom(forecast(), START + 5 * HOUR).length, 6);
});

test("the hours are the place's own", () => {
  assert.equal(placeTime(START, OFFSET).getHours(), 20);
  assert.equal(placeTime(START, -18_000).getHours(), 12);
});

test("temperatures", () => {
  assert.deepEqual([degrees(9.4, false), degrees(-2.2, false), degrees(-0.4, false), degrees(-2, true)], ["9°", "−2°", "0°", "28°"]);
});

test("icons follow the code and the time of the day", () => {
  assert.deepEqual([iconOf(0, false), iconOf(2, true), iconOf(55, true), iconOf(86, true), iconOf(96, false)], ["clear-night", "partly-day", "rain", "snow", "thunder"]);
});

test("places are named without saying the same thing twice", () => {
  const izmit = { name: "İzmit", region: "Kocaeli", country: "TR" };
  assert.equal(regionOf(izmit), "Kocaeli, Türkiye");
  assert.equal(regionOf({ name: "İzmir", region: "İzmir", country: "TR" }), "Türkiye");
  assert.equal(regionOf({ name: "Nowhere", region: null, country: "?" }), "");
  assert.equal(fullNameOf(izmit), "İzmit, Kocaeli");
  assert.equal(fullNameOf({ name: null, region: "Kocaeli" }), "Konumum");
});

test("the capsules read as in the design", () => {
  const place = "Kadıköy";
  const rain = { kind: "rain", place, offset: OFFSET, snow: false, start: START + 3 * HOUR, end: START + 11 * HOUR } as const;
  const seen = ({ title, detail }: { title: string; detail: string }) => [title, detail];
  assert.deepEqual(seen(describe(rain)), ["Yağmur 23.00'te başlıyor", "Kadıköy, sabaha kadar"]);
  assert.equal(describe({ ...rain, end: START + 6 * HOUR }).detail, "Kadıköy, 02.00'ye kadar");
  assert.equal(describe({ ...rain, end: null }).detail, "Kadıköy");
  const wind = describe({ kind: "strong-wind", place, offset: OFFSET, at: START + 10 * HOUR, speed: 85 });
  assert.deepEqual(seen(wind), ["Kuvvetli rüzgâr", "Kadıköy, 06.00'da 85 km/sa"]);
  const frost = describe({ kind: "frost", place: null, offset: OFFSET, at: START + 8 * HOUR, temperature: -2, fahrenheit: false });
  assert.deepEqual(seen(frost), ["Don bekleniyor", "Konumum, 04.00'te −2°"]);
});
