import type { Params } from "./types";

/**
 * Built-in asset definitions (metadata only). The three.js implementations
 * live in packages/engine/src/assets. When a scene uses an asset, its
 * manifest is copied into the scene folder's assets/<id>/manifest.json.
 * The full library (v0.3) adds user and AI assets with the same shape.
 */
export type AssetCategory = "object" | "background" | "particles";

export type ParamDef =
  | { key: string; label: string; type: "number"; min: number; max: number; step: number; default: number }
  | { key: string; label: string; type: "color"; default: string }
  | { key: string; label: string; type: "boolean"; default: boolean };

export interface AssetDef {
  id: string;
  name: string;
  version: string;
  category: AssetCategory;
  description: string;
  tags: string[];
  params: ParamDef[];
}

const num = (key: string, label: string, min: number, max: number, step: number, d: number): ParamDef =>
  ({ key, label, type: "number", min, max, step, default: d });
const color = (key: string, label: string, d: string): ParamDef => ({ key, label, type: "color", default: d });
const bool = (key: string, label: string, d: boolean): ParamDef => ({ key, label, type: "boolean", default: d });

export const ASSETS: AssetDef[] = [
  {
    id: "earth", name: "Earth", version: "1.0.0", category: "object",
    description: "Procedural Earth with oceans, continents, ice caps, night lights, clouds and atmosphere.",
    tags: ["planet", "earth", "space"],
    params: [num("spinSpeed", "Spin speed", -2, 2, 0.01, 0.22), num("cloudSpeed", "Cloud speed", -2, 2, 0.01, 0.26),
      num("tilt", "Axial tilt °", -90, 90, 0.5, 23.4), bool("clouds", "Clouds", true), bool("atmosphere", "Atmosphere", true),
      bool("cityLights", "City lights", true)],
  },
  {
    id: "planet", name: "Rocky planet", version: "1.0.0", category: "object",
    description: "Procedural rocky planet with two-tone surface noise.",
    tags: ["planet", "moon", "space"],
    params: [color("colorA", "Base color", "#8a7f74"), color("colorB", "Detail color", "#3e3934"),
      num("roughness", "Detail scale", 0.5, 8, 0.1, 3), num("spinSpeed", "Spin speed", -2, 2, 0.01, 0.15)],
  },
  {
    id: "sphere", name: "Sphere", version: "1.0.0", category: "object", description: "Smooth sphere.", tags: ["shape", "primitive"],
    params: [color("color", "Color", "#2ec4d6"), num("metalness", "Metalness", 0, 1, 0.01, 0.1), num("roughness", "Roughness", 0, 1, 0.01, 0.45),
      bool("wireframe", "Wireframe", false)],
  },
  {
    id: "box", name: "Box", version: "1.0.0", category: "object", description: "Cube with rounded look.", tags: ["shape", "primitive"],
    params: [color("color", "Color", "#5b8def"), num("metalness", "Metalness", 0, 1, 0.01, 0.1), num("roughness", "Roughness", 0, 1, 0.01, 0.5),
      bool("wireframe", "Wireframe", false)],
  },
  {
    id: "torus", name: "Torus", version: "1.0.0", category: "object", description: "Donut shape.", tags: ["shape", "primitive"],
    params: [color("color", "Color", "#e5a93b"), num("tube", "Thickness", 0.05, 0.8, 0.01, 0.3), num("metalness", "Metalness", 0, 1, 0.01, 0.3),
      num("roughness", "Roughness", 0, 1, 0.01, 0.35), bool("wireframe", "Wireframe", false)],
  },
  {
    id: "ring", name: "Orbit ring", version: "1.0.0", category: "object", description: "Thin glowing ring, e.g. an orbit path.", tags: ["orbit", "line", "space"],
    params: [color("color", "Color", "#2ec4d6"), num("radius", "Radius", 0.2, 10, 0.05, 2), num("thickness", "Thickness", 0.002, 0.1, 0.001, 0.01),
      num("opacity", "Opacity", 0, 1, 0.01, 0.8)],
  },
  {
    id: "starfield", name: "Star field", version: "1.0.0", category: "background", description: "Seeded twinkling stars.", tags: ["space", "stars"],
    params: [num("count", "Star count", 500, 10000, 100, 3500), num("brightness", "Brightness", 0.1, 2, 0.05, 1), bool("twinkle", "Twinkle", true)],
  },
  {
    id: "nebula", name: "Nebula", version: "1.0.0", category: "background", description: "Procedural nebula clouds with stars.", tags: ["space", "nebula"],
    params: [color("colorA", "Color A", "#5b2a86"), color("colorB", "Color B", "#1b6f8c"), num("intensity", "Intensity", 0, 2, 0.05, 0.8),
      num("stars", "Star count", 0, 8000, 100, 2500)],
  },
  {
    id: "solid", name: "Solid color", version: "1.0.0", category: "background", description: "Flat background color.", tags: ["plain"],
    params: [color("color", "Color", "#0b0c10")],
  },
  {
    id: "dust", name: "Space dust", version: "1.0.0", category: "particles", description: "Drifting seeded particles.", tags: ["particles", "dust"],
    params: [num("count", "Count", 50, 5000, 50, 800), num("size", "Size", 0.5, 8, 0.1, 2), num("speed", "Speed", 0, 2, 0.01, 0.15),
      num("spread", "Spread", 1, 20, 0.5, 6), color("color", "Color", "#9fd8ff")],
  },
];

export const getAssetDef = (id: string) => ASSETS.find((a) => a.id === id);

export function defaultParams(id: string): Params {
  const def = getAssetDef(id);
  return Object.fromEntries((def?.params ?? []).map((p) => [p.key, p.default]));
}

/** Manifest copied into a scene folder when the asset is used (copy-on-use record). */
export function assetManifest(id: string) {
  const def = getAssetDef(id);
  return def ? { id: def.id, name: def.name, version: def.version, category: def.category, source: "builtin", description: def.description,
    tags: def.tags, params: def.params } : null;
}
