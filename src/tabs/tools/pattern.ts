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

/** The matches of a sample that has just been changed, until they are looked for again: what is before and after the change keeps its marks. */
export function carried(matches: Match[], before: string, now: string): Match[] {
  if (before === now) return matches;
  const most = Math.min(before.length, now.length);
  let start = 0;
  while (start < most && before[start] === now[start]) start++;
  let after = 0;
  while (after < most - start && before[before.length - 1 - after] === now[now.length - 1 - after]) after++;
  const end = before.length - after;
  const by = now.length - before.length;
  const place = (at: number) => (at >= end ? at + by : Math.min(at, start));
  return matches.map(([from, to]): Match => [place(from), to <= start ? to : place(to)]).filter(([from, to]) => from < to);
}

/** A part of the sample that is in a match now, or was a moment ago. */
export interface Part {
  start: number;
  end: number;
  on: boolean;
  was: boolean;
}

/** Cut wherever a match starts or ends, now or before. */
export function partsOf(now: Match[], before: Match[]): Part[] {
  const cuts = [...new Set([...now, ...before].flat())].sort((a, b) => a - b);
  let [n, b] = [0, 0];
  return cuts.slice(0, -1).flatMap((start, i) => {
    while (now[n]?.[1] <= start) n++;
    while (before[b]?.[1] <= start) b++;
    const [on, was] = [now[n]?.[0] <= start, before[b]?.[0] <= start];
    return on || was ? [{ start, end: cuts[i + 1], on, was }] : [];
  });
}
