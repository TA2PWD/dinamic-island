/** Comparing texts without capitals and accents, so that "kadikoy" finds "Kadıköy". Pure. */

/** Letters that are not a plain one with a mark. */
const PLAIN: Record<string, string> = { ı: "i", ł: "l" };

/** One letter for one; empty for a mark that is written apart from its letter. The same as in src-tauri/src/index.rs. */
function foldLetter(letter: string): string {
  if (/^[\x20-\x7e]$/.test(letter)) return letter.toLowerCase();
  const small = letter.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return PLAIN[small] ?? small;
}

export const fold = (text: string) => Array.from(text, foldLetter).join("");

/** Folded, with the place in `text` each of its letters comes from, and the end of `text` last. */
function placed(text: string): { folded: string; places: number[] } {
  let folded = "";
  const places: number[] = [];
  let at = 0;
  for (const letter of text) {
    const plain = foldLetter(letter);
    for (let i = 0; i < plain.length; i++) places.push(at);
    folded += plain;
    at += letter.length;
  }
  places.push(text.length);
  return { folded, places };
}

/** The pieces of a text, told apart by whether they were typed: "rap" in "Raporlar". Each word is marked where it stands first, at the beginning of a word if it can. */
export function piecesOf(text: string, typed: string): { text: string; typed: boolean }[] {
  const { folded, places } = placed(text);
  const marked = new Array<boolean>(text.length).fill(false);
  for (const word of fold(typed).split(/\s+/).filter(Boolean)) {
    let at = folded.indexOf(word);
    for (let next = at; next >= 0; next = folded.indexOf(word, next + 1)) {
      if (next > 0 && /[\p{L}\p{N}]/u.test(folded[next - 1])) continue;
      at = next;
      break;
    }
    if (at >= 0) marked.fill(true, places[at], places[at + word.length]);
  }
  const pieces: { text: string; typed: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = pieces.at(-1);
    if (last?.typed === marked[i]) last.text += text[i];
    else pieces.push({ text: text[i], typed: marked[i] });
  }
  return pieces;
}
