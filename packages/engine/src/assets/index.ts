import { nebula, solid, starfield } from "./backgrounds";
import { box, earth, planet, ring, sphere, torus } from "./objects";
import { dust } from "./particles";
import { robot } from "./robot";
import { circle, line, rect, text } from "./screen2d";
import type { AssetFactory } from "./types";

/**
 * Code implementations of every asset (metadata: packages/shared/src/scene/assets.ts).
 * Camera movements are code too, in packages/shared/src/scene/cameraMotion.ts.
 */
export const ASSET_IMPL: Record<string, AssetFactory> = {
  earth, planet, sphere, box, torus, ring, robot, // code-3D (world space)
  text, rect, circle, line, // 2D (screen space)
  starfield, nebula, solid, // backgrounds
  dust, // particles
};

export * from "./types";
export { layerAlpha } from "./screen2d";
