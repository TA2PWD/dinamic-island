// Cleans Figma SVG exports: keeps only the component's group, drops the page background,
// turns every colour into currentColor (the surface colour into its variable), and
// prefixes ids so masks do not clash between icons.
// Usage: node scripts/clean-figma-icons.mjs <rawDir> src/assets/icons
// <rawDir> holds `tabs/` and `ui/` folders of SVG files as Figma exports them; see docs/systems/theme.md.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const [rawDir, outDir] = process.argv.slice(2);

function componentGroup(svg) {
  const start = svg.search(/<g id="(sekme|sekme-dolu|ikon|ses)\//);
  if (start < 0) throw new Error("no component group");
  let depth = 0;
  const re = /<g\b|<\/g>/g;
  re.lastIndex = start;
  for (let m; (m = re.exec(svg)); ) {
    depth += m[0] === "</g>" ? -1 : 1;
    if (depth === 0) {
      const open = svg.indexOf(">", start) + 1;
      return svg.slice(open, m.index);
    }
  }
  throw new Error("unclosed group");
}

for (const sub of readdirSync(rawDir)) {
  mkdirSync(join(outDir, sub), { recursive: true });
  for (const file of readdirSync(join(rawDir, sub))) {
    const name = file.replace(/\.svg$/, "");
    const svg = readFileSync(join(rawDir, sub, file), "utf8");
    const [, w, h] = svg.match(/<svg width="(\d+)" height="(\d+)"/);
    const masks = [...svg.matchAll(/<mask id="([^"]+)"/g)].map((m) => m[1]);
    let body = componentGroup(svg)
      .replace(/ id="(?!stroke)[^"]*"/g, "")
      .replace(/(fill|stroke)="#131417"/gi, '$1="var(--color-background-surface)"')
      .replace(/(fill|stroke)="#[0-9a-f]{6}"/gi, '$1="currentColor"');
    masks.forEach((id, i) => {
      const unique = `${name}-mask${i || ""}`;
      body = body.replaceAll(`"${id}"`, `"${unique}"`).replaceAll(`#${id})`, `#${unique})`);
    });
    const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);
    const out = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none">\n${lines.map((l) => `  ${l}`).join("\n")}\n</svg>\n`;
    writeFileSync(join(outDir, sub, file), out);
  }
}
