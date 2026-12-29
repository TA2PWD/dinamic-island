/** The squares of a QR code in rings around its middle, each the `d` of a `path`. `path` has runs of squares: "M3 0h2v1h-2z". */
export function ringsOf({ size, path }: { size: number; path: string }, count: number): string[] {
  const rings = Array<string>(count).fill("");
  const middle = (size - 1) / 2;
  const farthest = Math.hypot(middle, middle);
  for (const [, x, y, wide, high] of path.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)/g)) {
    for (let row = Number(y); row < Number(y) + Number(high); row++) {
      for (let column = Number(x); column < Number(x) + Number(wide); column++) {
        const far = farthest ? Math.hypot(column - middle, row - middle) / farthest : 0;
        rings[Math.min(count - 1, Math.floor(far * count))] += `M${column} ${row}h1v1h-1z`;
      }
    }
  }
  return rings;
}
