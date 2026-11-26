import { codeAssetError, createDocRuntime, registerCodeAsset, unregisterCodeAsset } from "@pms/engine";
import { codeAssetToDef, registerAssetDef, unregisterAssetDef, type CodeAssetDef, type Params } from "@pms/shared";
import { previewDoc } from "../library/previewDoc";
import { dhashFromSource } from "../library/phash";

/**
 * Sandbox test of a new code asset (v0.5), run inside the headless render page by the server:
 * compile, render at several times (catching errors), measure speed, check that something visible
 * is drawn, and return a thumbnail + visual hash. Nothing here is saved; the server decides.
 */
export async function runSandbox(input: { id: string; version: string; def: CodeAssetDef; code: string }) {
  const warnings: string[] = [];
  const id = `sandbox-${input.id}`;
  registerAssetDef(codeAssetToDef(id, input.def, input.version));
  const compileError = registerCodeAsset(id, input.code);
  if (compileError) { unregisterAssetDef(id); return { ok: false, error: `Does not compile: ${compileError}`, warnings }; }
  const params = Object.fromEntries(input.def.params.map((p) => [p.key, p.default])) as Params;
  const canvas = document.createElement("canvas");
  canvas.width = 320; canvas.height = 200;
  const { doc, thumbAt, loop } = previewDoc(id, params, true);
  const rt = createDocRuntime({ canvas, width: 320, height: 200, quality: "final", preserveDrawingBuffer: true }, doc);
  try {
    const times = [0, 0.25, 1, 2, thumbAt, loop * 0.9, loop];
    const t0 = performance.now();
    for (const t of times) {
      rt.renderAt(t);
      const err = codeAssetError(id);
      if (err) return { ok: false, error: `Crashes at t=${t.toFixed(2)} s: ${err}`, warnings };
    }
    const msPerFrame = (performance.now() - t0) / times.length;
    if (msPerFrame > 40) warnings.push(`Slow: about ${Math.round(msPerFrame)} ms per frame at 320×200`);
    // Same params and time twice must give the same picture (deterministic).
    rt.renderAt(thumbAt);
    const a = canvas.toDataURL("image/png");
    rt.renderAt(0); rt.renderAt(thumbAt);
    const b = canvas.toDataURL("image/png");
    if (a !== b) warnings.push("Not deterministic: the same time drew two different pictures");
    // Something visible? Compare against the plain background colour.
    const probe = document.createElement("canvas");
    probe.width = 32; probe.height = 20;
    const g = probe.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(canvas, 0, 0, 32, 20);
    const px = g.getImageData(0, 0, 32, 20).data;
    let min = 255, max = 0;
    for (let i = 0; i < px.length; i += 4) { const l = px[i]! + px[i + 1]! + px[i + 2]!; min = Math.min(min, l); max = Math.max(max, l); }
    if (max - min < 12) warnings.push("Draws nothing visible with the default parameters");
    const phash = dhashFromSource(canvas);
    // Same picture at a bigger size? Pixel sizes (point sprites, lines, canvas text) must scale with env.pxScale,
    // otherwise the thumbnail and the editor/export look different.
    const meanLum = () => {
      g.clearRect(0, 0, 32, 20);
      g.drawImage(canvas, 0, 0, 32, 20);
      const d = g.getImageData(0, 0, 32, 20).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += d[i]! * 0.299 + d[i + 1]! * 0.587 + d[i + 2]! * 0.114;
      return sum / (d.length / 4);
    };
    const small = meanLum();
    canvas.width = 960; canvas.height = 600;
    rt.resize(960, 600);
    rt.renderAt(thumbAt);
    const big = meanLum();
    const hi = Math.max(small, big), lo = Math.min(small, big);
    if (hi > 8 && hi / Math.max(lo, 1) > 1.6) {
      return { ok: false, warnings, error: `Looks very different at 960×600 than at 320×200 (average brightness ${big.toFixed(0)} vs ${small.toFixed(0)}). ` +
        "Every size in pixels (gl_PointSize, line widths, canvas text) must be multiplied by env.pxScale so the picture is the same at every resolution." };
    }
    return { ok: true, warnings, thumbnail: a, phash, msPerFrame: Math.round(msPerFrame * 10) / 10 };
  } finally {
    rt.dispose();
    unregisterCodeAsset(id);
    unregisterAssetDef(id);
  }
}
