/**
 * Determinism test: renders the same frames in two separate browser sessions
 * (the second in reverse order) and compares every color value.
 *
 * PASS rule: identical, or at most 1 level (of 255) different on at most 0.01%
 * of values. GPU drivers can swap in optimized shader builds, which causes rare
 * ±1 rounding; this is invisible and far below H.264 compression noise.
 * Needs the web dev server running (pnpm dev).
 */
import { spawnSync } from "node:child_process";
import { launchRenderBrowser, openRenderPage, renderFrame } from "@pms/rendering";
import { config } from "../config";

const opts = { webUrl: config.webUrl, sceneId: "earth-demo", width: 1280, height: 720, seed: 42 };
const times = [0, 1.5, 3.25, 7.9];

function decode(png: Buffer): Buffer {
  const r = spawnSync("ffmpeg", ["-v", "error", "-f", "png_pipe", "-i", "-", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], {
    input: png, maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`decode failed: ${r.stderr}`);
  return r.stdout;
}

async function session(order: number[]): Promise<Map<number, Buffer>> {
  const browser = await launchRenderBrowser();
  try {
    const { page, gpu } = await openRenderPage(browser, opts);
    console.log(`  GPU: ${gpu}`);
    const out = new Map<number, Buffer>();
    for (const t of order) out.set(t, decode(await renderFrame(page, t)));
    return out;
  } finally {
    await browser.close();
  }
}

console.log("Session A (forward)…");
const a = await session(times);
console.log("Session B (reverse order, new browser)…");
const b = await session([...times].reverse());

let ok = true;
for (const t of times) {
  const x = a.get(t)!;
  const y = b.get(t)!;
  let diff = 0;
  let maxDiff = 0;
  for (let i = 0; i < x.length; i++) {
    const d = Math.abs(x[i]! - y[i]!);
    if (d) { diff++; maxDiff = Math.max(maxDiff, d); }
  }
  const share = (diff / x.length) * 100;
  const pass = diff === 0 || (maxDiff <= 1 && share <= 0.01);
  ok &&= pass;
  console.log(`  t=${t}s  ${diff === 0 ? "identical" : `${diff} of ${x.length} values differ (max ${maxDiff} level, ${share.toFixed(5)}%)`}  ${pass ? "ok" : "FAIL"}`);
}
console.log(ok ? "PASS: frames are deterministic" : "FAIL: frames differ beyond tolerance");
process.exit(ok ? 0 : 1);
