/** Reads a question such as "50 dolar", "$20", "100 euro kaç dolar", and works it out with the rates of the day. Pure. */

import { fold } from "../fold.ts";
import type { Language } from "../i18n/index.ts";
import { NUMBER, readNumber } from "./numbers.ts";
import type { Rates } from "./state.ts";
import { askedFor, namedFirst, onlyFillers } from "./units.ts";

interface Currency {
  code: string;
  /** What it is called, folded; without a name it is known by its code. */
  names: string;
  short?: Record<Language, string>;
}

const CURRENCIES: readonly Currency[] = [
  { code: "TRY", names: "try|tl|lira|turk lirasi|turkish lira|₺", short: { tr: "lira", en: "lira" } },
  { code: "USD", names: "usd|dolar|dollar|dollars|abd dolari|us dollar|us dollars|$", short: { tr: "dolar", en: "dollar" } },
  { code: "EUR", names: "eur|euro|euros|avro|€", short: { tr: "euro", en: "euro" } },
  { code: "GBP", names: "gbp|sterlin|ingiliz sterlini|sterling|british pound|british pounds|pound|pounds|£", short: { tr: "sterlin", en: "pound" } },
  { code: "CHF", names: "chf|frank|isvicre frangi|swiss franc|swiss francs" },
  { code: "JPY", names: "jpy|yen|japon yeni|¥" },
  { code: "CNY", names: "cny|yuan|cin yuani" },
  { code: "CAD", names: "cad|kanada dolari|canadian dollar|canadian dollars" },
  { code: "AUD", names: "aud|avustralya dolari|australian dollar|australian dollars" },
  { code: "SEK", names: "sek|isvec kronu|swedish krona" },
  { code: "NOK", names: "nok|norvec kronu|norwegian krone" },
  { code: "DKK", names: "dkk|danimarka kronu|danish krone" },
  { code: "PLN", names: "pln|zloti|polonya zlotisi|zloty" },
  { code: "KRW", names: "krw|won|guney kore wonu" },
  { code: "INR", names: "inr|rupi|hint rupisi|rupee|rupees" },
  ...["BRL", "CZK", "HKD", "HUF", "IDR", "ILS", "ISK", "MXN", "MYR", "NZD", "PHP", "RON", "SGD", "THB", "ZAR"].map((code) => ({ code, names: code.toLowerCase() })),
];

export interface Exchange {
  amount: number;
  from: string;
  to: string;
}

const HOME = "TRY";
const ABROAD = "USD";

const FIRST = new RegExp(String.raw`^(${NUMBER})\s*(\S.*)$`);
/** "$50" */
const SIGN = new RegExp(String.raw`^([$€£₺¥])\s*(${NUMBER})\s*(.*)$`);

export function readExchange(typed: string, language: Language): Exchange | null {
  const text = fold(typed).replaceAll("’", "'").replace(/\s+/g, " ").trim();
  const sign = SIGN.exec(text);
  const found = sign ? [text, sign[2], `${sign[1]} ${sign[3]}`] : FIRST.exec(text);
  const amount = found && readNumber(found[1], language);
  if (!found || amount === null) return null;
  for (const [from, rest] of namedFirst(found[2].trim(), CURRENCIES)) {
    const to = onlyFillers(rest) ? (from.code === HOME ? ABROAD : HOME) : askedFor(rest, CURRENCIES)?.code;
    if (to && to !== from.code) return { amount, from: from.code, to };
  }
  return null;
}

/** `null` without a rate for one of the two. */
export function exchanged({ amount, from, to }: Exchange, rates: Rates | null): number | null {
  const [of, into] = [rates?.rates[from], rates?.rates[to]];
  return of && into ? (amount / of) * into : null;
}

/** "2.000,00 TL", "46,80 USD" */
export const moneyText = (amount: number, code: string, language: Language) =>
  `${new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: amount !== 0 && Math.abs(amount) < 0.1 ? 4 : 2 }).format(amount)} ${code === HOME ? "TL" : code}`;

/** "50 ABD doları", "50 US dollars" */
export const amountText = (amount: number, code: string, language: Language) =>
  new Intl.NumberFormat(language, { style: "currency", currency: code, currencyDisplay: "name", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);

/** One of it, short: "1 dolar". */
export const oneText = (code: string, language: Language) => `1 ${CURRENCIES.find((one) => one.code === code)?.short?.[language] ?? code}`;
