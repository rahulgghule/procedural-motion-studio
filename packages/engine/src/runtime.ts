import * as THREE from "three";
import { createRng } from "./rng";
import type { Quality, SceneInstance, SceneModule } from "./types";

export interface RuntimeOptions {
  canvas: HTMLCanvasElement;
  /** Drawing-buffer size in real pixels. */
  width: number;
  height: number;
  seed: number;
  quality: Quality;
  /** Needed when frames are read back (export). */
  preserveDrawingBuffer?: boolean;
}

export interface Runtime {
  module: SceneModule;
  /** Set the scene to time t (seconds) and draw it. Same t + seed = same pixels. */
  renderAt(t: number): void;
  resize(width: number, height: number): void;
  /** WebGL renderer string (which GPU is drawing). */
  gpuInfo(): string;
  dispose(): void;
}

/**
 * Deterministic runtime: the scene is a pure function of (time, seed, size).
 * Preview and export both call renderAt(t); there is no hidden animation clock.
 */
export function createRuntime(module: SceneModule, opts: RuntimeOptions): Runtime {
  const renderer = new THREE.WebGLRenderer({
    canvas: opts.canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(1);
  renderer.setSize(opts.width, opts.height, false);
  renderer.setClearColor(0x000003, 1);
  // GPU dithering adds tiny per-render noise; off = bit-identical frames.
  renderer.getContext().disable(renderer.getContext().DITHER);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, opts.width / opts.height, 0.1, 2000);
  const rng = createRng(opts.seed);

  const instance: SceneInstance = module.setup({
    THREE,
    scene,
    camera,
    renderer,
    rng,
    seed: opts.seed,
    width: opts.width,
    height: opts.height,
    quality: opts.quality,
  });

  return {
    module,
    renderAt(t: number) {
      instance.evaluate(Math.max(0, t));
      renderer.render(scene, camera);
    },
    resize(width: number, height: number) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      instance.resize?.(width, height);
    },
    gpuInfo() {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    },
    dispose() {
      instance.dispose();
      renderer.dispose();
    },
  };
}
