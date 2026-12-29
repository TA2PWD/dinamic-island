/** Reads a question such as "12 inç", "5 km kaç mil" or "30 c in f" and turns the one into the other. Pure. */

import { fold } from "../fold.ts";
import type { Language } from "../i18n/index.ts";
import { NUMBER, readNumber } from "./numbers.ts";

export const KINDS = ["length", "weight", "temperature", "volume", "area", "speed", "data", "energy", "power", "pressure", "time"] as const;
export type Kind = (typeof KINDS)[number];

export interface Unit {
  id: string;
  kind: Kind;
  /** How many of the first unit of its kind it is; a temperature also begins elsewhere. */
  size: number;
  zero?: number;
  /** What it becomes when nothing else is asked for; without one, it waits for the question. */
  into?: string;
  /** On the screen, in both languages or in each. */
  short: string | Record<Language, string>;
  /** What it is called, folded; those of all languages together. */
  names: string;
}

const unit = (kind: Kind, id: string, size: number, into: string | undefined, short: Unit["short"], names: string, zero?: number): Unit => ({ id, kind, size, into, short, names, zero });

export const UNITS: readonly Unit[] = [
  unit("length", "mm", 0.001, "cm", "mm", "mm|milimetre|millimetre|millimetres|millimeter|millimeters"),
  unit("length", "cm", 0.01, "in", "cm", "cm|santim|santimetre|centimetre|centimetres|centimeter|centimeters"),
  unit("length", "m", 1, "ft", "m", "m|metre|metres|meter|meters"),
  unit("length", "km", 1000, "mi", "km", "km|kilometre|kilometres|kilometer|kilometers"),
  unit("length", "in", 0.0254, "cm", { tr: "inç", en: "in" }, "in|inc|inch|inches|\"|parmak"),
  unit("length", "ft", 0.3048, "m", { tr: "fit", en: "ft" }, "ft|fit|foot|feet|ayak"),
  unit("length", "yd", 0.9144, "m", { tr: "yarda", en: "yd" }, "yd|yarda|yard|yards"),
  unit("length", "mi", 1609.344, "km", { tr: "mil", en: "mi" }, "mi|mil|mile|miles"),
  unit("length", "nmi", 1852, "km", { tr: "deniz mili", en: "nmi" }, "nmi|deniz mili|nautical mile|nautical miles"),
  unit("weight", "mg", 0.001, "g", "mg", "mg|miligram|milligram|milligrams"),
  unit("weight", "g", 1, "oz", "g", "g|gr|gram|grams"),
  unit("weight", "kg", 1000, "lb", "kg", "kg|kilo|kilos|kilogram|kilograms"),
  unit("weight", "t", 1e6, "kg", "t", "ton|tons|tonne|tonnes"),
  unit("weight", "oz", 28.349523125, "g", { tr: "ons", en: "oz" }, "oz|ons|ounce|ounces"),
  unit("weight", "lb", 453.59237, "kg", { tr: "libre", en: "lb" }, "lb|lbs|libre|pound|pounds"),
  unit("temperature", "c", 1, "f", "°C", "c|°c|santigrat|santigrat derece|derece|celsius|degree|degrees|°"),
  unit("temperature", "f", 5 / 9, "c", "°F", "f|°f|fahrenhayt|fahrenheit", -32),
  unit("temperature", "k", 1, "c", "K", "k|kelvin", -273.15),
  unit("volume", "ml", 0.001, "floz", "ml", "ml|mililitre|millilitre|millilitres|milliliter|milliliters"),
  unit("volume", "cl", 0.01, "ml", "cl", "cl|santilitre|centilitre|centilitres"),
  unit("volume", "l", 1, "gal", { tr: "L", en: "l" }, "l|lt|litre|litres|liter|liters"),
  unit("volume", "m3", 1000, "l", "m³", "m3|m³|metrekup|cubic metre|cubic metres|cubic meter|cubic meters"),
  unit("volume", "gal", 3.785411784, "l", { tr: "galon", en: "gal" }, "gal|galon|gallon|gallons"),
  unit("volume", "cup", 0.2365882365, "ml", { tr: "kap", en: "cups" }, "cup|cups|kap"),
  unit("volume", "floz", 0.0295735295625, "ml", { tr: "sıvı ons", en: "fl oz" }, "fl oz|floz|sivi ons|fluid ounce|fluid ounces"),
  unit("area", "m2", 1, "ft2", "m²", "m2|m²|metrekare|square metre|square metres|square meter|square meters"),
  unit("area", "km2", 1e6, "ha", "km²", "km2|km²|kilometrekare|square kilometre|square kilometres"),
  unit("area", "donum", 1000, "m2", { tr: "dönüm", en: "dunam" }, "donum|dunam|dekar"),
  unit("area", "ha", 10000, "donum", { tr: "hektar", en: "ha" }, "ha|hektar|hectare|hectares"),
  unit("area", "acre", 4046.8564224, "m2", { tr: "akre", en: "acres" }, "acre|acres|akre"),
  unit("area", "ft2", 0.09290304, "m2", { tr: "fit²", en: "ft²" }, "ft2|ft²|fit kare|square foot|square feet"),
  unit("speed", "kmh", 1, "mph", { tr: "km/sa", en: "km/h" }, "km/h|km/s|km/sa|kmh|kph"),
  unit("speed", "mph", 1.609344, "kmh", { tr: "mil/sa", en: "mph" }, "mph|mil/sa|mi/h"),
  unit("speed", "ms", 3.6, "kmh", { tr: "m/sn", en: "m/s" }, "m/s|m/sn"),
  unit("speed", "knot", 1.852, "kmh", { tr: "knot", en: "kn" }, "knot|knots|kn"),
  unit("data", "kb", 1024, "mb", "KB", "kb|kilobayt|kilobyte|kilobytes"),
  unit("data", "mb", 1024 ** 2, "gb", "MB", "mb|megabayt|megabyte|megabytes"),
  unit("data", "gb", 1024 ** 3, "mb", "GB", "gb|gigabayt|gigabyte|gigabytes"),
  unit("data", "tb", 1024 ** 4, "gb", "TB", "tb|terabayt|terabyte|terabytes"),
  unit("energy", "kj", 1, "kcal", "kJ", "kj|kilojul|kilojoule|kilojoules"),
  unit("energy", "kcal", 4.184, "kj", "kcal", "kcal|kalori|kilokalori|calorie|calories"),
  unit("power", "kw", 1, "hp", "kW", "kw|kilovat|kilowatt|kilowatts"),
  unit("power", "hp", 0.73549875, "kw", { tr: "beygir", en: "PS" }, "hp|bg|ps|beygir|beygir gucu|horsepower"),
  unit("pressure", "bar", 1, "psi", "bar", "bar"),
  unit("pressure", "psi", 0.0689475729, "bar", "psi", "psi"),
  unit("time", "s", 1, undefined, { tr: "sn", en: "s" }, "sn|saniye|s|sec|second|seconds"),
  unit("time", "min", 60, undefined, { tr: "dk", en: "min" }, "dk|dakika|min|minute|minutes"),
  unit("time", "h", 3600, undefined, { tr: "saat", en: "h" }, "sa|saat|h|hour|hours"),
  unit("time", "d", 86400, undefined, { tr: "gün", en: "days" }, "gun|day|days"),
  unit("time", "wk", 604800, undefined, { tr: "hafta", en: "weeks" }, "hafta|week|weeks"),
];

export const shortOf = ({ short }: Unit, language: Language) => (typeof short === "string" ? short : short[language]);

/** What only makes a question of it. */
const FILLERS = new Set(["kac", "ne", "kadar", "eder", "yapar", "olarak", "=", "->", "to", "in", "into", "as", "is", "how", "many", "much", "what", "?"]);
/** The ending of a Turkish word: "inçi cm'ye çevir". Short names need the apostrophe. */
const ENDING = "(?:n?[iu]n?|y?[iu]|[ys]?[ae]|[dt][ae]n?|l[iu]k)";

/** Reads what stands at the front of the words as one of `things`, the longest name first; gives what is left. */
export function namedFirst<T extends { names: string }>(words: string, things: readonly T[]): [thing: T, rest: string][] {
  const found: [T, string, number][] = [];
  for (const thing of things) {
    for (const name of thing.names.split("|")) {
      if (!words.startsWith(name)) continue;
      const after = words.slice(name.length);
      const ending = new RegExp(name.length > 2 ? `^'?${ENDING}?(?=\\s|$)` : `^(?:'${ENDING})?(?=\\s|$)`).exec(after);
      if (ending) found.push([thing, after.slice(ending[0].length).trim(), name.length]);
    }
  }
  return found.sort((a, b) => b[2] - a[2]).map(([thing, rest]) => [thing, rest]);
}

/** The one thing the words ask for, among fillers; `null` when something else is said too. */
export function askedFor<T extends { names: string }>(words: string, things: readonly T[]): T | null {
  for (let rest = words.replace(/\s*(?:cevir|yap|eder|yapar|\?)+$/, ""); rest; ) {
    const whole = namedFirst(rest, things).find(([, after]) => after.split(" ").every((word) => !word || FILLERS.has(word)));
    if (whole) return whole[0];
    const [first] = rest.split(" ", 1);
    if (!FILLERS.has(first)) return null;
    rest = rest.slice(first.length).trim();
  }
  return null;
}

export const onlyFillers = (words: string) => words.split(" ").every((word) => !word || FILLERS.has(word));

export interface Conversion {
  amount: number;
  from: Unit;
  to: Unit;
  value: number;
}

const QUESTION = new RegExp(String.raw`^(-?)(${NUMBER})\s*(\S.*)$`);

export function readConversion(typed: string, language: Language): Conversion | null {
  const found = QUESTION.exec(fold(typed).replaceAll("’", "'").replace(/\s+/g, " ").trim());
  const number = found && readNumber(found[2], language);
  if (!found || number === null) return null;
  const amount = found[1] ? -number : number;
  for (const [from, rest] of namedFirst(found[3], UNITS)) {
    const same = UNITS.filter(({ kind, id }) => kind === from.kind && id !== from.id);
    const to = onlyFillers(rest) ? same.find(({ id }) => id === from.into) : askedFor(rest, same);
    if (!to) continue;
    // Only a temperature can be below nothing.
    if (amount < 0 && from.kind !== "temperature") return null;
    const base = (amount + (from.zero ?? 0)) * from.size;
    return { amount, from, to, value: base / to.size - (to.zero ?? 0) };
  }
  return null;
}
