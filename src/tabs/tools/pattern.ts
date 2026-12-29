/** Regular expressions: reading what was typed, and why it does not work. */

export interface Pattern {
  source: string;
  flags: string;
}

/** Typed as it is, or as in code: `/…/gi`. All matches are looked for. */
export function readPattern(text: string): Pattern {
  const [, source, flags] = /^\/(.+)\/([a-z]*)$/s.exec(text.trim()) ?? [];
  if (source === undefined) return { source: text, flags: "g" };
  return { source, flags: flags.includes("g") ? flags : `${flags}g` };
}

const REASONS = {
  bracket: /unterminated character class/i,
  group: /unterminated group|missing \)/i,
  close: /unmatched '?\)/i,
  repeat: /nothing to repeat/i,
  escape: /\\ at end of pattern/i,
  range: /range out of order/i,
  numbers: /numbers out of order/i,
  flags: /invalid.*flags/i,
} as const;
export type Trouble = keyof typeof REASONS | "other" | "slow";

/** Why the browser does not take it; `null` when it does. */
export function troubleOf({ source, flags }: Pattern): Trouble | null {
  try {
    new RegExp(source, flags);
    return null;
  } catch (error) {
    const said = String(error);
    // The message also has the pattern in it, so only its end is looked at.
    const end = said.slice(said.lastIndexOf(": ") + 2);
    const known = Object.entries(REASONS).find(([, words]) => words.test(end) || (words === REASONS.flags && words.test(said)));
    return known ? (known[0] as Trouble) : "other";
  }
}

/** From where to where. */
export type Match = [start: number, end: number];
/** More are not marked. */
export const MOST = 5000;

export function matchesIn({ source, flags }: Pattern, sample: string): Match[] {
  const found: Match[] = [];
  for (const match of sample.matchAll(new RegExp(source, flags))) {
    // An empty match, such as those of `a*`, marks nothing.
    if (match[0]) found.push([match.index, match.index + match[0].length]);
    if (found.length === MOST) break;
  }
  return found;
}
