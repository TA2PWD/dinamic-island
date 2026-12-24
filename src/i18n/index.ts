import { useSyncExternalStore } from "react";
import en from "./en.json" with { type: "json" };
import tr from "./tr.json" with { type: "json" };

/** Every text as one flat list, e.g. "missed.title_one". */
type Texts = Partial<Record<string, string>>;

function flatten(tree: object, prefix = ""): Record<string, string> {
  return Object.fromEntries(
    Object.entries(tree).flatMap(([name, value]) =>
      typeof value === "string" ? [[prefix + name, value]] : Object.entries(flatten(value, `${prefix}${name}.`)),
    ),
  );
}

/** One file per language. To add one: a file here and a line below. */
export const TEXTS = { tr: flatten(tr), en: flatten(en) };
export type Language = keyof typeof TEXTS;

/** Used for a text the chosen language lacks. */
const FALLBACK: Language = "tr";

/** Shown when Windows is in a language the island does not have. */
const ELSEWHERE: Language = "en";

const known = (name: string): name is Language => Object.hasOwn(TEXTS, name);

/** The language for the `language` setting. One that is not known counts as "system". */
export function chooseLanguage(setting: string, windows: string): Language {
  if (known(setting)) return setting;
  const [code] = windows.toLowerCase().split("-");
  return known(code) ? code : ELSEWHERE;
}

type Join<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Join<T[K], `${Prefix}${K}.`>;
}[keyof T & string];
type WithoutPlural<K extends string> = K extends `${infer Base}_${Intl.LDMLPluralRule}` ? Base : K;
/** The name of a text, area first: "missed.heading". A plural is named without its ending: "missed.title". */
export type TextKey = WithoutPlural<Join<typeof tr>>;

let language: Language = FALLBACK;
const listeners = new Set<() => void>();
const plurals = new Map<Language, Intl.PluralRules>();

function pluralOf(of: Language, count: number): Intl.LDMLPluralRule {
  let rules = plurals.get(of);
  if (!rules) plurals.set(of, (rules = new Intl.PluralRules(of)));
  return rules.select(count);
}

function find(of: Language, key: string, count?: number | string): string | undefined {
  const texts: Texts = TEXTS[of];
  if (count === undefined) return texts[key];
  return texts[`${key}_${pluralOf(of, Number(count))}`] ?? texts[`${key}_other`] ?? texts[key];
}

/** The text in the chosen language, with `{{name}}` replaced by its value. `count` picks the plural form. */
export function t(key: TextKey, values: Record<string, string | number> = {}): string {
  const text = find(language, key, values.count) ?? find(FALLBACK, key, values.count) ?? key;
  return text.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => String(values[name] ?? whole));
}

export function setLanguage(next: Language) {
  if (next === language) return;
  language = next;
  for (const listener of listeners) listener();
}

/** For what is not a component; a component calls `useLanguage`. */
export const currentLanguage = (): Language => language;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Every component that shows a text calls this, so that it is drawn again when the language changes. */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, () => language);
}
