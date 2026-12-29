/**
 * Reads JSON that may be broken, says what is wrong with it, and writes it again: over lines, on one line, or mended.
 * Numbers and texts are kept as they were written, so that a long number loses no digits.
 */

export type Paint = "plain" | "name" | "text" | "value";
export interface Piece {
  text: string;
  paint: Paint;
}

/** What is wrong. Those in `MENDED` can be put right without guessing. */
export type Reason =
  | "commaMissing"
  | "commaExtra"
  | "quotes"
  | "name"
  | "open"
  | "comment"
  | "sign"
  | "colon"
  | "value"
  | "unknown"
  | "string"
  | "escape"
  | "close"
  | "after"
  | "deep";
const MENDED: ReadonlySet<Reason> = new Set(["commaMissing", "commaExtra", "quotes", "name", "open", "comment", "sign"]);

export interface Flaw {
  reason: Reason;
  /** The name of the field, or the sign that is meant. */
  about?: string;
}

interface Scalar {
  is: "scalar";
  raw: string;
  /** As JSON wants it; `null` when that is a guess. */
  good: string | null;
  paint: Paint;
  flaw?: Flaw;
}
interface Item {
  comments: string[];
  name?: Scalar;
  colon: boolean;
  value: Node;
  /** How many follow it. */
  commas: number;
}
interface List {
  is: "list";
  curly: boolean;
  /** Commas before the first item. */
  leading: number;
  items: Item[];
  closed: boolean;
  /** Those before its end. */
  comments: string[];
}
type Node = Scalar | List;

export interface Json {
  root: Node;
  before: string[];
  /** What stands behind the end. */
  after: string;
  comments: string[];
}

const DEEPEST = 400;
/** The longest list that is kept on one line. */
const SHORT = 60;
/** As much as is shown of what could not be read. */
const SHOWN = 200;

const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;
const QUOTES: Partial<Record<string, string>> = { '"': '"', "'": "'", "“": "”", "‘": "’" };
const SPACE = /[\s\uFEFF]/;
const NAME = /[\p{L}\p{N}_$-]+(?=\s*:)/uy;
const BARE = /[^\s,:[\]{}"']+/y;

export function readJson(text: string): Json {
  let at = 0;
  let comments: string[] = [];
  const open: string[] = [];

  function skip() {
    for (;;) {
      while (at < text.length && SPACE.test(text[at])) at++;
      if (text[at] !== "/" || (text[at + 1] !== "/" && text[at + 1] !== "*")) return;
      const line = text[at + 1] === "/";
      const found = line ? text.indexOf("\n", at) : text.indexOf("*/", at + 2);
      const end = found < 0 ? text.length : line ? found : found + 2;
      comments.push(text.slice(at, end).replace(/\s+/g, " ").trim());
      at = end;
    }
  }
  const taken = () => comments.splice(0);

  function match(pattern: RegExp): string | null {
    pattern.lastIndex = at;
    const [found] = pattern.exec(text) ?? [];
    if (!found) return null;
    at += found.length;
    return found;
  }

  function string(paint: Paint): Scalar {
    const start = at;
    const quote = text[at++];
    const end = QUOTES[quote]!;
    let inside = "";
    let flaw: Flaw | undefined = quote === '"' ? undefined : { reason: "quotes" };
    let known = true;
    for (;;) {
      const c = text[at];
      if (c === undefined || c === "\n") {
        const raw = text.slice(start, at).trimEnd();
        return { is: "scalar", raw, good: null, paint, flaw: { reason: "string" } };
      }
      at++;
      if (c === end) break;
      if (c === "\\") {
        const escape = /^(?:["\\/bfnrt]|u[\da-fA-F]{4})/.exec(text.slice(at, at + 5))?.[0];
        if (escape) inside += `\\${escape}`;
        else if (text[at] === end) inside += end;
        else known = false;
        at += escape?.length ?? 1;
      } else if (c < " ") {
        inside += JSON.stringify(c).slice(1, -1);
        flaw ??= { reason: "sign" };
      } else inside += c === '"' ? '\\"' : c;
    }
    if (!known) flaw = { reason: "escape" };
    return { is: "scalar", raw: text.slice(start, at), good: known ? `"${inside}"` : null, paint, flaw };
  }

  function value(name?: string): Node {
    const c = text[at];
    if (c === "{" || c === "[") return list();
    if (c in QUOTES) return string("text");
    if (c === undefined || c === "," || c === "}" || c === "]") return { is: "scalar", raw: "", good: null, paint: "plain", flaw: { reason: "value", about: name } };
    const raw = match(BARE) ?? text[at++];
    const good = raw === "true" || raw === "false" || raw === "null" || NUMBER.test(raw);
    return { is: "scalar", raw, good: good ? raw : null, paint: good ? "value" : "plain", flaw: good ? undefined : { reason: "unknown", about: raw.slice(0, 20) } };
  }

  function field(): Pick<Item, "name" | "colon" | "value"> {
    let name: Scalar;
    if (text[at] in QUOTES) name = string("name");
    else {
      const raw = match(NAME);
      // Not a name: it is shown where a name should be, and nothing is guessed.
      if (raw === null) return { colon: true, value: broken(value()) };
      name = { is: "scalar", raw, good: JSON.stringify(raw), paint: "name", flaw: { reason: "name", about: raw } };
    }
    const about = name.good ? (JSON.parse(name.good) as string) : name.raw;
    skip();
    const colon = text[at] === ":";
    if (colon) at++;
    skip();
    return { name, colon, value: value(about) };
  }

  const broken = (node: Node): Node => (node.is === "scalar" ? { ...node, good: null, flaw: { reason: "unknown", about: node.raw.slice(0, 20) } } : node);

  function commas(): number {
    let count = 0;
    for (; ; count++, at++) {
      skip();
      if (text[at] !== ",") return count;
    }
  }

  function list(): Node {
    const curly = text[at] === "{";
    if (open.length >= DEEPEST) {
      const raw = text.slice(at);
      at = text.length;
      return { is: "scalar", raw: raw.slice(0, SHOWN), good: null, paint: "plain", flaw: { reason: "deep" } };
    }
    const end = curly ? "}" : "]";
    at++;
    open.push(end);
    const made: List = { is: "list", curly, leading: commas(), items: [], closed: false, comments: [] };
    for (;;) {
      skip();
      const c = text[at];
      if (c === undefined) break;
      if (c === end) {
        at++;
        made.closed = true;
        break;
      }
      const before = taken();
      if (c === "}" || c === "]") {
        // The end of a list around this one, or of none.
        if (open.includes(c)) {
          comments = before;
          break;
        }
        at++;
        made.items.push({ comments: before, colon: true, value: { is: "scalar", raw: c, good: null, paint: "plain", flaw: { reason: "close", about: c } }, commas: commas() });
        continue;
      }
      const item = curly ? field() : { colon: true, value: value() };
      made.items.push({ comments: before, ...item, commas: commas() });
    }
    made.comments = taken();
    open.pop();
    return made;
  }

  skip();
  const before = taken();
  const root = value();
  skip();
  return { root, before, comments: taken(), after: text.slice(at).trimEnd() };
}

/** Whether a text is meant as JSON, broken or not. `[\w.]+` and `{name}` begin like it, and are not. */
export function isJson(text: string): boolean {
  if (!/^\s*[{[]/.test(text)) return false;
  // What it begins with is enough to know.
  const { root } = readJson(text.length > 2000 ? text.slice(0, 2000) : text);
  if (root.is !== "list") return false;
  const [first] = root.items;
  if (!first) return root.closed || !root.leading;
  if (root.curly) return first.name?.good != null;
  return first.value.is === "list" ? isJson(text.replace(/^\s*\[/, "")) || first.value.closed : first.value.good !== null;
}

export interface Mark extends Flaw {
  line: number;
}
export interface Written {
  lines: Piece[][];
  /** What is wrong, in the order of the lines, which count from 1. */
  marks: Mark[];
}

interface Manner {
  /** On one line. */
  tight?: boolean;
  /** Without what is wrong, as far as it can be put right. */
  mended?: boolean;
  sorted?: boolean;
}

export function writeJson(json: Json, { tight, mended, sorted }: Manner = {}): Written {
  const lines: Piece[][] = [[]];
  const marks: Mark[] = [];
  const put = (text: string, paint: Paint = "plain") => {
    if (!text) return;
    const line = lines[lines.length - 1];
    const last = line.at(-1);
    if (last?.paint === paint) last.text += text;
    else line.push({ text, paint });
  };
  const next = (depth: number) => {
    if (tight) return;
    lines.push([]);
    put("  ".repeat(depth));
  };
  const mark = (flaw?: Flaw) => {
    if (flaw && !mended) marks.push({ ...flaw, line: lines.length });
  };

  function scalar({ raw, good, paint, flaw }: Scalar) {
    mark(flaw);
    put(mended ? (good ?? raw) : raw, paint);
  }
  function say(comments: string[], depth: number, first = false) {
    if (mended) return;
    comments.forEach((comment, i) => {
      if (i || !first) next(depth);
      mark({ reason: "comment" });
      put(comment);
    });
  }

  function node(node: Node, depth: number) {
    if (node.is === "scalar") return scalar(node);
    const [begin, end] = node.curly ? ["{", "}"] : ["[", "]"];
    put(begin);
    if (node.leading && !mended) {
      mark({ reason: "commaExtra" });
      put(",".repeat(node.leading));
    }
    const length = node.items.reduce((sum, { value }) => sum + (value.is === "scalar" ? value.raw.length + 2 : SHORT), 0);
    const quiet = !node.comments.length && node.items.every(({ comments }) => !comments.length);
    const flat = !node.items.length ? quiet : !node.curly && quiet && length <= SHORT && node.items.every(({ value }) => value.is === "scalar");
    const items = sorted && node.curly ? node.items.toSorted((a, b) => nameOf(a).localeCompare(nameOf(b), "en")) : node.items;
    items.forEach((item, i) => {
      const last = i === items.length - 1;
      say(item.comments, depth + 1);
      if (!flat) next(depth + 1);
      if (item.name) {
        scalar(item.name);
        const missing = item.value.is === "scalar" && !item.value.raw;
        if (!item.colon && !missing) mark({ reason: "colon", about: item.name.raw });
        put(item.colon || mended ? (tight ? ":" : ": ") : " ");
      }
      node_(item.value, depth + 1);
      const wanted = last ? 0 : 1;
      if (item.commas !== wanted && !sorted) mark({ reason: item.commas < wanted ? "commaMissing" : "commaExtra" });
      put(",".repeat(mended || sorted ? wanted : item.commas));
      if (flat && !last && !tight) put(" ");
    });
    say(node.comments, depth + 1);
    if (!node.closed) mark({ reason: "open", about: end });
    if (!flat && (node.closed || mended)) next(depth);
    if (node.closed || mended) put(end);
  }
  const node_ = node;

  say(json.before, 0, true);
  if (json.before.length && !mended) next(0);
  node(json.root, 0);
  say(json.comments, 0);
  if (json.after) {
    next(0);
    mark({ reason: "after" });
    put(json.after.slice(0, SHOWN).replace(/\s+/g, " "));
  }
  return { lines, marks };
}

function nameOf({ name }: Item): string {
  return name?.good ?? name?.raw ?? "";
}

export const textOf = ({ lines }: Written) => lines.map((line) => line.map(({ text }) => text).join("")).join("\n");

/** The same text without its flaws; `null` when one of them would need a guess. */
export function mend(text: string): string | null {
  const json = readJson(text);
  if (!writeJson(json).marks.every(({ reason }) => MENDED.has(reason))) return null;
  const written = textOf(writeJson(json, { mended: true, tight: !text.trim().includes("\n") }));
  try {
    JSON.parse(written);
    return written;
  } catch {
    return null;
  }
}

/** On which lines of the mended text the flaws were. A comment had a line of its own, and is gone. */
export function mendedLines(marks: Mark[]): Set<number> {
  const comments = marks.filter(({ reason }) => reason === "comment");
  const rest = marks.filter(({ reason }) => reason !== "comment");
  return new Set(rest.map(({ line }) => line - comments.filter((comment) => comment.line < line).length));
}

/** How many fields or items it has, not counting those inside them; `null` for a single value. */
export function countOf({ root }: Json): { fields: boolean; count: number } | null {
  return root.is === "list" ? { fields: root.curly, count: root.items.length } : null;
}
