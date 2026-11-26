import type { Params, Space } from "./types";

/**
 * Code asset definitions (metadata only). Every asset is CODE with parameters:
 * the three.js implementations live in packages/engine/src/assets (objects,
 * backgrounds, particles) and src/scene/cameraMotion.ts (camera movements).
 * Library assets (v0.3) are presets of these: base code id + parameter values + metadata.
 */
export type AssetCategory = "object" | "background" | "particles" | "camera";

export type ParamDef =
  | { key: string; label: string; type: "number"; min: number; max: number; step: number; default: number; unit?: string }
  | { key: string; label: string; type: "color"; default: string }
  | { key: string; label: string; type: "boolean"; default: boolean }
  | { key: string; label: string; type: "text"; default: string }
  | { key: string; label: string; type: "select"; options: { value: string; label: string }[]; default: string };

export interface AssetDef {
  id: string;
  name: string;
  version: string;
  category: AssetCategory;
  /** Default space for objects: code-3D in the world, or 2D locked to the camera frame. */
  space?: Space;
  description: string;
  tags: string[];
  params: ParamDef[];
  /** "code" = a library code asset (v0.5, made by AI and reviewed); built-ins leave it unset. */
  source?: "builtin" | "code";
}

const num = (key: string, label: string, min: number, max: number, step: number, d: number, unit?: string): ParamDef =>
  ({ key, label, type: "number", min, max, step, default: d, unit });
const color = (key: string, label: string, d: string): ParamDef => ({ key, label, type: "color", default: d });
const bool = (key: string, label: string, d: boolean): ParamDef => ({ key, label, type: "boolean", default: d });
const text = (key: string, label: string, d: string): ParamDef => ({ key, label, type: "text", default: d });
const select = (key: string, label: string, options: [string, string][], d: string): ParamDef =>
  ({ key, label, type: "select", options: options.map(([value, l]) => ({ value, label: l })), default: d });

/** Timing params shared by 2D layers: when they appear and how they fade (code-driven animation). */
const timing = (): ParamDef[] => [
  num("appear", "Appear at", 0, 600, 0.05, 0, "s"), num("fadeIn", "Fade in", 0, 10, 0.05, 0.4, "s"),
  num("fadeOut", "Fade out", 0, 10, 0.05, 0, "s"), num("opacity", "Opacity", 0, 1, 0.01, 1),
];
const EASE = select("ease", "Easing", [["linear", "Linear"], ["easeIn", "Ease in"], ["easeOut", "Ease out"], ["easeInOut", "Ease in-out"]], "easeInOut");
const motionTiming = (dur: number): ParamDef[] => [num("start", "Start", 0, 600, 0.05, 0, "s"), num("duration", "Duration", 0.1, 600, 0.05, dur, "s"), EASE];

export const ASSETS: AssetDef[] = [
  // ---- code-3D objects (world space) ----
  {
    id: "earth", name: "Earth", version: "1.0.0", category: "object", space: "world",
    description: "Procedural Earth with oceans, continents, ice caps, night lights, clouds and atmosphere.",
    tags: ["planet", "earth", "space", "3d"],
    params: [num("spinSpeed", "Spin speed", -2, 2, 0.01, 0.22), num("cloudSpeed", "Cloud speed", -2, 2, 0.01, 0.26),
      num("tilt", "Axial tilt", -90, 90, 0.5, 23.4, "°"), bool("clouds", "Clouds", true), bool("atmosphere", "Atmosphere", true),
      bool("cityLights", "City lights", true)],
  },
  {
    id: "planet", name: "Rocky planet", version: "1.0.0", category: "object", space: "world",
    description: "Procedural rocky planet or moon with two-tone surface noise.", tags: ["planet", "moon", "space", "3d"],
    params: [color("colorA", "Base color", "#8a7f74"), color("colorB", "Detail color", "#3e3934"),
      num("roughness", "Detail scale", 0.5, 8, 0.1, 3), num("spinSpeed", "Spin speed", -2, 2, 0.01, 0.15)],
  },
  {
    id: "sphere", name: "Sphere", version: "1.0.0", category: "object", space: "world", description: "Smooth lit sphere.", tags: ["shape", "3d"],
    params: [color("color", "Color", "#2ec4d6"), num("metalness", "Metalness", 0, 1, 0.01, 0.1), num("roughness", "Roughness", 0, 1, 0.01, 0.45),
      bool("wireframe", "Wireframe", false)],
  },
  {
    id: "box", name: "Box", version: "1.0.0", category: "object", space: "world", description: "Lit cube.", tags: ["shape", "3d"],
    params: [color("color", "Color", "#5b8def"), num("metalness", "Metalness", 0, 1, 0.01, 0.1), num("roughness", "Roughness", 0, 1, 0.01, 0.5),
      bool("wireframe", "Wireframe", false)],
  },
  {
    id: "torus", name: "Torus", version: "1.0.0", category: "object", space: "world", description: "Lit donut shape.", tags: ["shape", "3d"],
    params: [color("color", "Color", "#e5a93b"), num("tube", "Thickness", 0.05, 0.8, 0.01, 0.3), num("metalness", "Metalness", 0, 1, 0.01, 0.3),
      num("roughness", "Roughness", 0, 1, 0.01, 0.35), bool("wireframe", "Wireframe", false)],
  },
  {
    id: "ring", name: "Orbit ring", version: "1.0.0", category: "object", space: "world", description: "Thin glowing ring, e.g. an orbit path.",
    tags: ["orbit", "line", "space", "3d"],
    params: [color("color", "Color", "#2ec4d6"), num("radius", "Radius", 0.2, 10, 0.05, 2), num("thickness", "Thickness", 0.002, 0.1, 0.001, 0.01),
      num("opacity", "Opacity", 0, 1, 0.01, 0.8)],
  },
  {
    id: "robot", name: "Demo robot", version: "1.0.0", category: "object", space: "world",
    description: "Rigged chibi armour robot made from code primitives. Default subject for camera-move previews.",
    tags: ["character", "robot", "demo", "rigged", "3d"],
    params: [select("action", "Action", [["idle", "Idle"], ["wave", "Wave"], ["hug", "Hug"], ["rocket", "Rocket fist"], ["jump", "Jump"], ["walk", "Walk"], ["sleep", "Sleep"]], "idle"),
      num("speed", "Speed", 0, 4, 0.05, 1), color("bodyColor", "Armour", "#e8452a"), color("accentColor", "Accent", "#6c3bb5"),
      color("faceColor", "Face", "#fff2dc"), bool("outline", "Outline", true), bool("logo", "Chest logo", true),
      num("fill", "Fill light", 0, 2, 0.05, 0.9)],
  },
  // ---- 2D layers (screen space, locked to the camera frame) ----
  {
    id: "text", name: "Text", version: "1.0.0", category: "object", space: "screen", description: "Title or label text with fade in/out.",
    tags: ["text", "title", "label", "2d"],
    params: [text("text", "Text", "Your title"), num("size", "Size", 8, 400, 1, 72, "px"), color("color", "Color", "#ffffff"),
      bool("bold", "Bold", true), select("align", "Align", [["left", "Left"], ["center", "Center"], ["right", "Right"]], "center"),
      num("letterSpacing", "Letter spacing", -10, 40, 0.5, 0, "px"), ...timing()],
  },
  {
    id: "rect", name: "Rectangle", version: "1.0.0", category: "object", space: "screen", description: "Rounded rectangle panel (fill + outline).",
    tags: ["shape", "panel", "box", "2d"],
    params: [num("width", "Width", 2, 4000, 1, 420, "px"), num("height", "Height", 2, 4000, 1, 120, "px"), num("radius", "Corner radius", 0, 500, 1, 16, "px"),
      color("fill", "Fill", "#16171a"), num("fillOpacity", "Fill opacity", 0, 1, 0.01, 0.85), color("stroke", "Outline", "#2ec4d6"),
      num("strokeWidth", "Outline width", 0, 40, 0.5, 2, "px"), ...timing()],
  },
  {
    id: "circle", name: "Circle", version: "1.0.0", category: "object", space: "screen", description: "Circle or dot (fill + outline).",
    tags: ["shape", "dot", "2d"],
    params: [num("radius", "Radius", 1, 2000, 1, 80, "px"), color("fill", "Fill", "#2ec4d6"), num("fillOpacity", "Fill opacity", 0, 1, 0.01, 0.25),
      color("stroke", "Outline", "#2ec4d6"), num("strokeWidth", "Outline width", 0, 40, 0.5, 3, "px"), ...timing()],
  },
  {
    id: "line", name: "Line / arrow", version: "1.0.0", category: "object", space: "screen", description: "Line that draws on over time, optional arrow head.",
    tags: ["line", "arrow", "pointer", "2d"],
    params: [num("length", "Length", 2, 4000, 1, 360, "px"), num("thickness", "Thickness", 0.5, 60, 0.5, 4, "px"), color("color", "Color", "#ffffff"),
      bool("arrow", "Arrow head", true), num("drawOn", "Draw-on time", 0, 20, 0.05, 0.8, "s"), ...timing()],
  },
  // ---- backgrounds ----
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
  // ---- particles ----
  {
    id: "dust", name: "Space dust", version: "1.0.0", category: "particles", description: "Drifting seeded particles.", tags: ["particles", "dust"],
    params: [num("count", "Count", 50, 5000, 50, 800), num("size", "Size", 0.5, 8, 0.1, 2), num("speed", "Speed", 0, 2, 0.01, 0.15),
      num("spread", "Spread", 1, 20, 0.5, 6), color("color", "Color", "#9fd8ff")],
  },
  // ---- camera movements (code, applied on top of the camera pose) ----
  {
    id: "dolly", name: "Dolly in / out", version: "1.0.0", category: "camera", description: "Camera moves toward (or away from) its target.",
    tags: ["camera", "move", "push"], params: [...motionTiming(8), num("distance", "Distance", -20, 20, 0.05, 0.8)],
  },
  {
    id: "orbit", name: "Orbit", version: "1.0.0", category: "camera", description: "Camera circles around its target.",
    tags: ["camera", "orbit", "rotate"], params: [...motionTiming(8), num("angle", "Angle", -720, 720, 1, 40, "°")],
  },
  {
    id: "pan", name: "Pan / truck", version: "1.0.0", category: "camera", description: "Camera and target slide sideways or up/down together.",
    tags: ["camera", "pan", "slide"], params: [...motionTiming(6), num("x", "Sideways", -20, 20, 0.05, 1), num("y", "Up / down", -20, 20, 0.05, 0)],
  },
  {
    id: "crane", name: "Crane", version: "1.0.0", category: "camera", description: "Camera rises or lowers while keeping the target in view.",
    tags: ["camera", "crane", "rise"], params: [...motionTiming(6), num("height", "Height", -20, 20, 0.05, 1.2)],
  },
  {
    id: "zoom", name: "Zoom", version: "1.0.0", category: "camera", description: "Lens zoom (field of view change).",
    tags: ["camera", "zoom", "lens"], params: [...motionTiming(4), num("amount", "Zoom amount", -60, 60, 0.5, -8, "°")],
  },
  {
    id: "shake", name: "Camera shake", version: "1.0.0", category: "camera", description: "Deterministic handheld/impact shake.",
    tags: ["camera", "shake", "impact"],
    params: [num("start", "Start", 0, 600, 0.05, 0, "s"), num("duration", "Duration", 0.1, 600, 0.05, 1.5, "s"),
      num("strength", "Strength", 0, 1, 0.005, 0.05), num("frequency", "Frequency", 0.1, 30, 0.1, 6, "Hz")],
  },
];

/** Code assets loaded from the library at runtime (v0.5). */
const CODE_DEFS = new Map<string, AssetDef>();
export function registerAssetDef(def: AssetDef) { CODE_DEFS.set(def.id, def); }
export function unregisterAssetDef(id: string) { CODE_DEFS.delete(id); }

export const getAssetDef = (id: string): AssetDef | undefined => ASSETS.find((a) => a.id === id) ?? CODE_DEFS.get(id);
export const allAssetDefs = (): AssetDef[] => [...ASSETS, ...CODE_DEFS.values()];

export function defaultParams(id: string): Params {
  const def = getAssetDef(id);
  return Object.fromEntries((def?.params ?? []).map((p) => [p.key, p.default]));
}

/** Manifest copied into a scene folder when the asset is used (copy-on-use record). */
export function assetManifest(id: string) {
  const def = getAssetDef(id);
  return def ? { id: def.id, name: def.name, version: def.version, category: def.category, space: def.space ?? null, source: "builtin",
    description: def.description, tags: def.tags, params: def.params } : null;
}
