/** Reads a sum such as "240*18", "(3+4)/2", "250 + %20" or "200'ün %15'i" and works it out. Pure. */

import { fold } from "../fold.ts";
import type { Language } from "../i18n/index.ts";
import { NUMBER, numberText, readNumber } from "./numbers.ts";

export interface Sum {
  /** Written neatly: "240 × 18". */
  label: string;
  value: number;
}

const WORDS: Record<string, string> = {
  arti: "+", eksi: "-", carpi: "*", kere: "*", bolu: "/", plus: "+", minus: "-", times: "*", over: "/", x: "*",
};
const SIGNS: Record<string, string> = { "×": "*", "·": "*", "÷": "/", "−": "-", "–": "-" };
const SHOWN: Record<string, string> = { "*": "×", "/": "÷", "-": "−" };
const TOKEN = new RegExp(String.raw`\s*(?:(${NUMBER})|([-+*/^()%×·÷−–])|([a-z]+))`, "y");

/** A day, or two years: signs between numbers, but no sum. */
const NO_SUM = /^\s*(?:\d{1,4}([-/])\d{1,2}\1\d{1,4}|(?:19|20)\d\d\s*[-–]\s*(?:19|20)\d\d)\s*$/;

type Token = number | string;
interface Value {
  value: number;
  /** Written with a percent sign: after a plus or a minus it is a part of what comes before. */
  percent: boolean;
}

function tokensOf(text: string, language: Language): Token[] | null {
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const found = TOKEN.exec(text);
    if (!found) return null;
    const [, number, sign, word] = found;
    const token = number ? readNumber(number, language) : sign ? (SIGNS[sign] ?? sign) : WORDS[word];
    if (token === null || token === undefined) return null;
    tokens.push(token);
  }
  return tokens;
}

/** Throws at anything that is no sum. */
function work(tokens: readonly Token[]): number {
  let at = 0;
  const next = (...signs: string[]) => (signs.includes(tokens[at] as string) ? (tokens[at++] as string) : null);
  const plain = ({ value, percent }: Value) => (percent ? value / 100 : value);
  const number = (): Value => {
    if (next("(")) {
      const value = sum();
      if (!next(")")) throw new Error("not closed");
      return { value, percent: false };
    }
    // "%20" as it is written in Turkish.
    const before = next("%") !== null;
    const value = tokens[at++];
    if (typeof value !== "number") throw new Error("no number");
    return { value, percent: before || next("%") !== null };
  };
  const power = (): Value => {
    const base = number();
    return next("^") ? { value: plain(base) ** plain(signed()), percent: false } : base;
  };
  const signed = (): Value => {
    if (!next("-")) return power();
    const { value, percent } = signed();
    return { value: -value, percent };
  };
  const product = (): Value => {
    let left = signed();
    for (let sign = next("*", "/"); sign; sign = next("*", "/")) {
      const right = plain(signed());
      left = { value: sign === "*" ? plain(left) * right : plain(left) / right, percent: false };
    }
    return left;
  };
  const sum = (): number => {
    let left = plain(product());
    for (let sign = next("+", "-"); sign; sign = next("+", "-")) {
      const { value, percent } = product();
      const by = percent ? (left * value) / 100 : value;
      left += sign === "+" ? by : -by;
    }
    return left;
  };
  const value = sum();
  if (at < tokens.length) throw new Error("something is left");
  return value;
}

function labelOf(tokens: readonly Token[], language: Language): string {
  let label = "";
  tokens.forEach((token, i) => {
    const before = tokens[i - 1];
    if (typeof token === "number") label += numberText(token, language);
    else if (token === "%" || token === "(" || token === ")" || token === "^") label += token;
    // A minus at the beginning belongs to its number.
    else if (token === "-" && (i === 0 || (typeof before === "string" && before !== ")" && before !== "%"))) label += "−";
    else label += ` ${SHOWN[token] ?? token} `;
  });
  return label;
}

/** "200'ün %15'i", "15% of 200" */
const PART = [
  new RegExp(String.raw`^(?<whole>${NUMBER})\s*'?[a-z]*\s+(?:%\s*|yuzde\s+)(?<part>${NUMBER})\s*'?[a-z]*$`),
  new RegExp(String.raw`^(?<part>${NUMBER})\s*(?:%|percent)\s+of\s+(?<whole>${NUMBER})$`),
];

/** `null` when it is no sum, or one without an answer, such as a division by zero. */
export function readSum(typed: string, language: Language): Sum | null {
  const text = fold(typed).replaceAll("’", "'").trim().replace(/\s*=$/, "");
  if (NO_SUM.test(text)) return null;
  for (const pattern of PART) {
    const { whole, part } = pattern.exec(text)?.groups ?? {};
    const [of, percent] = [whole, part].map((number) => (number ? readNumber(number, language) : null));
    if (of !== null && percent !== null) {
      const written = language === "tr" ? `%${numberText(percent, language)}` : `${numberText(percent, language)}%`;
      return { label: `${numberText(of, language)} × ${written}`, value: (of * percent) / 100 };
    }
  }
  const tokens = tokensOf(text, language);
  // A number alone, or only with a sign before it, is no question.
  if (!tokens || tokens.filter((token) => typeof token === "number").length < 2) return null;
  try {
    const value = work(tokens);
    return Number.isFinite(value) ? { label: labelOf(tokens, language), value } : null;
  } catch {
    return null;
  }
}
