import { defaultParams } from "./assets";
import type { LightingDoc, ObjectDoc, ProjectDoc, ProjectState, SceneDoc, Transform, Vec3 } from "./types";

let counter = 0;
/** Short unique id, e.g. "obj-lx2k9f-3". */
export const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export const identity = (): Transform => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
const defaultLighting = (): LightingDoc => ({ sunAzimuth: -55, sunElevation: 14, sunIntensity: 1.6, ambient: 0.12, color: "#ffffff" });

export function makeObject(asset: string, name: string, patch: Partial<ObjectDoc> = {}): ObjectDoc {
  return { id: uid("obj"), name, asset, params: defaultParams(asset), transform: identity(), tracks: {}, locked: false, visible: true, ...patch };
}

const at = (position: Vec3, scale = 1): Transform => ({ position, rotation: [0, 0, 0], scale: [scale, scale, scale] });

export const SCENE_TEMPLATES: Record<string, { label: string; hint: string; build: (name: string) => SceneDoc }> = {
  earth: {
    label: "Earth in space",
    hint: "Spinning Earth, stars, slow camera push",
    build: (name) => ({
      id: uid("scene"), name, duration: 8, seed: 42,
      background: { asset: "starfield", params: defaultParams("starfield") },
      camera: {
        position: [-0.15, 0.35, 4.7], target: [0, 0, 0], fov: 35,
        tracks: { position: [{ t: 0, v: [-0.15, 0.35, 4.7], ease: "easeInOut" }, { t: 8, v: [0.15, 0.1, 3.9], ease: "easeInOut" }] },
      },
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
      background: { asset: "nebula", params: defaultParams("nebula") },
      camera: { position: [0, 1.6, 6.5], target: [0, 0, 0], fov: 35, tracks: {} },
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
  blank: {
    label: "Empty scene",
    hint: "Dark background, camera, lights",
    build: (name) => ({
      id: uid("scene"), name, duration: 5, seed: 1,
      background: { asset: "solid", params: defaultParams("solid") },
      camera: { position: [0, 0.5, 5], target: [0, 0, 0], fov: 35, tracks: {} },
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
