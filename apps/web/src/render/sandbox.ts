import * as THREE from "three";
import { ASSET_IMPL, codeAssetError, createDocRuntime, createRng, registerCodeAsset, unregisterCodeAsset } from "@pms/engine";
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
  // One element only: build the asset on its own and look at what it contains.
  const scope = checkScope(id, input.def.category, params);
  if (scope) { unregisterCodeAsset(id); unregisterAssetDef(id); return { ok: false, error: scope, warnings }; }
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

/**
 * "One element only" check (an asset is a building block, not a scene). Returns a problem for the
 * model to fix, or null. Objects: small, no background colour. Backgrounds: only far-away sky.
 * Particles: a Points effect, nothing else big.
 */
function checkScope(id: string, category: string, params: Params): string | null {
  const impl = ASSET_IMPL[id];
  if (!impl) return null;
  let clear = false;
  const inst = impl({ THREE, rng: createRng(1), quality: "preview", setClearColor: () => { clear = true; } }, params);
  try {
    inst.update(1, { sunDir: new THREE.Vector3(1, 0.3, 0.5).normalize(), pxScale: 1, duration: 8 });
    inst.root.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [], points: THREE.Points[] = [];
    inst.root.traverse((o) => { if ((o as THREE.Points).isPoints) points.push(o as THREE.Points); else if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const sphereOf = (o: THREE.Mesh | THREE.Points) => {
      o.geometry.computeBoundingSphere();
      const s = o.geometry.boundingSphere!.clone().applyMatrix4(o.matrixWorld);
      return s;
    };
    if (category === "object") {
      if (clear) return "An object asset must not set the background colour (ctx.setClearColor). Make only the object itself.";
      const box = new THREE.Box3().setFromObject(inst.root);
      const size = box.isEmpty() ? 0 : box.getSize(new THREE.Vector3()).length();
      if (size > 14) return `This object is ${size.toFixed(0)} units across: it looks like a whole scene or a background. An object asset is ONE thing about 1-2 units across, without sky or surroundings.`;
    }
    if (category === "background") {
      const near = meshes.filter((m) => { const s = sphereOf(m); return s.center.length() + s.radius < 60; });
      if (near.length) return `The background contains ${near.length} object(s) near the centre. A background is only the far sky (gradient, stars, nebula, clouds); objects like planets must be separate assets.`;
    }
    if (category === "particles") {
      if (!points.length) return "A particles asset must be a THREE.Points effect.";
      if (clear || meshes.some((m) => sphereOf(m).radius > 60)) return "A particles asset must contain only the particle effect, not a background.";
    }
    return null;
  } finally {
    inst.dispose();
  }
}

/**
 * v0.6 technical check of a built scene: render a few frames off-screen and report code errors and
 * black / empty frames (the pipeline shows these after each scene).
 */
export async function checkScene(doc: import("@pms/shared").SceneDoc): Promise<{ ok: boolean; problems: string[]; thumbnail: string }> {
  const problems: string[] = [];
  const canvas = document.createElement("canvas");
  canvas.width = 320; canvas.height = 180;
  const rt = createDocRuntime({ canvas, width: 320, height: 180, quality: "preview", preserveDrawingBuffer: true }, doc);
  const probe = document.createElement("canvas");
  probe.width = 32; probe.height = 18;
  const g = probe.getContext("2d", { willReadFrequently: true })!;
  let thumbnail = "";
  try {
    const times = [0.1, doc.duration / 2, Math.max(0.1, doc.duration - 0.1)];
    let black = 0;
    for (const t of times) {
      rt.renderAt(t);
      g.clearRect(0, 0, 32, 18);
      g.drawImage(canvas, 0, 0, 32, 18);
      const d = g.getImageData(0, 0, 32, 18).data;
      let sum = 0, min = 765, max = 0;
      for (let i = 0; i < d.length; i += 4) { const l = d[i]! + d[i + 1]! + d[i + 2]!; sum += l; min = Math.min(min, l); max = Math.max(max, l); }
      if (sum / (d.length / 4) < 6 && max - min < 15) black++;
      if (t === times[1]) thumbnail = canvas.toDataURL("image/png");
    }
    if (black === times.length) problems.push("All checked frames are black or empty");
    else if (black) problems.push(`${black} of ${times.length} checked frames are black or empty`);
    const used = [doc.background.asset, ...doc.objects.map((o) => o.asset), ...(doc.particles.enabled ? [doc.particles.asset] : [])];
    for (const a of new Set(used)) { const e = codeAssetError(a); if (e) problems.push(`Asset "${a}" failed: ${e}`); }
  } finally {
    rt.dispose();
  }
  return { ok: problems.length === 0, problems, thumbnail };
}
