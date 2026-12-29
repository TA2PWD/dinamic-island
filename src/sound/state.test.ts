import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { tabOf, type IslandEvent } from "../events/catalogue.ts";
import { describe } from "../events/describe.ts";
import { EMPTY, receive } from "../events/queue.ts";
import { setLanguage } from "../i18n/index.ts";
import { LOUD, NONE, currentOf, heardOf, heightOf, flowed, isListening, newsOf, turnedBy, verdictOf, type App, type Device } from "./state.ts";
import { inputText, linkText, outputText } from "./text.ts";

const device = (id: string, more: Partial<Device> = {}): Device => ({
  id,
  input: false,
  current: false,
  name: id,
  kind: "speaker",
  link: "built-in",
  battery: null,
  volume: 50,
  muted: false,
  ...more,
});

const app = (id: string, more: Partial<App> = {}): App => ({
  id,
  name: id,
  sort: "other",
  volume: 100,
  muted: false,
  playing: true,
  listening: false,
  device: null,
  inMeeting: "lower",
  noMeeting: false,
  ...more,
});

test("the device in use, one for each way", () => {
  const sound = { ...NONE, devices: [device("a"), device("b", { current: true }), device("c", { input: true, current: true })] };
  assert.equal(currentOf(sound, false)?.id, "b");
  assert.equal(currentOf(sound, true)?.id, "c");
  assert.equal(currentOf(NONE, true), undefined);
});

test("an app is heard while it plays and is not muted", () => {
  assert.equal(heardOf({ ...NONE, apps: [app("a"), app("b", { muted: true }), app("c", { playing: false })] }), 1);
});

test("the microphone shows beside the island only while someone hears it", () => {
  assert.equal(isListening(NONE), false);
  assert.equal(isListening({ ...NONE, listeners: ["Discord"] }), true);
  assert.equal(isListening({ ...NONE, listeners: ["Discord"], micOff: true }), false);
});

test("the top row tells of the microphone first, then of what went, then of the meeting", () => {
  const all = { ...NONE, micOff: true, unplugged: true, lowered: true };
  assert.equal(newsOf(all), "mic-off");
  assert.equal(newsOf({ ...all, micOff: false }), "unplugged");
  assert.equal(newsOf({ ...all, micOff: false, unplugged: false }), "lowered");
  assert.equal(newsOf(NONE), null);
});

test("a level is drawn as loud as it is heard", () => {
  assert.equal(heightOf(0), 0);
  assert.equal(heightOf(1), 1);
  assert.equal(heightOf(0.0001), 0);
  assert.ok(Math.abs(heightOf(0.1) - 0.6) < 1e-9);
});

test("the loudest of the last moments says how the voice comes through", () => {
  assert.equal(verdictOf([]), "none");
  assert.equal(verdictOf([0, 0.001]), "none");
  assert.equal(verdictOf([0, 0.02, 0]), "quiet");
  assert.equal(verdictOf([0, 0.1, 0.001]), "good");
});

test("the wheel turns by whole percents and keeps the rest", () => {
  assert.deepEqual(turnedBy(-100, 0), { by: 5, left: 0 });
  assert.deepEqual(turnedBy(100, 0), { by: -5, left: 0 });
  let left = 0;
  let turned = 0;
  for (let piece = 0; piece < 10; piece++) {
    const next = turnedBy(-6, left);
    left = next.left;
    turned += next.by;
  }
  assert.equal(turned, 3);
});

test("the line under a device", () => {
  setLanguage("tr");
  const headphones = device("a", { kind: "headphones", link: "bluetooth", battery: 80 });
  assert.equal(linkText(headphones), "Bluetooth, pil %80");
  assert.equal(linkText(device("b")), "Dahili");
  assert.equal(outputText(headphones), "Çıkış, pil %80");
  assert.equal(outputText(device("b")), "Çıkış, dahili");
});

test("the line under the microphone names who uses it", () => {
  setLanguage("tr");
  assert.equal(inputText(NONE), "Kullanılmıyor");
  assert.equal(inputText({ ...NONE, listeners: ["Discord"] }), "Discord kullanıyor");
  assert.equal(inputText({ ...NONE, listeners: ["Discord", "OBS"] }), "Discord ve 1 uygulama daha kullanıyor");
  assert.equal(inputText({ ...NONE, listeners: ["Discord"], micOff: true }), "Ses gitmiyor");
});

const EVENTS = [
  { kind: "sound-output", name: "Kulaklık", device: "headphones", percent: 64 },
  { kind: "microphone-on", app: "Discord" },
  { kind: "microphone-off" },
  { kind: "headphones-loud", device: "a", percent: 85 },
] as const satisfies IslandEvent[];

test("the capsules say what Figma draws, and open the Sound tab", () => {
  setLanguage("tr");
  assert.deepEqual(
    EVENTS.map((event) => {
      const { title, detail } = describe(event);
      return [title, detail];
    }),
    [
      ["Kulaklık", "Ses çıkışı, %64"],
      ["Mikrofon açık", "Discord"],
      ["Mikrofon kapalı", "Bütün uygulamalarda"],
      ["%85", "Kulaklık sesi yüksek"],
    ],
  );
  assert.equal(describe({ ...EVENTS[0], percent: null }).detail, "Ses çıkışı, kapalı");
  for (const event of EVENTS) assert.equal(tabOf(event), "sound");
});

test("the capsule of loud headphones turns down the ones it is about", () => {
  setLanguage("tr");
  const [button, ...others] = describe(EVENTS[3]).buttons ?? [];
  assert.deepEqual(button, { label: "%80’e kıs", onSound: { do: "turn-device", device: "a", volume: LOUD } });
  assert.deepEqual(others, []);
});

test("turning the microphone off takes away the capsule that says it is on", () => {
  const on = receive(EMPTY, EVENTS[1], 0, []);
  assert.equal(on.current?.event.kind, "microphone-on");
  assert.equal(receive(on, EVENTS[2], 100, []).current?.event.kind, "microphone-off");
});

test("both sides call the same volume loud", () => {
  const rust = readFileSync(new URL("../../src-tauri/src/sound.rs", import.meta.url), "utf8");
  assert.equal(Number(rust.match(/const LOUD: \w+ = (\d+)/)?.[1]), LOUD);
});

test("the wave of the microphone test flows evenly, also when the levels come unevenly", () => {
  let [at, heard, least, most] = [0, 0, Infinity, 0];
  // The levels come in turns after 40 and 62 ms, seen at 60 frames a second.
  let next = 0;
  for (let time = 0; time < 4000; time += 16) {
    while (time >= next) next += ++heard % 2 ? 40 : 62;
    const before = at;
    at = flowed(at, heard, 16);
    assert.ok(at >= before && at <= heard);
    if (time > 1000) [least, most] = [Math.min(least, at - before), Math.max(most, at - before)];
  }
  assert.ok(most / least < 1.5, `${least} to ${most}`);
  assert.ok(heard - at < 3);
});

test("the wave stops at the last level that was heard", () => {
  let at = 5;
  for (let frame = 0; frame < 500; frame++) at = flowed(at, 8, 16);
  assert.ok(at > 7 && at <= 8);
});
