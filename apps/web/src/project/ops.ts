/**
 * Every project edit is a pure function ProjectState → ProjectState (immer).
 * The store (ProjectContext) applies them and records undo history.
 */
import { produce } from "immer";
import {
  SCENE_TEMPLATES, applyTheme, defaultParams, getAssetDef, keyIndexAt, makeObject, sampleVec3, uid, upsertKey,
  type AudioClip, type AudioTrack, type CameraProp, type Ease, type Key, type LibraryRef, type ObjectDoc, type OutputSettings,
  type Params, type ProjectState, type SceneDoc, type Space, type TransformProp, type Vec3,
} from "@pms/shared";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function setProjectName(s: ProjectState, name: string): ProjectState {
  return produce(s, (d) => { d.project.name = name.trim().slice(0, 80) || d.project.name; });
}

export function setOutput(s: ProjectState, patch: Partial<OutputSettings>): ProjectState {
  return produce(s, (d) => { Object.assign(d.project.output, patch); });
}

// ---------- scenes ----------

export function addScene(s: ProjectState, template: string, afterId?: string, id = uid("scene")): { state: ProjectState; id: string } {
  const t = SCENE_TEMPLATES[template] ?? SCENE_TEMPLATES.blank!;
  const scene = { ...t.build(`Scene ${s.project.scenes.length + 1}`), id };
  const state = produce(s, (d) => {
    const i = afterId ? d.project.scenes.indexOf(afterId) : -1;
    d.project.scenes.splice(i >= 0 ? i + 1 : d.project.scenes.length, 0, scene.id);
    d.scenes[scene.id] = scene;
  });
  return { state, id: scene.id };
}

export function duplicateScene(s: ProjectState, id: string, newId = uid("scene")): { state: ProjectState; id: string } {
  const src = s.scenes[id];
  if (!src) return { state: s, id };
  const copy: SceneDoc = JSON.parse(JSON.stringify(src));
  copy.id = newId;
  copy.name = `${src.name} copy`.slice(0, 80);
  copy.objects = copy.objects.map((o) => ({ ...o, id: uid("obj") }));
  const state = produce(s, (d) => {
    d.project.scenes.splice(d.project.scenes.indexOf(id) + 1, 0, copy.id);
    d.scenes[copy.id] = copy;
  });
  return { state, id: copy.id };
}

/** The last scene can't be deleted. */
export function deleteScene(s: ProjectState, id: string): ProjectState {
  if (s.project.scenes.length <= 1 || !s.scenes[id]) return s;
  return produce(s, (d) => {
    d.project.scenes = d.project.scenes.filter((x) => x !== id);
    delete d.scenes[id];
  });
}

export function moveScene(s: ProjectState, id: string, toIndex: number): ProjectState {
  const from = s.project.scenes.indexOf(id);
  const to = clamp(toIndex, 0, s.project.scenes.length - 1);
  if (from < 0 || from === to) return s;
  return produce(s, (d) => {
    d.project.scenes.splice(from, 1);
    d.project.scenes.splice(to, 0, id);
  });
}

export function updateScene(s: ProjectState, id: string, recipe: (scene: SceneDoc) => void): ProjectState {
  if (!s.scenes[id]) return s;
  return produce(s, (d) => { recipe(d.scenes[id]!); });
}

export const setSceneDuration = (s: ProjectState, id: string, seconds: number) =>
  updateScene(s, id, (sc) => { sc.duration = r3(clamp(seconds, 0.5, 600)); });

export function replaceScene(s: ProjectState, scene: SceneDoc): ProjectState {
  if (!s.scenes[scene.id]) return s;
  return produce(s, (d) => { d.scenes[scene.id] = scene; });
}

// ---------- objects ----------

export interface AssetPreset { params?: Params; library?: LibraryRef; name?: string }

export function addObject(s: ProjectState, sceneId: string, asset: string, id = uid("obj"), preset: AssetPreset = {}): { state: ProjectState; id: string } {
  const def = getAssetDef(asset);
  if (!def || def.category !== "object" || !s.scenes[sceneId]) return { state: s, id: "" };
  const base = preset.name ?? def.name;
  const count = s.scenes[sceneId]!.objects.filter((o) => o.name === base || o.name.startsWith(`${base} `)).length;
  const obj = makeObject(asset, count ? `${base} ${count + 1}` : base, {
    id, ...(preset.params ? { params: { ...defaultParams(asset), ...preset.params } } : {}), ...(preset.library ? { library: preset.library } : {}),
  });
  return { state: produce(s, (d) => { d.scenes[sceneId]!.objects.push(obj); }), id: obj.id };
}

export function updateObject(s: ProjectState, sceneId: string, objId: string, recipe: (o: ObjectDoc) => void): ProjectState {
  const sc = s.scenes[sceneId];
  if (!sc?.objects.some((o) => o.id === objId)) return s;
  return produce(s, (d) => { recipe(d.scenes[sceneId]!.objects.find((o) => o.id === objId)!); });
}

export const deleteObject = (s: ProjectState, sceneId: string, objId: string) =>
  s.scenes[sceneId] ? produce(s, (d) => { d.scenes[sceneId]!.objects = d.scenes[sceneId]!.objects.filter((o) => o.id !== objId); }) : s;

export function duplicateObject(s: ProjectState, sceneId: string, objId: string, newId = uid("obj")): { state: ProjectState; id: string } {
  const src = s.scenes[sceneId]?.objects.find((o) => o.id === objId);
  if (!src) return { state: s, id: "" };
  const copy: ObjectDoc = JSON.parse(JSON.stringify(src));
  copy.id = newId;
  copy.name = `${src.name} copy`.slice(0, 80);
  copy.transform.position[0] += 0.5;
  copy.tracks = {};
  return {
    state: produce(s, (d) => {
      const list = d.scenes[sceneId]!.objects;
      list.splice(list.findIndex((o) => o.id === objId) + 1, 0, copy);
    }),
    id: copy.id,
  };
}

/**
 * Set a transform value. Auto-key: if the property is animated, the value is
 * written as a keyframe at the current scene time; otherwise it changes the base value.
 */
export function setTransform(s: ProjectState, sceneId: string, objId: string, prop: TransformProp, v: Vec3, t: number): ProjectState {
  const value = v.map(r3) as Vec3;
  return updateObject(s, sceneId, objId, (o) => {
    const keys = o.tracks[prop];
    if (keys && keys.length) o.tracks[prop] = upsertKey(keys, r3(t), value);
    else o.transform[prop] = value;
  });
}

/** Add a key at t (current value) or remove the key that is at t. */
export function toggleKey(s: ProjectState, sceneId: string, objId: string, prop: TransformProp, t: number): ProjectState {
  return updateObject(s, sceneId, objId, (o) => {
    const keys = o.tracks[prop];
    const i = keyIndexAt(keys, t);
    const current = sampleVec3(keys, t, o.transform[prop]);
    if (i >= 0) {
      const next = keys!.filter((_, j) => j !== i);
      if (next.length) o.tracks[prop] = next;
      else { delete o.tracks[prop]; o.transform[prop] = current; }
    } else {
      o.tracks[prop] = upsertKey(keys, r3(t), current);
    }
  });
}

/** Key position, rotation and scale at time t (current values), skipping props that already have a key there. */
export function insertAllKeys(s: ProjectState, sceneId: string, objId: string, t: number): ProjectState {
  return updateObject(s, sceneId, objId, (o) => {
    for (const prop of ["position", "rotation", "scale"] as const) {
      if (keyIndexAt(o.tracks[prop], t) >= 0) continue;
      o.tracks[prop] = upsertKey(o.tracks[prop], r3(t), sampleVec3(o.tracks[prop], t, o.transform[prop]));
    }
  });
}

export function setParticlesPreset(s: ProjectState, sceneId: string, asset: string, preset: AssetPreset): ProjectState {
  return updateScene(s, sceneId, (sc) => { sc.particles = { enabled: true, asset, params: { ...defaultParams(asset), ...(preset.params ?? {}) } }; });
}

// ---------- camera ----------

export function setCamera(s: ProjectState, sceneId: string, prop: CameraProp, v: Vec3, t: number): ProjectState {
  const value = v.map(r3) as Vec3;
  return updateScene(s, sceneId, (sc) => {
    const keys = sc.camera.tracks[prop];
    if (keys && keys.length) sc.camera.tracks[prop] = upsertKey(keys, r3(t), value);
    else sc.camera[prop] = value;
  });
}

export function toggleCameraKey(s: ProjectState, sceneId: string, prop: CameraProp, t: number): ProjectState {
  return updateScene(s, sceneId, (sc) => {
    const keys = sc.camera.tracks[prop];
    const i = keyIndexAt(keys, t);
    const current = sampleVec3(keys, t, sc.camera[prop]);
    if (i >= 0) {
      const next = keys!.filter((_, j) => j !== i);
      if (next.length) sc.camera.tracks[prop] = next;
      else { delete sc.camera.tracks[prop]; sc.camera[prop] = current; }
    } else sc.camera.tracks[prop] = upsertKey(keys, r3(t), current);
  });
}

// ---------- keyframes (objects and camera) ----------

/** Where a key track lives: an object's transform track or a camera track. */
export type KeyOwner = { kind: "object"; objectId: string; prop: TransformProp } | { kind: "camera"; prop: CameraProp };

function withTrack(s: ProjectState, sceneId: string, owner: KeyOwner, fn: (keys: Key<Vec3>[], sc: SceneDoc) => Key<Vec3>[] | undefined): ProjectState {
  return updateScene(s, sceneId, (sc) => {
    if (owner.kind === "camera") {
      const next = fn(sc.camera.tracks[owner.prop] ?? [], sc);
      if (next && next.length) sc.camera.tracks[owner.prop] = next;
      else delete sc.camera.tracks[owner.prop];
    } else {
      const o = sc.objects.find((x) => x.id === owner.objectId);
      if (!o) return;
      const next = fn(o.tracks[owner.prop] ?? [], sc);
      if (next && next.length) o.tracks[owner.prop] = next;
      else delete o.tracks[owner.prop];
    }
  });
}

export function getTrack(scene: SceneDoc | undefined, owner: KeyOwner): Key<Vec3>[] {
  if (!scene) return [];
  if (owner.kind === "camera") return scene.camera.tracks[owner.prop] ?? [];
  return scene.objects.find((o) => o.id === owner.objectId)?.tracks[owner.prop] ?? [];
}

/** Move key `index` to time t (clamped to the scene). Returns the key's new index after re-sorting. */
export function moveKey(s: ProjectState, sceneId: string, owner: KeyOwner, index: number, t: number): { state: ProjectState; index: number } {
  let newIndex = index;
  const state = withTrack(s, sceneId, owner, (keys, sc) => {
    if (!keys[index]) return keys;
    const moved = { ...keys[index]!, t: r3(clamp(t, 0, sc.duration)) };
    const rest = keys.filter((_, i) => i !== index && Math.abs(keys[i]!.t - moved.t) > 1e-6);
    const next = [...rest, moved].sort((a, b) => a.t - b.t);
    newIndex = next.indexOf(moved);
    return next;
  });
  return { state, index: newIndex };
}

export const setKeyEase = (s: ProjectState, sceneId: string, owner: KeyOwner, index: number, ease: Ease) =>
  withTrack(s, sceneId, owner, (keys) => keys.map((k, i) => (i === index ? { ...k, ease } : k)));

export const deleteKey = (s: ProjectState, sceneId: string, owner: KeyOwner, index: number) =>
  withTrack(s, sceneId, owner, (keys) => keys.filter((_, i) => i !== index));

// ---------- background / particles ----------

export function setBackground(s: ProjectState, sceneId: string, asset: string, preset?: AssetPreset): ProjectState {
  return updateScene(s, sceneId, (sc) => {
    if (preset) sc.background = { asset, params: { ...defaultParams(asset), ...preset.params }, locked: sc.background.locked ?? true, ...(preset.library ? { library: preset.library } : {}) };
    else if (sc.background.asset !== asset) sc.background = { asset, params: defaultParams(asset), locked: sc.background.locked ?? true };
  });
}

export const setBackgroundLocked = (s: ProjectState, sceneId: string, locked: boolean) =>
  updateScene(s, sceneId, (sc) => { sc.background.locked = locked; });

// ---------- layers (2D/3D space, order) ----------

/** Switch a layer between 3D World and 2D Screen. Units differ, so the transform resets to the frame centre. */
export function setObjectSpace(s: ProjectState, sceneId: string, objId: string, space: Space): ProjectState {
  return updateObject(s, sceneId, objId, (o) => {
    if (o.space === space) return;
    o.space = space;
    o.transform = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
    o.tracks = {};
  });
}

/** Move a layer in the stack (later = drawn on top). */
export function moveObjectLayer(s: ProjectState, sceneId: string, objId: string, toIndex: number): ProjectState {
  const list = s.scenes[sceneId]?.objects;
  const from = list?.findIndex((o) => o.id === objId) ?? -1;
  if (!list || from < 0) return s;
  const to = clamp(toIndex, 0, list.length - 1);
  if (from === to) return s;
  return updateScene(s, sceneId, (sc) => {
    const [o] = sc.objects.splice(from, 1);
    sc.objects.splice(to, 0, o!);
  });
}

// ---------- camera lens + motion (code) ----------

export const setCameraLens = (s: ProjectState, sceneId: string, patch: { fov?: number; roll?: number }) =>
  updateScene(s, sceneId, (sc) => {
    if (patch.fov !== undefined) sc.camera.fov = r3(clamp(patch.fov, 5, 120));
    if (patch.roll !== undefined) sc.camera.roll = r3(clamp(patch.roll, -360, 360));
  });

/** Set (or clear) the scene's camera movement code asset. A new motion spans the whole scene by default. */
export function setCameraMotion(s: ProjectState, sceneId: string, asset: string | null, preset?: AssetPreset): ProjectState {
  return updateScene(s, sceneId, (sc) => {
    if (!asset) { sc.camera.motion = null; return; }
    const params: Params = { ...defaultParams(asset), ...(preset?.params ?? {}) };
    if (!preset?.params?.duration && asset !== "shake") { params.start = 0; params.duration = sc.duration; }
    sc.camera.motion = { asset, params, ...(preset?.library ? { library: preset.library } : {}) };
  });
}

export const setMotionParams = (s: ProjectState, sceneId: string, patch: Params) =>
  updateScene(s, sceneId, (sc) => {
    if (!sc.camera.motion) return;
    const p = { ...sc.camera.motion.params, ...patch };
    if (typeof p.start === "number") p.start = r3(clamp(p.start, 0, sc.duration));
    if (typeof p.duration === "number") p.duration = r3(clamp(p.duration, 0.1, 600));
    sc.camera.motion.params = p;
  });

export function setParticles(s: ProjectState, sceneId: string, enabled: boolean, asset = "dust"): ProjectState {
  return updateScene(s, sceneId, (sc) => {
    if (sc.particles.asset !== asset) sc.particles = { enabled, asset, params: defaultParams(asset) };
    else sc.particles.enabled = enabled;
  });
}

// ---------- audio ----------

export function addClip(
  s: ProjectState, src: { file: string; name: string; duration: number; peaks: number[] }, track: AudioTrack, start: number,
  id = uid("clip"),
): { state: ProjectState; id: string } {
  const clip: AudioClip = {
    id, name: src.name, file: src.file, track, start: r3(Math.max(0, start)), offset: 0,
    duration: r3(src.duration), sourceDuration: r3(src.duration), volume: track === "music" ? 0.6 : 1,
    fadeIn: track === "music" ? 1 : 0, fadeOut: track === "music" ? 1.5 : 0, peaks: src.peaks,
  };
  return { state: produce(s, (d) => { d.project.audio.push(clip); }), id: clip.id };
}

export function updateClip(s: ProjectState, id: string, patch: Partial<Pick<AudioClip, "start" | "volume" | "fadeIn" | "fadeOut" | "name" | "track">>): ProjectState {
  if (!s.project.audio.some((c) => c.id === id)) return s;
  return produce(s, (d) => {
    const c = d.project.audio.find((x) => x.id === id)!;
    if (patch.start !== undefined) c.start = r3(Math.max(0, patch.start));
    if (patch.volume !== undefined) c.volume = r3(clamp(patch.volume, 0, 2));
    if (patch.fadeIn !== undefined) c.fadeIn = r3(clamp(patch.fadeIn, 0, c.duration));
    if (patch.fadeOut !== undefined) c.fadeOut = r3(clamp(patch.fadeOut, 0, c.duration));
    if (patch.name !== undefined) c.name = patch.name.slice(0, 120);
    if (patch.track !== undefined) c.track = patch.track;
  });
}

/** Drag the clip's left edge to timeline time `newStart` (trims the source start). */
export function trimClipStart(s: ProjectState, id: string, newStart: number): ProjectState {
  return produce(s, (d) => {
    const c = d.project.audio.find((x) => x.id === id);
    if (!c) return;
    const end = c.start + c.duration;
    const minStart = Math.max(0, c.start - c.offset);
    const start = clamp(newStart, minStart, end - 0.1);
    c.offset = r3(c.offset + (start - c.start));
    c.start = r3(start);
    c.duration = r3(end - start);
  });
}

/** Drag the clip's right edge: new length, limited by the source file. */
export function trimClipEnd(s: ProjectState, id: string, newDuration: number): ProjectState {
  return produce(s, (d) => {
    const c = d.project.audio.find((x) => x.id === id);
    if (!c) return;
    c.duration = r3(clamp(newDuration, 0.1, c.sourceDuration - c.offset));
    c.fadeIn = Math.min(c.fadeIn, c.duration);
    c.fadeOut = Math.min(c.fadeOut, c.duration);
  });
}

export const deleteClip = (s: ProjectState, id: string) => produce(s, (d) => { d.project.audio = d.project.audio.filter((c) => c.id !== id); });

/** v0.5 AI scene edit: replace one validated part of a scene (one undo step). Locked layers were kept by the server. */
export type ScenePartName = "background" | "camera" | "lighting" | "particles" | "objects";
export function setScenePart(s: ProjectState, sceneId: string, part: ScenePartName, value: unknown): ProjectState {
  return updateScene(s, sceneId, (sc) => {
    if (part === "objects") sc.objects = value as typeof sc.objects;
    else (sc as unknown as Record<string, unknown>)[part] = value;
  });
}

/** v0.6: the project's theme; optionally re-style every scene with it (one undo step). */
export function setProjectTheme(s: ProjectState, theme: import("@pms/shared").Theme, applyToScenes = false): ProjectState {
  return produce(s, (d) => {
    d.project.theme = theme;
    if (applyToScenes) for (const id of d.project.scenes) if (d.scenes[id]) d.scenes[id] = applyTheme(d.scenes[id] as SceneDoc, theme) as typeof d.scenes[string];
  });
}
