import { existsSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright-core";

/** Installed browsers we can drive (no separate Chromium download needed). */
const CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
];

export function findBrowser(): string | undefined {
  const fromEnv = process.env.RENDER_BROWSER_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  return CANDIDATES.find((p) => existsSync(p));
}

/** Headless browser with the GPU enabled (ANGLE/D3D11 on Windows). */
export async function launchRenderBrowser(): Promise<Browser> {
  const executablePath = findBrowser();
  if (!executablePath) throw new Error("No Edge or Chrome found. Set RENDER_BROWSER_PATH in .env.");
  return chromium.launch({
    executablePath,
    headless: true,
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-gpu-sandbox"],
  });
}

export interface RenderPageOptions {
  webUrl: string;
  sceneId: string;
  width: number;
  height: number;
  seed: number;
}

/** Opens the render target page (apps/web/render.html) and waits until the scene is built. */
export async function openRenderPage(browser: Browser, o: RenderPageOptions): Promise<{ page: Page; gpu: string }> {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const url = `${o.webUrl}/render.html?scene=${encodeURIComponent(o.sceneId)}&w=${o.width}&h=${o.height}&seed=${o.seed}`;
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction("window.__studio && (window.__studio.ready || window.__studio.error)", null, {
    timeout: 60_000,
  });
  const err = await page.evaluate("window.__studio.error || null");
  if (err) throw new Error(`Render page failed: ${String(err)}`);
  const gpu = String(await page.evaluate("window.__studio.gpu"));
  return { page, gpu };
}

/** Draws time t and returns the frame as PNG bytes. */
export async function renderFrame(page: Page, t: number): Promise<Buffer> {
  const dataUrl = (await page.evaluate(`window.__studio.renderFrame(${t})`)) as string;
  const comma = dataUrl.indexOf(",");
  return Buffer.from(dataUrl.slice(comma + 1), "base64");
}
