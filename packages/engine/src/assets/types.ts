import type * as THREE from "three";
import type { Params } from "@pms/shared";
import type { Rng } from "../rng";
import type { Quality } from "../types";

/** What an asset implementation gets when it is created. */
export interface AssetCtx {
  THREE: typeof THREE;
  /** Seeded generator for this asset instance (stable per object id). */
  rng: Rng;
  quality: Quality;
  setClearColor: (hex: string) => void;
}

/** Per-frame environment (lighting and output scale). */
export interface AssetEnv {
  /** World-space direction towards the sun. */
  sunDir: THREE.Vector3;
  /** Output height / 1080: scales pixel sizes (stars, particles, 2D text) so 4K matches preview. */
  pxScale: number;
  /** Scene length in seconds (for fade-outs at the scene end). */
  duration: number;
}

export interface AssetInstance {
  root: THREE.Object3D;
  /** Set all time-based state from t (seconds, scene-local). Must be deterministic. */
  update(t: number, env: AssetEnv): void;
  /** Apply new params in place. Return false if the asset must be rebuilt instead. */
  setParams?(params: Params): boolean;
  dispose(): void;
}

export type AssetFactory = (ctx: AssetCtx, params: Params) => AssetInstance;

export const num = (p: Params, k: string, d: number) => (typeof p[k] === "number" ? (p[k] as number) : d);
export const str = (p: Params, k: string, d: string) => (typeof p[k] === "string" ? (p[k] as string) : d);
export const flag = (p: Params, k: string, d: boolean) => (typeof p[k] === "boolean" ? (p[k] as boolean) : d);

/** Dispose every geometry/material under an object. */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose();
  });
}
