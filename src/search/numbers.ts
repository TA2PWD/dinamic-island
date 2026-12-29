/** Reading and writing numbers the way each language does: "1.250,5" in Turkish is "1,250.5" in English. Pure. */

import type { Language } from "../i18n/index.ts";

/** One number, with either kind of separators. */
export const NUMBER = String.raw`\d+(?:[.,]\d+)*`;

export function readNumber(text: string, language: Language): number | null {
  if (!new RegExp(`^${NUMBER}$`).test(text)) return null;
  const [comma, point] = [text.lastIndexOf(","), text.lastIndexOf(".")];
  let decimal = "";
  if (comma >= 0 && point >= 0) decimal = comma > point ? "," : ".";
  else {
    const separator = comma >= 0 ? "," : ".";
    const parts = text.split(separator);
    // "1.250" is a thousand and more in Turkish, and a little more than one in English.
    const thousands = parts.length > 1 && parts.slice(1).every((part) => part.length === 3) && parts[0].length <= 3 && parts[0] !== "0";
    if (parts.length === 2 && !(thousands && separator === (language === "tr" ? "." : ","))) decimal = separator;
    else if (parts.length > 2 && !thousands) return null;
  }
  const [whole, ...rest] = decimal ? text.split(decimal) : [text];
  if (rest.length > 1) return null;
  return Number(`${whole.replace(/[.,]/g, "")}.${rest[0] || "0"}`);
}

/** Without the last digits that only come from how computers count. */
const exact = (value: number) => Number(value.toPrecision(12));

export const numberText = (value: number, language: Language, digits = 8) =>
  new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(exact(value) || 0);

/** For something measured: two digits after the comma, and more only for what would be nothing otherwise. */
export function roughText(value: number, language: Language): string {
  if (value !== 0 && Math.abs(value) < 1) return new Intl.NumberFormat(language, { maximumSignificantDigits: 3 }).format(exact(value));
  return numberText(value, language, 2);
}
