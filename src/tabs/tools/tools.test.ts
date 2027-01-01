import assert from "node:assert/strict";
import { test } from "node:test";
import { password, scrambled, secret, uuid4, uuid7 } from "./generate.ts";
import { countOf, isJson, mend, mendedLines, readJson, textOf, writeJson } from "./json.ts";
import { ringsOf } from "./rings.ts";
import { carried, matchesIn, partsOf, readPattern, troubleOf } from "./pattern.ts";
import { bytesOf, claimsOf, distance, fromBase64, fromUrl, localIso, reachOf, readJwt, readTime, recognise, toBase64, toUrl, typeOf, utcIso, withAddress } from "./read.ts";

const part = (value: unknown) => toBase64(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const token = (claims: unknown) => `${part({ alg: "HS256", typ: "JWT" })}.${part(claims)}.c2lnbmF0dXJl`;
const pretty = (text: string) => textOf(writeJson(readJson(text)));
const wrong = (text: string) => writeJson(readJson(text)).marks.map(({ reason, line }) => `${reason} ${line}`);

test("the type of a text is recognised", () => {
  const texts = {
    jwt: [token({ sub: "deniz" }), `Bearer ${token({})}`],
    json: ['{"id":42}', "[1, 2]", "{}", "[]", '{"ad": "deniz" "aktif": true}', "{ad: 1}", "[[1, 2], [3]]", ' \n[{"a": 1}]', "['a']"],
    link: ["https://ornek.com/a?b=%20c", " http://localhost:5173 "],
    time: ["1797930000", "1797930000000", "2026-12-22", "2026-12-22T09:00:00Z", "22.12.2026 12:00", "Tue, 22 Dec 2026 09:00:00 GMT"],
    url: ["deniz%40ornek.com", "a%20b"],
    base64: ["ZGVuaXpAb3JuZWsuY29t", "xZ9lcmlmZQ==", "bWVyaGFiYSBkw7xueWE"],
    text: ["merhaba dünya", "password", "[\\w.]+@[\\w.]+", "[a-z]+", "[0-9]+", "{name}", "5321234567", "42", "2026-02-31", "%50 indirim", "", "a.b.c", "http://"],
  };
  for (const [type, all] of Object.entries(texts)) for (const text of all) assert.equal(recognise(text), type, text);
});

test("JSON is written over lines, with short lists on one", () => {
  const text = '{"id":42,"ad":"deniz","aktif":true,"roller":["admin","editor"]}';
  assert.equal(pretty(text), '{\n  "id": 42,\n  "ad": "deniz",\n  "aktif": true,\n  "roller": ["admin", "editor"]\n}');
  assert.deepEqual(countOf(readJson(text)), { fields: true, count: 4 });
  assert.equal(bytesOf(text), 63);
  assert.equal(textOf(writeJson(readJson(pretty(text)), { tight: true })), text);
  assert.equal(pretty('{"a":{},"b":[],"c":[[1],[2]]}'), '{\n  "a": {},\n  "b": [],\n  "c": [\n    [1],\n    [2]\n  ]\n}');
  assert.deepEqual(wrong(text), []);
});

test("JSON keeps its numbers and texts as they were, and can be sorted", () => {
  assert.equal(pretty("12345678901234567890.10"), "12345678901234567890.10");
  assert.equal(textOf(writeJson(readJson('{"b":"\\u00fc","a":1e400}'), { tight: true, sorted: true })), '{"a":1e400,"b":"\\u00fc"}');
});

test("what is wrong with JSON is told with its line", () => {
  assert.deepEqual(wrong('{"id":42,"ad":"deniz" "aktif":true}'), ["commaMissing 3"]);
  assert.deepEqual(wrong('{"id":42,"ad":,"aktif":true}'), ["value 3"]);
  assert.deepEqual(wrong("{'ad': 1, ad: 2,}"), ["quotes 2", "name 3", "commaExtra 3"]);
  assert.deepEqual(wrong('{"a": [1, 2'), ["open 2", "open 2"]);
  assert.deepEqual(wrong('{"a": 1 // yaş\n}'), ["comment 3"]);
  assert.deepEqual(wrong('{"a": True}'), ["unknown 2"]);
  assert.deepEqual(wrong('{"a": "yarım'), ["string 2", "open 2"]);
  assert.deepEqual(wrong('{"a": "C:\\Users"}'), ["escape 2"]);
  assert.deepEqual(wrong('{"a" 1}'), ["colon 2"]);
  assert.deepEqual(wrong("{} {}"), ["after 2"]);
  assert.deepEqual(wrong("[1]]"), ["after 2"]);
  assert.deepEqual(wrong("[1}, 2]"), ["close 1", "commaMissing 1"].toReversed());
});

test("JSON is mended only where nothing is guessed", () => {
  const same = (text: string, value: unknown) => assert.deepEqual(JSON.parse(mend(text) ?? "null"), value, text);
  same('{"id":42,"ad":"deniz" "aktif":true}', { id: 42, ad: "deniz", aktif: true });
  same("{'ad': 'Ada\\'nın \"adı\"', // ad\n b: [1,,2,], /* son */}", { ad: "Ada'nın \"adı\"", b: [1, 2] });
  same('{"a": [1, {"b": 2', { a: [1, { b: 2 }] });
  same("{“ad”: “deniz”}", { ad: "deniz" });
  same('{"a":"x\ty"}', { a: "x\ty" });
  assert.equal(mend('{"a":1,}'), '{"a":1}');
  assert.equal(mend('{\n"a":1,\n}'), '{\n  "a": 1\n}');
  for (const text of ['{"a":,}', '{"a": "he said "hi" there"}', '{"a": True}', '{"a": "yarım}', "[1} 2]", '{"a" "b"}', "{} {}"]) assert.equal(mend(text), null, text);
});

test("very deep or long JSON does not stop the island", () => {
  assert.deepEqual(wrong("[".repeat(100_000)).slice(0, 1), ["deep 401"]);
  const long = JSON.stringify(Array.from({ length: 20_000 }, (_, id) => ({ id, ad: "deniz" })));
  const start = performance.now();
  assert.equal(writeJson(readJson(long)).lines.length, 80_002);
  assert.ok(performance.now() - start < 2000);
  assert.ok(isJson(long));
});

test("the claims of a token come with the known ones first", () => {
  const jwt = readJwt(token({ org_id: "x", exp: 1797930000, scope: ["a", "b"], sub: "deniz@ornek.com", çok: { a: 1 } }));
  assert.ok(jwt);
  assert.equal(jwt.expires, 1797930000_000);
  assert.deepEqual(
    claimsOf(jwt).map(({ name, time, text }) => [name, time ?? text]),
    [["sub", "deniz@ornek.com"], ["exp", 1797930000_000], ["org_id", "x"], ["scope", "a, b"], ["çok", '{"a":1}']],
  );
  assert.equal(readJwt(`${part({})}.${part({})}.x`), null);
  assert.equal(readJwt(`${part({ alg: "none" })}.${part([1])}.`), null);
});

test("a time is read from numbers and dates, and written back", () => {
  const noon = Date.UTC(2026, 11, 22, 9);
  for (const text of ["1797930000", "1797930000000", "2026-12-22T12:00+03:00", "2026-12-22 09:00:00Z", "2026-12-22T04:30:00-0430"]) assert.equal(readTime(text), noon, text);
  assert.equal(readTime("22.12.2026"), new Date(2026, 11, 22).getTime());
  assert.equal(readTime("2026-12-22"), new Date(2026, 11, 22).getTime());
  assert.equal(readTime("0"), null);
  assert.equal(readTime("0", true), 0);
  assert.equal(readTime("1797930000000000", true), noon);
  assert.equal(readTime("1797930000000000000", true), noon);
  for (const text of ["31.02.2026", "2026-12-22T25:00", "yarın"]) assert.equal(readTime(text, true), null, text);
  assert.equal(utcIso(noon), "2026-12-22T09:00:00Z");
  assert.equal(readTime(localIso(noon)), noon);
});

test("texts are encoded and decoded", () => {
  for (const text of ["deniz@ornek.com", "çay 🙂", "a"]) {
    assert.equal(fromBase64(toBase64(text)) ?? text, text);
    assert.equal(decodeURIComponent(toUrl(text)), text);
  }
  assert.equal(fromUrl("%zz"), null);
  assert.equal(fromBase64("AAECAwQF"), null);
  assert.equal(toUrl("\ud800"), "%EF%BF%BD");
});

test("a phone is given the address of the computer instead of localhost", () => {
  assert.equal(reachOf("http://localhost:5173"), "own");
  assert.equal(reachOf("http://192.168.1.20:5173"), "near");
  assert.equal(reachOf("https://ornek.com"), "far");
  assert.equal(reachOf("merhaba"), "far");
  assert.equal(withAddress("http://localhost:5173", "192.168.1.20"), "http://192.168.1.20:5173");
  assert.equal(withAddress("http://a:b@127.0.0.1/x?u=127.0.0.1", "10.0.0.2"), "http://a:b@10.0.0.2/x?u=127.0.0.1");
  assert.equal(withAddress("http://[::1]:80/", "10.0.0.2"), "http://10.0.0.2:80/");
});

test("ids, passwords and keys have the right shape", () => {
  assert.match(uuid4(), /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
  assert.match(uuid7(1797930000_000), /^01a29cfa-9e80-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
  assert.ok(uuid7(1) < uuid7(2));
  for (let i = 0; i < 200; i++) assert.match(password(16), /^(?=.*[a-z])(?=.*[A-Z])(?=.*[2-9])(?=.*[!#%&*+=?@-])[^0O1lI\s]{16}$/);
  assert.match(secret(true), /^[\da-f]{64}$/);
  assert.equal(atob(secret(false)).length, 32);
});

test("a pattern finds its matches, or says why it does not work", () => {
  const sample = "Rapor deniz@ornek.com adresine gitti.";
  assert.deepEqual(matchesIn(readPattern("[\\w.]+@[\\w.]+"), sample), [[6, 21]]);
  assert.deepEqual(matchesIn(readPattern("/RAPOR/i"), sample), [[0, 5]]);
  assert.deepEqual(matchesIn(readPattern("x*"), sample), []);
  const troubles = { "[a": "bracket", "(a": "group", "a)": "close", "*a": "repeat", "a\\": "escape", "[z-a]": "range", "a{2,1}": "numbers", "/a/xyz": "flags", "a+": null };
  for (const [text, trouble] of Object.entries(troubles)) assert.equal(troubleOf(readPattern(text)), trouble, text);
});

test("the marks of a sample follow what is typed in it", () => {
  const sample = "a deniz b deniz";
  const marks = matchesIn(readPattern("deniz"), sample);
  assert.deepEqual(carried(marks, sample, sample), marks);
  assert.deepEqual(carried(marks, sample, "a deniz bb deniz"), [[2, 7], [11, 16]]);
  assert.deepEqual(carried(marks, sample, "a deXniz b deniz"), [[2, 8], [11, 16]]);
  assert.deepEqual(carried(marks, sample, "a  b deniz"), [[5, 10]]);
  assert.deepEqual(carried(marks, sample, ""), []);
});

test("a sample is cut where a match starts or ends, now or before", () => {
  assert.deepEqual(partsOf([[2, 8]], [[2, 5], [10, 12]]), [
    { start: 2, end: 5, on: true, was: true },
    { start: 5, end: 8, on: true, was: false },
    { start: 10, end: 12, on: false, was: true },
  ]);
  assert.deepEqual(partsOf([], []), []);
});

test("a text is what the user says it is, and a card takes both kinds of encoded text", () => {
  assert.equal(typeOf("42", null), "text");
  assert.equal(typeOf("42", "time"), "time");
  assert.equal(typeOf("a%20b", "code"), "url");
  assert.equal(typeOf("merhaba", "code"), "base64");
});

test("a distance is told in whole units", () => {
  const minute = 60_000;
  assert.deepEqual(distance(951 * minute, 0), { future: true, days: 0, hours: 15, minutes: 51 });
  assert.deepEqual(distance(0, 12.9 * minute), { future: false, days: 0, hours: 0, minutes: 12 });
  assert.deepEqual(distance(0, 6 * 1440 * minute), { future: false, days: 6, hours: 0, minutes: 0 });
});

test("the mended lines are found in the new text", () => {
  const text = '{"a":1, // bir\n "b":2 "c":3,}';
  const lines = pretty(mend(text) ?? "").split("\n");
  assert.deepEqual([...mendedLines(writeJson(readJson(text)).marks)].map((line) => lines[line - 1]), ['  "b": 2,', '  "c": 3']);
});

test("a value that settles keeps its length and what divides it", () => {
  const id = uuid4();
  assert.equal(scrambled(id, 1), id);
  const half = scrambled(id, 0.5);
  assert.equal(half.slice(0, 18), id.slice(0, 18));
  assert.deepEqual([...half].map((sign) => sign === "-"), [...id].map((sign) => sign === "-"));
});

test("the rings of a code have every square once, from the middle outwards", () => {
  const rings = ringsOf({ size: 5, path: "M0 0h2v1h-2zM2 2h1v1h-1zM4 4h1v1h-1z" }, 3);
  assert.deepEqual(rings, ["M2 2h1v1h-1z", "", "M0 0h1v1h-1zM1 0h1v1h-1zM4 4h1v1h-1z"]);
});
