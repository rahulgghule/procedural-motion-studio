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
  /** render.html query, e.g. "project=my-video&w=1920&h=1080" or "scene=earth-demo&seed=42&w=…&h=…". */
  query: string;
}

/** Opens the render target page (apps/web/render.html) and waits until the scene is built. */
export async function openRenderPage(browser: Browser, o: RenderPageOptions): Promise<{ page: Page; gpu: string }> {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.goto(`${o.webUrl}/render.html?${o.query}`, { waitUntil: "load" });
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

/** Input/result of a code-asset sandbox run (v0.5). */
export interface SandboxInput { id: string; version: string; def: unknown; code: string }
export interface SandboxResult { ok: boolean; error?: string; warnings: string[]; thumbnail?: string; phash?: string; msPerFrame?: number }

/**
 * Sandbox test for a new code asset: compiles and renders it in the headless browser (same engine as
 * export) at several times, catches errors, and returns a thumbnail (PNG data URL) and its visual hash.
 */
export async function sandboxTest(webUrl: string, input: SandboxInput): Promise<SandboxResult> {
  const browser = await launchRenderBrowser();
  try {
    const { page } = await openRenderPage(browser, { webUrl, query: "sandbox=1" });
    return (await page.evaluate((i) => (window as unknown as { __studio: { sandbox: (x: unknown) => Promise<unknown> } }).__studio.sandbox(i), input)) as SandboxResult;
  } finally {
    await browser.close();
  }
}

/** A headless sandbox page kept open for several checks (the v0.6 build checks every scene). */
export async function openSandbox(webUrl: string): Promise<{ checkScene: (doc: unknown) => Promise<{ ok: boolean; problems: string[]; thumbnail: string }>; close: () => Promise<void> }> {
  const browser = await launchRenderBrowser();
  try {
    const { page } = await openRenderPage(browser, { webUrl, query: "sandbox=1" });
    return {
      checkScene: async (doc) => (await page.evaluate((d) => (window as unknown as { __studio: { checkScene: (x: unknown) => Promise<unknown> } }).__studio.checkScene(d), doc)) as { ok: boolean; problems: string[]; thumbnail: string },
      close: () => browser.close(),
    };
  } catch (e) {
    await browser.close();
    throw e;
  }
}
