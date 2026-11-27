/**
 * Headless render target. The export pipeline (packages/rendering) opens
 *   /render.html?project=<id>&w=…&h=…            whole project timeline (all scenes)
 *   /render.html?project=<id>&from=2&to=4&…      only scenes 3–5 (0-based indices), in order
 *   /render.html?scene=<builtin>&seed=…&w=…&h=…  built-in code scene (tests)
 * and calls window.__studio.renderFrame(t) for every frame. Same engine as the
 * editor preview. With &view=1 (scene folder index.html) it plays live instead.
 */
import "@fontsource/inter/400.css";
import "@fontsource/inter/700.css";
import { createDocRuntime, createRuntime, getScene } from "@pms/engine";
import { locate, normalizeProject, sceneLayout, totalDuration, type ProjectState } from "@pms/shared";
import { loadCodeAssets } from "../library/codeRegistry";
import { checkScene, runSandbox } from "./sandbox";

interface StudioHandle {
  ready: boolean;
  error?: string;
  gpu?: string;
  duration?: number;
  renderFrame?: (t: number) => string;
  sandbox?: typeof runSandbox;
  checkScene?: typeof checkScene;
}
declare global {
  interface Window {
    __studio: StudioHandle;
  }
}

async function main() {
  const q = new URLSearchParams(location.search);
  if (q.get("sandbox") === "1") {
    // Code-asset sandbox test (v0.5): the server calls window.__studio.sandbox({...}).
    await loadCodeAssets().catch(() => undefined);
    await document.fonts.ready;
    window.__studio = { ready: true, gpu: "sandbox", sandbox: runSandbox, checkScene };
    return;
  }
  const width = Number(q.get("w") ?? 1920);
  const height = Number(q.get("h") ?? 1080);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  document.body.appendChild(canvas);

  const projectId = q.get("project");
  if (projectId) {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`);
    if (!res.ok) throw new Error(`Project ${projectId} not found`);
    const state = normalizeProject((await res.json()) as ProjectState);
    // AI-made code assets (v0.5) must be loaded before the first frame, exactly as in the editor.
    await loadCodeAssets().catch(() => undefined);
    // 2D text must be drawn with the real font before the first frame.
    await Promise.all([document.fonts.load("400 72px Inter"), document.fonts.load("700 72px Inter")]).catch(() => undefined);
    await document.fonts.ready;
    const only = q.get("scene");
    if (only) state.project.scenes = state.project.scenes.filter((s) => s === only);
    if (q.has("from")) {
      const from = Math.max(0, Number(q.get("from")) || 0);
      const to = Math.max(from, Number(q.get("to") ?? from) || from);
      state.project.scenes = state.project.scenes.slice(from, to + 1);
    }
    const layout = sceneLayout(state);
    if (!layout.length) throw new Error("Project has no scenes");
    let current = layout[0]!.id;
    const rt = createDocRuntime({ canvas, width, height, quality: "final", preserveDrawingBuffer: true }, state.scenes[current]!);
    const draw = (t: number) => {
      const loc = locate(layout, t)!;
      if (loc.slot.id !== current) {
        current = loc.slot.id;
        rt.setDoc(state.scenes[current]!);
      }
      rt.renderAt(loc.local);
    };
    for (let i = 0; i < 4; i++) rt.renderAt(i * 0.25); // warm up shaders
    const total = totalDuration(layout);
    if (q.get("view") === "1") {
      canvas.style.width = "100vw";
      canvas.style.height = "auto";
      const t0 = performance.now();
      const loop = () => { draw(((performance.now() - t0) / 1000) % total); requestAnimationFrame(loop); };
      loop();
    }
    window.__studio = {
      ready: true, gpu: rt.gpuInfo(), duration: total,
      renderFrame(t) { draw(t); return canvas.toDataURL("image/png"); },
    };
    return;
  }

  const rt = createRuntime(getScene(q.get("scene") ?? "earth-demo"), {
    canvas, width, height, seed: Number(q.get("seed") ?? 42), quality: "final", preserveDrawingBuffer: true,
  });
  // Warm-up: compile shaders and let the GPU driver swap in its optimized
  // shader versions before the first captured frame.
  for (let i = 0; i < 6; i++) rt.renderAt(i * 0.5);
  canvas.toDataURL("image/png");
  window.__studio = {
    ready: true, gpu: rt.gpuInfo(),
    renderFrame(t) { rt.renderAt(t); return canvas.toDataURL("image/png"); },
  };
}

main().catch((e) => {
  window.__studio = { ready: false, error: String(e) };
});
