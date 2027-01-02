import assert from "node:assert/strict";
import { test } from "node:test";
import { setLanguage } from "../i18n/index.ts";
import { canSend, DAY_MS, daysUntil, EMPTY, endsSoon, exitNodes, hasSsh, iconOf, lineTo, listed, onMap, portOf, receivers, systemOf, type Device } from "./state.ts";
import { partText, sendText, stateText } from "./text.ts";
import { wantedOf } from "./wanted.ts";

const device = (name: string, rest: Partial<Device> = {}): Device => ({
  id: name,
  name,
  address: `${name}.sirket.ts.net`,
  ip: "100.101.12.4",
  host: name,
  system: "linux",
  owner: "tag:server",
  mine: false,
  tagged: true,
  online: true,
  way: null,
  latency: null,
  pinging: false,
  seen: null,
  expires: null,
  exit: false,
  used: false,
  country: null,
  files: false,
  pinned: false,
  user: null,
  ...rest,
});
const names = (devices: Device[]) => devices.map(({ name }) => name);

test("six come on the map, the nearest first", () => {
  const away = device("away", { online: false });
  const all = [away, device("a"), device("b"), device("c"), device("d"), device("laptop", { mine: true }), device("old", { online: false, pinned: true }), device("exit", { used: true })];
  assert.deepEqual(names(onMap(all)), ["exit", "old", "laptop", "a", "b", "c"]);
  assert.deepEqual(names(onMap([away, device("a")])), ["a", "away"]);
});

test("what a line on the map says", () => {
  assert.equal(lineTo(device("a")), "unknown");
  assert.equal(lineTo(device("a", { way: "relay" })), "relay");
  assert.equal(lineTo(device("a", { way: "direct", online: false })), "offline");
  assert.equal(lineTo(device("a", { used: true, online: false })), "exit");
});

test("the list has the user's own first, and is searched by word", () => {
  const all = [device("db-1", { online: false }), device("prod-web"), device("test", { pinned: true }), device("telefon", { mine: true, system: "iOS", owner: "deniz@sirket.com" })];
  assert.deepEqual(names(listed(all, "")), ["telefon", "test", "prod-web", "db-1"]);
  assert.deepEqual(names(listed(all, "IOS deniz")), ["telefon"]);
  assert.deepEqual(names(listed(all, "tag:server web")), ["prod-web"]);
  assert.deepEqual(names(exitNodes([device("a", { exit: true }), device("b"), device("c", { exit: true, used: true })])), ["c", "a"]);
});

test("files go to what takes them, while connected", () => {
  const phone = device("telefon", { files: true, online: false });
  const laptop = device("laptop", { files: true });
  assert.equal(canSend({ ...EMPTY, phase: "running", devices: [device("a")] }), false);
  assert.equal(canSend({ ...EMPTY, phase: "running", devices: [phone] }), true);
  assert.equal(canSend({ ...EMPTY, phase: "stopped", devices: [phone] }), false);
  assert.deepEqual(names(receivers([phone, device("a"), laptop])), ["laptop", "telefon"]);
});

test("what kind of device it is", () => {
  assert.deepEqual([iconOf(device("a")), iconOf(device("a", { system: "iOS" })), iconOf(device("a", { system: "windows" }))], ["server", "phone", "laptop"]);
  assert.deepEqual([systemOf(device("a")), systemOf(device("a", { system: "macOS" }))], ["Linux", "macOS"]);
  assert.deepEqual([hasSsh(device("a", { system: "macOS" })), hasSsh(device("a", { system: "windows" }))], [true, false]);
});

test("how long the key lasts", () => {
  assert.equal(daysUntil(3 * DAY_MS, 0), 3);
  assert.equal(daysUntil(2.4 * DAY_MS, 0), 3);
  assert.equal(daysUntil(DAY_MS, 0), 1);
  assert.equal(daysUntil(DAY_MS / 2, 0), 0);
  assert.equal(daysUntil(0, DAY_MS), 0);
  assert.equal(endsSoon(device("a", { expires: 6 * DAY_MS }), 0), true);
  assert.equal(endsSoon(device("a", { expires: 8 * DAY_MS }), 0), false);
  assert.equal(endsSoon(device("a"), 0), false);
});

test("a typed port", () => {
  assert.deepEqual(["3000", " 80 ", "0", "65536", "80a", ""].map(portOf), [3000, 80, null, null, null, null]);
});

test("how far a file is", () => {
  setLanguage("en");
  assert.deepEqual(partText(1.3 * 1024 ** 2, 2.4 * 1024 ** 2, "en"), { sent: "1.3", size: "2.4 MB" });
  assert.deepEqual(partText(512_000, 2.4 * 1024 ** 2, "en"), { sent: "500 KB", size: "2.4 MB" });
  assert.deepEqual(partText(0, 2.4 * 1024 ** 2, "en"), { sent: "0", size: "2.4 MB" });
  const outbox = { bytes: 2048 };
  assert.equal(sendText(device("a"), undefined, outbox), "Online");
  assert.equal(sendText(device("a"), { is: "sent" }, outbox), "Sent, 2 KB");
  assert.equal(sendText(device("a", { online: false }), { is: "failed" }, outbox), "Not sent, the connection dropped");
  assert.equal(sendText(device("a", { online: false }), undefined, outbox), "Offline");
  assert.equal(stateText(device("a", { way: "direct", latency: 12 }), false), "online, direct, 12 ms");
  assert.equal(stateText(device("a"), false), "online");
  setLanguage("tr");
});

test("each event opens its own screen", () => {
  assert.deepEqual(wantedOf({ kind: "tailscale-files", arrival: 1, name: "a.pdf", count: 1, bytes: 1 }), { show: "taildrop" });
  assert.deepEqual(wantedOf({ kind: "tailscale-key", device: "deniz-pc", tailnet: "sirket", expires: 0 }), { show: "key" });
  assert.equal(wantedOf({ kind: "offline" }), null);
});
