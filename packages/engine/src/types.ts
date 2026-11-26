import type * as THREE from "three";
import type { Rng } from "./rng";

export type Quality = "preview" | "final";

/** Everything a scene gets when it is built. */
export interface SceneContext {
  THREE: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  rng: Rng;
  seed: number;
  /** Drawing-buffer size in real pixels. */
  width: number;
  height: number;
  quality: Quality;
}

/** A built scene. `evaluate(t)` must set the WHOLE state from t alone (no deltas, no clocks). */
export interface SceneInstance {
  evaluate(t: number): void;
  resize?(width: number, height: number): void;
  dispose(): void;
}

/** A scene module. In v0.2 these become scene folders; in v0.1 they are code. */
export interface SceneModule {
  id: string;
  name: string;
  /** Suggested length in seconds (the timeline default). */
  duration: number;
  setup(ctx: SceneContext): SceneInstance;
}
