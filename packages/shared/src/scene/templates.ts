import { defaultParams, getAssetDef } from "./assets";
import type { CameraDoc, LightingDoc, ObjectDoc, ProjectDoc, ProjectState, SceneDoc, Transform, Vec3 } from "./types";

let counter = 0;
/** Short unique id, e.g. "obj-lx2k9f-3". */
export const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export const identity = (): Transform => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
const defaultLighting = (): LightingDoc => ({ sunAzimuth: -55, sunElevation: 14, sunIntensity: 1.6, ambient: 0.12, color: "#ffffff" });
const camera = (position: Vec3, patch: Partial<CameraDoc> = {}): CameraDoc =>
  ({ position, target: [0, 0, 0], fov: 35, roll: 0, tracks: {}, motion: null, ...patch });

export function makeObject(asset: string, name: string, patch: Partial<ObjectDoc> = {}): ObjectDoc {
  return {
    id: uid("obj"), name, asset, params: defaultParams(asset), space: getAssetDef(asset)?.space ?? "world",
    transform: identity(), tracks: {}, locked: false, visible: true, ...patch,
  };
}

const at = (position: Vec3, scale = 1): Transform => ({ position, rotation: [0, 0, 0], scale: [scale, scale, scale] });
const bg = (asset: string) => ({ asset, params: defaultParams(asset), locked: true });

export const SCENE_TEMPLATES: Record<string, { label: string; hint: string; build: (name: string) => SceneDoc }> = {
  earth: {
    label: "Earth in space",
    hint: "Spinning Earth, stars, slow camera dolly (code motion)",
    build: (name) => ({
      id: uid("scene"), name, duration: 8, seed: 42,
      background: bg("starfield"),
      camera: camera([-0.15, 0.35, 4.7], { motion: { asset: "dolly", params: { ...defaultParams("dolly"), duration: 8 } } }),
      lighting: defaultLighting(),
      particles: { enabled: false, asset: "dust", params: defaultParams("dust") },
      objects: [makeObject("earth", "Earth")],
    }),
  },
  orbit: {
    label: "Planet and orbit",
    hint: "Nebula, rocky planet, moon on an orbit ring",
    build: (name) => ({
      id: uid("scene"), name, duration: 6, seed: 7,
      background: bg("nebula"),
      camera: camera([0, 1.6, 6.5]),
      lighting: defaultLighting(),
      particles: { enabled: true, asset: "dust", params: defaultParams("dust") },
      objects: [
        makeObject("planet", "Planet", { transform: at([0, 0, 0], 1.2) }),
        makeObject("ring", "Orbit", { transform: { position: [0, 0, 0], rotation: [Math.PI / 2, 0, 0], scale: [1, 1, 1] } }),
        makeObject("planet", "Moon", {
          params: { ...defaultParams("planet"), colorA: "#c9c4bc", colorB: "#7a756e" },
          transform: at([2, 0, 0], 0.25),
          tracks: { position: [
            { t: 0, v: [2, 0, 0], ease: "linear" }, { t: 1.5, v: [0, 0, -2], ease: "linear" },
            { t: 3, v: [-2, 0, 0], ease: "linear" }, { t: 4.5, v: [0, 0, 2], ease: "linear" }, { t: 6, v: [2, 0, 0], ease: "linear" },
          ] },
        }),
      ],
    }),
  },
  title: {
    label: "Title card",
    hint: "2D title, subtitle, panel and arrow over stars",
    build: (name) => ({
      id: uid("scene"), name, duration: 5, seed: 3,
      background: bg("starfield"),
      camera: camera([0, 0, 5]),
      lighting: defaultLighting(),
      particles: { enabled: true, asset: "dust", params: { ...defaultParams("dust"), count: 300 } },
      objects: [
        makeObject("rect", "Panel", { transform: at([0, -10, 0]), params: { ...defaultParams("rect"), width: 900, height: 260, fadeIn: 0.5 } }),
        makeObject("text", "Title", { transform: at([0, 20, 0]), params: { ...defaultParams("text"), text: "The Blue Planet", size: 84, appear: 0.3 } }),
        makeObject("text", "Subtitle", { transform: at([0, -60, 0]),
          params: { ...defaultParams("text"), text: "Episode 1 · How Earth formed", size: 34, bold: false, color: "#9ba0aa", appear: 0.8 } }),
        makeObject("line", "Underline", { transform: at([-180, -20, 0]), params: { ...defaultParams("line"), length: 360, thickness: 3, arrow: false, color: "#2ec4d6", appear: 0.6 } }),
      ],
    }),
  },
  blank: {
    label: "Empty scene",
    hint: "Dark background, camera, lights",
    build: (name) => ({
      id: uid("scene"), name, duration: 5, seed: 1,
      background: bg("solid"),
      camera: camera([0, 0.5, 5]),
      lighting: defaultLighting(),
      particles: { enabled: false, asset: "dust", params: defaultParams("dust") },
      objects: [],
    }),
  },
};

export function slugify(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "project";
}

/** A new project with one Earth scene. */
export function newProjectState(id: string, name: string, now = new Date()): ProjectState {
  const scene = SCENE_TEMPLATES.earth!.build("Scene 1");
  const project: ProjectDoc = {
    version: 1, id, name, createdAt: now.toISOString(), updatedAt: now.toISOString(),
    output: { resolution: "1080p", aspect: "16:9", fps: 30 }, scenes: [scene.id], audio: [],
  };
  return { project, scenes: { [scene.id]: scene } };
}
