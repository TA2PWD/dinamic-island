// Draws every picture of the logo that Windows needs, from the SVG files in the repo:
// - the app's icon, from icon.svg, and from the normal tray icon where it is too small for that one;
// - the icon beside the clock in each state, from src-tauri/icons/tray, in every size Windows shows it in. Windows makes
//   a picture of another size blurred.
// Both are drawn in Figma, on the Logo and System tray pages. Usage: node scripts/draw-icons.mjs. It needs Microsoft Edge.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// 16 px at the scales of Windows: 100, 125, 150, 175, 200 and 300 %. The same as in src-tauri/src/tray.rs.
const TRAY_SIZES = [16, 20, 24, 28, 32, 48];
const APP_FILES = { "32x32.png": 32, "128x128.png": 128, "128x128@2x.png": 256, "icon.png": 512 };
const ICO_SIZES = [16, 24, 32, 48, 64, 256];
/** Up to this size the app's icon is the one drawn for small sizes. */
const SMALL = 24;
const EDGE = join(process.env["ProgramFiles(x86)"] ?? "", "Microsoft/Edge/Application/msedge.exe");
const root = fileURLToPath(new URL("../", import.meta.url));
const icons = join(root, "src-tauri/icons");
const tray = join(icons, "tray");

const states = readdirSync(tray).filter((file) => file.endsWith(".svg"));
const large = readFileSync(join(root, "icon.svg"), "utf8");
const small = readFileSync(join(tray, "normal.svg"), "utf8");
const appSizes = [...new Set([...Object.values(APP_FILES), ...ICO_SIZES])];

const pictures = [
  ...appSizes.map((size) => ({ name: `app-${size}`, size, svg: size <= SMALL ? small : large })),
  ...states.flatMap((file) =>
    TRAY_SIZES.map((size) => ({ name: `${file.slice(0, -4)}-${size}`, size, svg: readFileSync(join(tray, file), "utf8") })),
  ),
];

const draw = `
  const drawn = {};
  for (const { name, size, svg } of ${JSON.stringify(pictures)}) {
    const page = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
    page.setAttribute("width", size);
    page.setAttribute("height", size);
    const picture = new Image(size, size);
    picture.src = "data:image/svg+xml," + encodeURIComponent(page.outerHTML);
    await picture.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    const pen = canvas.getContext("2d");
    pen.drawImage(picture, 0, 0, size, size);
    // The points themselves are only asked for where a part of the .ico needs them.
    const points = name.startsWith("app-") && size < 256 ? btoa(String.fromCharCode(...pen.getImageData(0, 0, size, size).data.slice(0, 65536))) : "";
    drawn[name] = { png: canvas.toDataURL("image/png").split(",")[1], points };
  }
  document.body.textContent = "drawn:" + JSON.stringify(drawn) + ":end";
`;

/** An .ico holds its smaller pictures as bitmaps, bottom row first, in blue, green, red and alpha; only 256 px may be a PNG. */
function bitmap(points, size) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  // The colours and the mask under them count as one picture.
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const colours = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [from, to] = [((size - 1 - y) * size + x) * 4, (y * size + x) * 4];
      colours.set([points[from + 2], points[from + 1], points[from], points[from + 3]], to);
    }
  }
  // The alpha says what is see-through, so the mask stays empty. Its rows end on four bytes.
  return Buffer.concat([header, colours, Buffer.alloc(Math.ceil(size / 32) * 4 * size)]);
}

function ico(parts) {
  const head = Buffer.alloc(6 + parts.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(parts.length, 4);
  let at = head.length;
  parts.forEach(({ size, data }, i) => {
    const entry = 6 + i * 16;
    // 256 is written as 0.
    head.writeUInt8(size % 256, entry);
    head.writeUInt8(size % 256, entry + 1);
    head.writeUInt16LE(1, entry + 4);
    head.writeUInt16LE(32, entry + 6);
    head.writeUInt32LE(data.length, entry + 8);
    head.writeUInt32LE(at, entry + 12);
    at += data.length;
  });
  return Buffer.concat([head, ...parts.map(({ data }) => data)]);
}

const work = mkdtempSync(join(tmpdir(), "icons-"));
try {
  const page = join(work, "draw.html");
  writeFileSync(page, `<!doctype html><body><script type="module">${draw}</script>`);
  // Without the second one Edge starts itself anew, and what it prints is lost.
  const args = ["--headless", "--edge-skip-compat-layer-relaunch", "--disable-gpu", `--user-data-dir=${join(work, "edge")}`];
  const printed = execFileSync(EDGE, [...args, "--virtual-time-budget=5000", "--dump-dom", pathToFileURL(page).href], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const [, json] = printed.match(/drawn:(.*):end/) ?? [];
  if (!json) throw new Error("Edge drew nothing");
  const drawn = JSON.parse(json);
  const png = (name) => Buffer.from(drawn[name].png, "base64");
  for (const file of states) {
    const state = file.slice(0, -4);
    for (const size of TRAY_SIZES) writeFileSync(join(tray, `${state}-${size}.png`), png(`${state}-${size}`));
  }
  for (const [file, size] of Object.entries(APP_FILES)) writeFileSync(join(icons, file), png(`app-${size}`));
  const parts = ICO_SIZES.map((size) => ({
    size,
    data: size === 256 ? png("app-256") : bitmap(Buffer.from(drawn[`app-${size}`].points, "base64"), size),
  }));
  writeFileSync(join(icons, "icon.ico"), ico(parts));
} finally {
  // Edge may hold its folder for a moment longer.
  rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
