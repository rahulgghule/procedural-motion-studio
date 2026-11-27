import { SceneDocSchema, defaultParams, getAssetDef, type AiRunRequest, type AiRunResult, type AiStop, type AssetDef, type ObjectDoc, type SceneDoc } from "@pms/shared";
import { extractJson } from "./agents";
import { runTask } from "./router";

/**
 * Prompt edits of ONE scene part (SPEC §6.2, v0.5). Step 1: the Master picks which part must change
 * (it sees only a short summary of the scene). Step 2: only that part's JSON is sent with the request,
 * and the reply is validated (schema, allowed assets, locked layers) before the app applies it (undoable).
 */
export const SCENE_PARTS = ["background", "camera", "lighting", "particles", "objects"] as const;
export type ScenePart = (typeof SCENE_PARTS)[number];

export interface SceneEditInput {
  instruction: string;
  scene: SceneDoc;
  /** Asset ids the scene may use (built-ins + approved library code assets). */
  allowedAssets: string[];
  overrides?: { master?: string };
  approved?: boolean;
  projectId?: string;
  /** Use this instead of runTask (the chat agent passes a logging runner). */
  runner?: (req: AiRunRequest) => Promise<AiRunResult>;
}
export type SceneEditResult =
  | { ok: true; part: ScenePart; value: unknown; why: string; notes: string[] }
  | { ok: false; stop: AiStop & { role: "master" } }
  | { ok: false; error: string };

class Stop extends Error { constructor(public stop: AiStop) { super(stop.message); } }

const r3 = (v: number[]) => v.map((n) => Math.round(n * 100) / 100);
function summary(s: SceneDoc): string {
  return [
    `background: ${s.background.asset} ${JSON.stringify(s.background.params)}`,
    `camera: position ${JSON.stringify(r3(s.camera.position))}, target ${JSON.stringify(r3(s.camera.target))}, fov ${s.camera.fov}, move ${s.camera.motion ? `${s.camera.motion.asset} ${JSON.stringify(s.camera.motion.params)}` : "none"}`,
    `lighting: ${JSON.stringify(s.lighting)}`,
    `particles: ${s.particles.enabled ? `${s.particles.asset} ${JSON.stringify(s.particles.params)}` : "off"}`,
    `objects (layers): ${s.objects.map((o) => `${o.name} [${o.asset}, ${o.space}${o.locked ? ", LOCKED" : ""}]`).join("; ") || "none"}`,
    `duration ${s.duration}s`,
  ].join("\n");
}

const CATEGORY_FOR: Record<ScenePart, AssetDef["category"] | null> = { background: "background", particles: "particles", camera: "camera", objects: "object", lighting: null };

function catalogue(part: ScenePart, allowed: string[]): string {
  const cat = CATEGORY_FOR[part];
  if (!cat) return "";
  const defs = allowed.map((id) => getAssetDef(id)).filter((d): d is AssetDef => !!d && d.category === cat);
  return defs.map((d) => `- ${d.id}: ${d.name}${d.space ? ` (${d.space === "screen" ? "2D" : "3D"})` : ""}. ${d.description} Params: ${d.params.map((p) =>
    p.type === "number" ? `${p.key} ${p.min}..${p.max}` : p.type === "select" ? `${p.key} [${p.options.map((o) => o.value).join("|")}]` : `${p.key} (${p.type})`).join(", ")}`).join("\n");
}

function current(s: SceneDoc, part: ScenePart): unknown {
  return part === "objects" ? { objects: s.objects } : s[part];
}

/** Validate a proposed part; returns the clean value or throws with a message for a retry. */
function validate(part: ScenePart, raw: unknown, s: SceneDoc, allowed: Set<string>, notes: string[]): unknown {
  let value = part === "objects" ? (raw as { objects?: unknown })?.objects ?? raw : raw;
  const check = (asset: string, cat: AssetDef["category"]) => {
    const d = getAssetDef(asset);
    if (!d || !allowed.has(asset)) throw new Error(`Asset "${asset}" is not available`);
    if (d.category !== cat) throw new Error(`Asset "${asset}" is a ${d.category}, not a ${cat}`);
  };
  if (part === "background" || part === "particles") {
    const v = value as { asset?: string; params?: Record<string, unknown> };
    if (v?.asset) { check(v.asset, CATEGORY_FOR[part]!); value = { ...v, params: { ...defaultParams(v.asset), ...(v.params ?? {}) } }; }
  }
  if (part === "camera") {
    const v = value as { motion?: { asset: string; params?: Record<string, unknown> } | null };
    if (v?.motion) { check(v.motion.asset, "camera"); value = { ...v, motion: { ...v.motion, params: { ...defaultParams(v.motion.asset), ...(v.motion.params ?? {}) } } }; }
  }
  if (part === "objects") {
    if (!Array.isArray(value)) throw new Error("objects must be an array");
    const before = new Map(s.objects.map((o) => [o.id, o]));
    const next: ObjectDoc[] = (value as ObjectDoc[]).map((o) => {
      const old = before.get(o.id);
      if (old?.locked) return old; // locked layers are never changed by AI
      check(o.asset, "object");
      return { ...o, params: { ...defaultParams(o.asset), ...(o.params ?? {}) }, tracks: o.tracks ?? {}, locked: false, visible: o.visible ?? true };
    });
    for (const o of s.objects) {
      if (o.locked && !next.some((x) => x.id === o.id)) { next.push(o); notes.push(`Kept the locked layer "${o.name}"`); }
      else if (o.locked && JSON.stringify((value as ObjectDoc[]).find((x) => x.id === o.id)) !== JSON.stringify(o)) notes.push(`Left the locked layer "${o.name}" unchanged`);
    }
    value = next;
  }
  const schema = SceneDocSchema.shape[part];
  const p = schema.safeParse(value);
  if (!p.success) throw new Error(p.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return p.data;
}

export async function editScenePart(input: SceneEditInput): Promise<SceneEditResult> {
  const call = async (system: string, user: string, maxTokens: number) => {
    const r = await (input.runner ?? runTask)({ task: "scene_edit", system, messages: [{ role: "user", content: user }], json: true, maxTokens,
      overrideModel: input.overrides?.master, approved: input.approved, projectId: input.projectId, sceneId: input.scene.id });
    if (!r.ok) throw new Stop(r.stop);
    return extractJson(r.text);
  };
  try {
    const pick = (await call(
      "You edit scenes in a motion-graphics video editor. A scene has these parts: background, camera, lighting, particles, objects (layers). " +
      'Pick the ONE part that must change for the request. Reply JSON only: {"part": "background"|"camera"|"lighting"|"particles"|"objects", "why": string}.',
      `Scene:\n${summary(input.scene)}\n\nRequest: ${input.instruction}`, 200)) as { part?: string; why?: string };
    const part = SCENE_PARTS.find((p) => p === pick.part);
    if (!part) return { ok: false, error: `The model did not choose a valid scene part (got "${String(pick.part)}")` };
    const allowed = new Set(input.allowedAssets);
    const cat = catalogue(part, input.allowedAssets);
    const system = `You edit the "${part}" part of a scene in a motion-graphics editor. Return the COMPLETE new JSON for this part only, same shape as given. ` +
      `Change only what the request asks; keep everything else and keep ids. Never change objects with "locked": true. Units: 3D world units; 2D (screen) layers use pixels of a 1920x1080 frame; rotations in radians; fov in degrees.` +
      (cat ? `\nAssets you may use for this part:\n${cat}` : "") + "\nReply with JSON only.";
    const notes: string[] = [];
    let raw = await call(system, `Request: ${input.instruction}\n\nCurrent ${part} JSON:\n${JSON.stringify(current(input.scene, part))}`, 4000);
    try {
      return { ok: true, part, value: validate(part, raw, input.scene, allowed, notes), why: pick.why ?? "", notes };
    } catch (e) {
      raw = await call(system, `Request: ${input.instruction}\n\nCurrent ${part} JSON:\n${JSON.stringify(current(input.scene, part))}\n\nYour previous answer was rejected: ${(e as Error).message}\nPrevious answer: ${JSON.stringify(raw).slice(0, 20_000)}\nReturn a corrected JSON.`, 4000);
      return { ok: true, part, value: validate(part, raw, input.scene, allowed, notes), why: pick.why ?? "", notes };
    }
  } catch (e) {
    if (e instanceof Stop) return { ok: false, stop: { ...e.stop, role: "master" } };
    return { ok: false, error: (e as Error).message };
  }
}
