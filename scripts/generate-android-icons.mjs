/**
 * Render the operator SVG into every Android launcher/splash density.
 *   node scripts/generate-android-icons.mjs
 * Re-run after changing public/operator-icon.svg or the splash colour.
 */
import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";

const source = fs.readFileSync("public/operator-icon.svg", "utf8");
const resDir = "android/app/src/main/res";
const densities = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
const brand = "#4F46E5";

function render(svg, size) {
  return new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
}

// A circular-clipped variant for the legacy round launcher icon.
const roundSource = source.replace(
  /(<svg[^>]*>)([\s\S]*)(<\/svg>)/,
  (_, open, body, close) =>
    `${open}<defs><clipPath id="round"><circle cx="96" cy="96" r="96"/></clipPath></defs><g clip-path="url(#round)">${body}</g>${close}`,
);

for (const [density, size] of Object.entries(densities)) {
  const dir = path.join(resDir, `mipmap-${density}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "ic_launcher.png"), render(source, size));
  fs.writeFileSync(path.join(dir, "ic_launcher_round.png"), render(roundSource, size));
  fs.writeFileSync(path.join(dir, "ic_launcher_foreground.png"), render(source, size));
  console.log(`${density}: ${size}px launcher icons`);
}

// Solid-brand splash screens (no stale Capacitor logo). Keep the exact
// dimensions Capacitor generated so Android scaling stays correct.
function pngSize(file) {
  const bytes = fs.readFileSync(file);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

const splashFiles = [];
function collect(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(file);
    else if (entry.name === "splash.png") splashFiles.push(file);
  }
}
collect(path.join(resDir, "drawable"));
collect(path.join(resDir, "drawable-port-mdpi"));
collect(path.join(resDir, "drawable-land-mdpi"));
// Include every drawable-* splash variant by walking the whole res dir once.
const seen = new Set(splashFiles);
for (const dir of fs.readdirSync(resDir)) {
  if (!dir.startsWith("drawable")) continue;
  const file = path.join(resDir, dir, "splash.png");
  if (fs.existsSync(file) && !seen.has(file)) splashFiles.push(file);
}

for (const file of splashFiles) {
  const { width, height } = pngSize(file);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${brand}"/></svg>`;
  fs.writeFileSync(file, new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng());
  console.log(`splash: ${file} (${width}x${height})`);
}

console.log("\nAndroid icons regenerated. Run `npx cap sync android` before building the APK.");
