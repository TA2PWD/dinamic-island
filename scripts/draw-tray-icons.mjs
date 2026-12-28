// Draws the icon beside the clock in every size Windows shows it in, from the SVG files in src-tauri/icons/tray,
// which are the `Tray Icon` states of the System tray page in Figma. Windows makes a picture of another size blurred.
// Usage: node scripts/draw-tray-icons.mjs. It needs Microsoft Edge.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// 16 px at the scales of Windows: 100, 125, 150, 175, 200 and 300 %. The same as in src-tauri/src/tray.rs.
const SIZES = [16, 20, 24, 28, 32, 48];
const EDGE = join(process.env["ProgramFiles(x86)"] ?? "", "Microsoft/Edge/Application/msedge.exe");
const folder = fileURLToPath(new URL("../src-tauri/icons/tray/", import.meta.url));

const pictures = readdirSync(folder)
  .filter((file) => file.endsWith(".svg"))
  .map((file) => ({ name: file.slice(0, -4), svg: readFileSync(join(folder, file), "utf8") }));

const draw = `
  const drawn = {};
  for (const { name, svg } of ${JSON.stringify(pictures)}) for (const size of ${JSON.stringify(SIZES)}) {
    const picture = new Image(size, size);
    picture.src = "data:image/svg+xml," + encodeURIComponent(svg.replace('width="16" height="16"', \`width="\${size}" height="\${size}"\`));
    await picture.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    canvas.getContext("2d").drawImage(picture, 0, 0, size, size);
    drawn[name + "-" + size] = canvas.toDataURL("image/png").split(",")[1];
  }
  document.body.textContent = "drawn:" + JSON.stringify(drawn) + ":end";
`;

const work = mkdtempSync(join(tmpdir(), "tray-icons-"));
try {
  const page = join(work, "draw.html");
  writeFileSync(page, `<!doctype html><body><script type="module">${draw}</script>`);
  // Without the second one Edge starts itself anew, and what it prints is lost.
  const args = ["--headless", "--edge-skip-compat-layer-relaunch", "--disable-gpu", `--user-data-dir=${join(work, "edge")}`];
  const printed = execFileSync(EDGE, [...args, "--virtual-time-budget=5000", "--dump-dom", pathToFileURL(page).href], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const [, json] = printed.match(/drawn:(.*):end/) ?? [];
  if (!json) throw new Error("Edge drew nothing");
  for (const [name, png] of Object.entries(JSON.parse(json))) writeFileSync(join(folder, `${name}.png`), Buffer.from(png, "base64"));
} finally {
  // Edge may hold its folder for a moment longer.
  rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
