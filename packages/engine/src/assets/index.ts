import { nebula, solid, starfield } from "./backgrounds";
import { box, earth, planet, ring, sphere, torus } from "./objects";
import { dust } from "./particles";
import type { AssetFactory } from "./types";

/** three.js implementations of the built-in assets (metadata: packages/shared/src/scene/assets.ts). */
export const ASSET_IMPL: Record<string, AssetFactory> = { earth, planet, sphere, box, torus, ring, starfield, nebula, solid, dust };

export * from "./types";
