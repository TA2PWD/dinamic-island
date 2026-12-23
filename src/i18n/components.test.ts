import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { parseSync } from "vite";
import { TEXTS } from "./index.ts";

/** Properties and attributes whose value the user reads or hears. */
const SHOWN = /^(title|detail|action|label|placeholder|alt|aria-(label|description|placeholder|roledescription|valuetext))$/;
const LETTERS = /\p{L}{2}/u;
const PLURAL = /_(zero|one|two|few|many|other)$/;
const KEYS = new Set(Object.keys(TEXTS.tr).map((key) => key.replace(PLURAL, "")));

type Node = { type: string; [name: string]: unknown };
const isNode = (value: unknown): value is Node => typeof (value as Node | null)?.type === "string";
const childrenOf = (node: Node) => Object.values(node).flat().filter(isNode);

/** The texts a value can be: itself, or either side of a condition. A call such as `t(…)` has none. */
function textsOf(value: unknown): string[] {
  if (!isNode(value)) return [];
  switch (value.type) {
    case "Literal":
      return typeof value.value === "string" ? [value.value] : [];
    case "JSXText":
      return [value.value as string];
    case "TemplateLiteral":
      return (value.quasis as { value: { raw: string } }[]).map((part) => part.value.raw);
    case "JSXExpressionContainer":
      return textsOf(value.expression);
    case "ConditionalExpression":
      return [...textsOf(value.consequent), ...textsOf(value.alternate)];
    case "LogicalExpression":
    case "BinaryExpression":
      return [...textsOf(value.left), ...textsOf(value.right)];
    default:
      return [];
  }
}

const nameOf = (node: unknown) => (node as { name?: unknown; value?: unknown }).name ?? (node as { value?: unknown }).value;

/** Every text written in the code where the user would see it. */
function written(node: Node): string[] {
  let own: string[] = [];
  if (node.type === "JSXElement" || node.type === "JSXFragment") own = (node.children as Node[]).flatMap(textsOf);
  if (node.type === "JSXAttribute" && SHOWN.test(String(nameOf(node.name)))) own = textsOf(node.value);
  if (node.type === "Property" && SHOWN.test(String(nameOf(node.key)))) own = textsOf(node.value);
  return [...own.filter((text) => LETTERS.test(text) && !KEYS.has(text)), ...childrenOf(node).flatMap(written)];
}

const parse = (file: string, code: string) => parseSync(file, code).program as unknown as Node;
const files = globSync("src/**/*.{ts,tsx}").filter((file) => !file.endsWith(".test.ts"));

test("the check finds a text written in a component", () => {
  const found = (code: string) => written(parse("a.tsx", code));
  assert.deepEqual(found(`<p title="Merhaba">Bir <b>{on ? "Açık" : t("locks.off")}</b></p>`).sort(), ["Açık", "Bir ", "Merhaba"]);
  assert.deepEqual(found("const a = { detail: `${n} olay` }"), [" olay"]);
  assert.deepEqual(found(`<p className="open" title={t("missed.show")}>{t("missed.heading")} · 5</p>`), []);
  assert.deepEqual(found(`const tab = { id: "today", title: "tabs.today" }`), []);
});

test("no interface text is written in the code", () => {
  assert.ok(files.length > 20);
  for (const file of files) assert.deepEqual(written(parse(file, readFileSync(file, "utf8"))), [], file);
});

test("a component that shows a text is drawn again when the language changes", () => {
  const SHOWS = /\b(t|describe|describeMissed|describeTrace|age)\(/;
  for (const file of files.filter((file) => file.endsWith(".tsx"))) {
    const code = readFileSync(file, "utf8");
    if (SHOWS.test(code)) assert.match(code, /\buseLanguage\(\)/, file);
  }
});
