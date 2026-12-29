/** New ids, passwords and keys, from the random numbers of the system. */

const bytes = (count: number) => crypto.getRandomValues(new Uint8Array(count));
const hex = (from: Uint8Array) => Array.from(from, (byte) => byte.toString(16).padStart(2, "0")).join("");

function uuid(from: Uint8Array, version: number): string {
  from[6] = (from[6] & 0x0f) | (version << 4);
  from[8] = (from[8] & 0x3f) | 0x80;
  return hex(from).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

export const uuid4 = () => uuid(bytes(16), 4);

/** Begins with the time, so that later ones sort after earlier ones. */
export function uuid7(now = Date.now()): string {
  const from = bytes(16);
  for (let i = 5, rest = now; i >= 0; i--, rest = Math.floor(rest / 256)) from[i] = rest % 256;
  return uuid(from, 7);
}

/** Without those that look alike: 0 and O, 1, l and I. */
const KINDS = ["abcdefghijkmnopqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!#%&*+-=?@"];
const SIGNS = KINDS.join("");

export const LENGTHS = [16, 20, 32] as const;

/** Has at least one of each kind. */
export function password(length: number): string {
  // A larger byte is thrown away: the first signs would come more often.
  const fair = 256 - (256 % SIGNS.length);
  for (;;) {
    let made = "";
    while (made.length < length) for (const byte of bytes(length)) if (byte < fair && made.length < length) made += SIGNS[byte % SIGNS.length];
    if (KINDS.every((kind) => [...made].some((sign) => kind.includes(sign)))) return made;
  }
}

/** 256 bits. */
export function secret(asHex: boolean): string {
  const from = bytes(32);
  return asHex ? hex(from) : btoa(String.fromCharCode(...from));
}

/** A value on its way: `part` of it, from the left, is as it will be. Its other signs are mixed, and what divides it stays. */
export function scrambled(text: string, part: number): string {
  const signs = [...text];
  const settled = Math.floor(part * signs.length);
  return signs.map((sign, i) => (i < settled || sign === "-" ? sign : signs[Math.floor(Math.random() * signs.length)].replace("-", "0"))).join("");
}
