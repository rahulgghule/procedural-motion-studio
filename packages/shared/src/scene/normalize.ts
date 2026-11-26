import { getAssetDef } from "./assets";
import type { ProjectState, SceneDoc } from "./types";

/**
 * Fills fields added after v0.2 so older saved projects keep working
 * (object space, camera roll/motion, background lock). Pure; returns new objects.
 */
export function normalizeScene(s: SceneDoc): SceneDoc {
  const cam = s.camera as SceneDoc["camera"] & Partial<SceneDoc["camera"]>;
  return {
    ...s,
    background: { ...s.background, locked: s.background.locked ?? true },
    camera: { ...cam, roll: cam.roll ?? 0, motion: cam.motion ?? null, tracks: cam.tracks ?? {} },
    objects: s.objects.map((o) => ({ ...o, space: o.space ?? getAssetDef(o.asset)?.space ?? "world" })),
  };
}

export function normalizeProject(state: ProjectState): ProjectState {
  const scenes: ProjectState["scenes"] = {};
  for (const [id, sc] of Object.entries(state.scenes)) scenes[id] = normalizeScene(sc);
  return { ...state, scenes };
}
