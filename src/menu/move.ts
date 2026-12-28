/** Where a key goes in the menu. Its rows are lines of one; the lengths of muting are a line of three. */
export function move<Item>(lines: Item[][], from: Item | null, key: string): Item | null {
  const filled = lines.filter((line) => line.length > 0);
  if (filled.length === 0) return null;
  const at = from === null ? -1 : filled.findIndex((line) => line.includes(from));
  const line = filled[at];
  switch (key) {
    case "ArrowDown":
      return filled[(at + 1) % filled.length][0];
    case "ArrowUp":
      return filled[(Math.max(at, 0) - 1 + filled.length) % filled.length][0];
    case "ArrowRight":
      return line?.[line.indexOf(from!) + 1] ?? null;
    case "ArrowLeft":
      return line?.[line.indexOf(from!) - 1] ?? null;
    case "Home":
      return filled[0][0];
    case "End":
      return filled.at(-1)![0];
    default:
      return null;
  }
}
