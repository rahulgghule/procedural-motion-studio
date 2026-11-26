// Generates app icons (PNG for the web app, ICO for the desktop shortcut) from
// the logo SVG, using the installed Edge/Chrome. Run: pnpm icons
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(repo, "packages/rendering/package.json"));
const { chromium } = require("playwright-core");

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="14" fill="#1c1d21"/>
<circle cx="30" cy="34" r="15" fill="#2f6fb8"/>
<ellipse cx="32" cy="32" rx="25" ry="9" fill="none" stroke="#2ec4d6" stroke-width="4" transform="rotate(-24 32 32)"/>
<circle cx="51" cy="21" r="4" fill="#2ec4d6"/></svg>`;

const exe = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"];
const browser = await chromium.launch({ executablePath: exe.find((p) => { try { return require("node:fs").existsSync(p); } catch { return false; } }), headless: true });
const page = await browser.newPage();
const shot = async (size) => {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${SVG.replace("<svg", `<svg width="${size}" height="${size}"`)}</body></html>`);
  return page.screenshot({ omitBackground: true });
};
const out = join(repo, "apps/web/public/icons");
mkdirSync(out, { recursive: true });
const png = {};
for (const s of [16, 32, 48, 192, 256, 512]) png[s] = await shot(s);
writeFileSync(join(out, "icon-192.png"), png[192]);
writeFileSync(join(out, "icon-512.png"), png[512]);
await browser.close();

// ICO container with embedded PNGs (supported since Windows Vista).
const sizes = [16, 32, 48, 256];
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((s, i) => {
  const e = 6 + i * 16;
  header.writeUInt8(s === 256 ? 0 : s, e); header.writeUInt8(s === 256 ? 0 : s, e + 1);
  header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(png[s].length, e + 8); header.writeUInt32LE(offset, e + 12);
  offset += png[s].length;
});
mkdirSync(join(repo, "scripts/assets"), { recursive: true });
writeFileSync(join(repo, "scripts/assets/motion-studio.ico"), Buffer.concat([header, ...sizes.map((s) => png[s])]));
console.log("Icons written: apps/web/public/icons/*.png, scripts/assets/motion-studio.ico");
