/**
 * Headless render target. The export pipeline (packages/rendering) opens
 * /render.html?scene=…&w=…&h=…&seed=… and calls window.__studio.renderFrame(t)
 * for every frame. Uses the exact same engine + scene code as the preview.
 */
import { createRuntime, getScene } from "@pms/engine";

interface StudioHandle {
  ready: boolean;
  error?: string;
  gpu?: string;
  renderFrame?: (t: number) => string;
}
declare global {
  interface Window {
    __studio: StudioHandle;
  }
}

try {
  const q = new URLSearchParams(location.search);
  const width = Number(q.get("w") ?? 1920);
  const height = Number(q.get("h") ?? 1080);
  const seed = Number(q.get("seed") ?? 42);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  document.body.appendChild(canvas);
  const rt = createRuntime(getScene(q.get("scene") ?? "earth-demo"), {
    canvas, width, height, seed, quality: "final", preserveDrawingBuffer: true,
  });
  // Warm-up: compile shaders and let the GPU driver swap in its optimized
  // shader versions before the first captured frame.
  for (let i = 0; i < 6; i++) rt.renderAt(i * 0.5);
  canvas.toDataURL("image/png");
  window.__studio = {
    ready: true,
    gpu: rt.gpuInfo(),
    renderFrame(t: number) {
      rt.renderAt(t);
      return canvas.toDataURL("image/png");
    },
  };
} catch (e) {
  window.__studio = { ready: false, error: String(e) };
}
