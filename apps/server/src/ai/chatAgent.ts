import { randomUUID } from "node:crypto";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import {
  ASSETS, ProjectStateSchema, SCENE_TEMPLATES, defaultParams, getAssetDef, guessCategory, makeObject, rankAssets, uid,
  type AgentJob, type AiMessage, type LibraryAsset, type ProjectState, type SceneDoc,
} from "@pms/shared";
import { getAsset, listAssets } from "../library/store";
import { extractAllJson, startCreateAsset } from "./agents";
import { Cancelled, checkCancel, loggedTask, logJob, registerJob, waitForJob } from "./jobs";
import { editScenePart } from "./sceneEdit";

/**
 * v0.6 chat agent (LangGraph). The model works in steps: it either calls ONE tool (JSON) or replies.
 * Tools change a copy of the project (scenes, layers, camera moves, backgrounds) or search / create
 * assets. When it finishes, the app applies the new project as one undo step. Locked layers are never
 * changed. The current selection ("focus") tells the agent what "it" / "this" refers to.
 */
export interface AgentFocus { kind: "none" | "scene" | "object" | "camera" | "layer"; sceneId?: string; objectId?: string; layer?: string; label?: string }
export interface AgentInput { projectId?: string; state: ProjectState; history: AiMessage[]; message: string; focus: AgentFocus; themeTags?: string[] }

const MAX_STEPS = 14;

interface Ctx { st: ProjectState; changed: boolean; actions: string[]; jobs: string[]; library: LibraryAsset[]; input: AgentInput; job: AgentJob; lastScene?: string }

const sceneLabel = (st: ProjectState, id: string) => { const i = st.project.scenes.indexOf(id); return `Scene ${i + 1} "${st.scenes[id]?.name ?? id}"`; };
function findScene(c: Ctx, ref: unknown): SceneDoc {
  const s = String(ref ?? "");
  const st = c.st;
  if (st.scenes[s]) return st.scenes[s]!;
  const n = Number(s.replace(/[^0-9]/g, ""));
  if (Number.isInteger(n) && n >= 1 && n <= st.project.scenes.length) return st.scenes[st.project.scenes[n - 1]!]!;
  const byName = Object.values(st.scenes).find((x) => x.name.toLowerCase() === s.toLowerCase());
  if (byName) return byName;
  if (c.input.focus.sceneId && st.scenes[c.input.focus.sceneId] && !s) return st.scenes[c.input.focus.sceneId]!;
  throw new Error(`No scene "${s}". Use list_scenes to see scene numbers and ids.`);
}
const summarizeScene = (st: ProjectState, s: SceneDoc) => ({
  id: s.id, number: st.project.scenes.indexOf(s.id) + 1, name: s.name, duration: s.duration,
  background: s.background.asset, cameraMove: s.camera.motion?.asset ?? null, particles: s.particles.enabled ? s.particles.asset : null,
  layers: s.objects.map((o) => ({ id: o.id, name: o.name, asset: o.asset, space: o.space, locked: o.locked || undefined })),
});

/** Put a library asset into a scene: objects become layers, backgrounds/particles/camera moves replace the scene's. */
function placeAsset(c: Ctx, s: SceneDoc, lib: LibraryAsset, name?: unknown, position?: unknown) {
  const def = getAssetDef(lib.base);
  if (!def) throw new Error(`Unknown asset code "${lib.base}"`);
  const params = { ...defaultParams(lib.base), ...lib.params };
  const library = { id: lib.id, version: lib.version };
  if (def.category === "background") s.background = { asset: lib.base, params, locked: s.background.locked ?? true, library };
  else if (def.category === "particles") s.particles = { enabled: true, asset: lib.base, params };
  else if (def.category === "camera") s.camera.motion = { asset: lib.base, params: { ...params, duration: Math.min(Number(params.duration) || s.duration, s.duration) }, library };
  else {
    const screen = def.space === "screen";
    const pos = Array.isArray(position) && position.length === 3 ? (position.map(Number) as [number, number, number]) : [0, 0, 0] as [number, number, number];
    s.objects.push(makeObject(lib.base, String(name ?? lib.name).slice(0, 80), { id: uid("obj"), params, space: screen ? "screen" : "world", library,
      transform: { position: pos, rotation: [0, 0, 0], scale: [1, 1, 1] } }));
  }
  c.changed = true;
  c.actions.push(`Added "${lib.name}" to ${sceneLabel(c.st, s.id)}`);
}

type Tool = { desc: string; args: string; run: (c: Ctx, a: Record<string, unknown>) => Promise<unknown> | unknown };
const TOOLS: Record<string, Tool> = {
  list_scenes: { desc: "All scenes in timeline order with their layers.", args: "{}", run: (c) => c.st.project.scenes.map((id) => summarizeScene(c.st, c.st.scenes[id]!)) },
  search_assets: {
    desc: "Find library assets for a need (ranked, with reasons). category: object | 2d | background | particles | camera.", args: '{"query": string, "category"?: string}',
    run: (c, a) => rankAssets({ text: String(a.query ?? ""), category: (a.category as string) || guessCategory(String(a.query ?? "")), themeTags: c.input.themeTags, includeReview: true }, c.library, 8),
  },
  add_scene: {
    desc: "Add a new EMPTY scene (then fill it with add_asset / create_asset). template: blank (default) | earth | orbit | title. position: its scene number (e.g. 4), or after: scene to insert after; default at the end.", args: '{"name": string, "template"?: string, "duration"?: number, "position"?: number, "after"?: string}',
    run: (c, a) => {
      const t = SCENE_TEMPLATES[String(a.template ?? "blank")] ?? SCENE_TEMPLATES.blank!;
      const s = t.build(String(a.name ?? "New scene").slice(0, 80));
      if (typeof a.duration === "number") s.duration = Math.min(600, Math.max(0.5, a.duration));
      c.st.scenes[s.id] = s;
      const at = typeof a.position === "number" && a.position >= 1 ? Math.min(c.st.project.scenes.length, Math.floor(a.position) - 1)
        : a.after ? c.st.project.scenes.indexOf(findScene(c, a.after).id) + 1 : c.st.project.scenes.length;
      c.st.project.scenes.splice(at, 0, s.id);
      c.lastScene = s.id;
      c.changed = true; c.actions.push(`Added ${sceneLabel(c.st, s.id)}`);
      return summarizeScene(c.st, s);
    },
  },
  update_scene: {
    desc: "Rename a scene or change its length in seconds.", args: '{"scene": string, "name"?: string, "duration"?: number}',
    run: (c, a) => {
      const s = findScene(c, a.scene);
      if (typeof a.name === "string" && a.name.trim()) s.name = a.name.trim().slice(0, 80);
      if (typeof a.duration === "number") s.duration = Math.min(600, Math.max(0.5, a.duration));
      c.changed = true; c.actions.push(`Updated ${sceneLabel(c.st, s.id)}`);
      return summarizeScene(c.st, s);
    },
  },
  delete_scene: {
    desc: "Delete a scene (undoable).", args: '{"scene": string}',
    run: (c, a) => {
      const s = findScene(c, a.scene);
      if (c.st.project.scenes.length <= 1) throw new Error("A project needs at least one scene");
      const label = sceneLabel(c.st, s.id);
      c.st.project.scenes = c.st.project.scenes.filter((x) => x !== s.id);
      delete c.st.scenes[s.id];
      c.changed = true; c.actions.push(`Deleted ${label}`);
      return { ok: true };
    },
  },
  edit_scene: {
    desc: "Change ONE part of a scene by instruction: either the layers (positions, sizes, params), OR the camera, OR the lighting, OR the background, OR the particles. One part per call: for 'layout + lighting + camera' make three calls. Best for 'make X bigger', 'slower camera', 'purple light'.", args: '{"scene": string, "instruction": string}',
    run: async (c, a) => {
      const s = findScene(c, a.scene);
      const allowed = [...ASSETS.map((x) => x.id), ...c.library.filter((x) => x.hasCode && x.status !== "rejected").map((x) => x.id)];
      const r = await editScenePart({ instruction: String(a.instruction ?? ""), scene: s, allowedAssets: allowed, projectId: c.input.projectId,
        runner: (req) => loggedTask(c.job, "edit_scene", req) });
      if (!r.ok) throw new Error("stop" in r ? r.stop.message : r.error);
      if (r.part === "objects") s.objects = r.value as SceneDoc["objects"]; else (s as unknown as Record<string, unknown>)[r.part] = r.value;
      c.changed = true; c.actions.push(`Edited the ${r.part === "objects" ? "layers" : r.part} of ${sceneLabel(c.st, s.id)}${r.notes.length ? ` (${r.notes.join("; ")})` : ""}`);
      return { changedPart: r.part, why: r.why, notes: r.notes };
    },
  },
  add_asset: {
    desc: "Put a library asset into a scene: objects/2D become layers, a background replaces the background, particles turn on, a camera move becomes the scene's camera move.", args: '{"scene": string, "assetId": string, "name"?: string, "position"?: [number, number, number]}',
    run: async (c, a) => {
      const s = findScene(c, a.scene);
      const lib = await getAsset(String(a.assetId ?? ""));
      placeAsset(c, s, lib, a.name, a.position);
      return summarizeScene(c.st, s);
    },
  },
  remove_layer: {
    desc: "Remove a layer from a scene (not locked layers).", args: '{"scene": string, "layerId": string}',
    run: (c, a) => {
      const s = findScene(c, a.scene);
      const o = s.objects.find((x) => x.id === a.layerId || x.name.toLowerCase() === String(a.layerId).toLowerCase());
      if (!o) throw new Error("No such layer");
      if (o.locked) throw new Error(`"${o.name}" is locked; it can't be changed by AI`);
      s.objects = s.objects.filter((x) => x !== o);
      c.changed = true; c.actions.push(`Removed "${o.name}" from ${sceneLabel(c.st, s.id)}`);
      return { ok: true };
    },
  },
  create_asset: {
    desc: "Make ONE NEW element with the Creative model when search_assets finds nothing good: one object (e.g. 'a space station'), or one background (e.g. 'dark space with purple glow'), or one particle effect. It is PUT INTO THE SCENE right away (and also saved to Asset Review for the library). Call it once per element; never describe a whole scene in one call.",
    args: '{"request": string (ONE element), "kind": "object" | "background" | "particles", "scene"?: string (default: the scene you just added or the selected one), "position"?: [x, y, z]}',
    run: async (c, a) => {
      const kind = ["object", "background", "particles"].includes(String(a.kind)) ? String(a.kind) : "object";
      const target = a.scene !== undefined ? findScene(c, a.scene) : c.lastScene && c.st.scenes[c.lastScene] ? c.st.scenes[c.lastScene]! : c.input.focus.sceneId && c.st.scenes[c.input.focus.sceneId] ? c.st.scenes[c.input.focus.sceneId]! : null;
      const request = `${String(a.request ?? "").slice(0, 600)} (make it a ${kind === "object" ? "single object" : kind === "background" ? "background only" : "particle effect only"})`;
      const child = startCreateAsset({ request, projectId: c.input.projectId });
      c.job.children = [...(c.job.children ?? []), child.id];
      const step = c.job.steps[c.job.steps.length - 1];
      if (step) step.detail = `creating "${String(a.request ?? "").slice(0, 60)}"…`;
      const done = await waitForJob(child.id, c.job);
      if (!done || done.status !== "done" || !done.asset) throw new Error(`The new ${kind} could not be made: ${done?.error ?? done?.stop?.message ?? "timed out"}`);
      c.library = [done.asset, ...c.library];
      if (target) placeAsset(c, target, done.asset, undefined, a.position);
      else c.actions.push(`Made "${done.asset.name}" (in Asset Review; no scene chosen)`);
      return { created: done.asset.name, assetId: done.asset.id, addedTo: target ? sceneLabel(c.st, target.id) : null };
    },
  },
};

const toolList = Object.entries(TOOLS).map(([n, t]) => `- ${n} ${t.args}: ${t.desc}`).join("\n");

function focusText(st: ProjectState, f: AgentFocus): string {
  if (f.kind === "none" || !f.sceneId || !st.scenes[f.sceneId]) return "Nothing is selected: decide from the message which scene and layer it is about (ask with a short reply if it is unclear).";
  const sc = sceneLabel(st, f.sceneId);
  if (f.kind === "object") { const o = st.scenes[f.sceneId]!.objects.find((x) => x.id === f.objectId); return `The user has selected the layer "${o?.name ?? f.label}" (id ${f.objectId}) in ${sc}. "It", "this" and unspecified changes refer to that layer.`; }
  if (f.kind === "camera") return `The user has selected the camera of ${sc}. Unspecified changes refer to the camera.`;
  if (f.kind === "layer") return `The user has selected the ${f.layer} of ${sc}. Unspecified changes refer to it.`;
  return `The user has selected ${sc}. Unspecified changes refer to this scene.`;
}

const State = Annotation.Root({
  convo: Annotation<AiMessage[]>(),
  steps: Annotation<number>(),
  reply: Annotation<string | null>(),
  pending: Annotation<{ tool: string; args: Record<string, unknown> }[] | null>(),
});
type S = typeof State.State;

export function startAgent(input: AgentInput): AgentJob {
  const job: AgentJob = { id: randomUUID(), kind: "agent", status: "running", steps: [], startedAt: Date.now() };
  registerJob(job);
  logJob(job, { kind: "info", label: "message", content: `${input.message}\n\nSelection: ${input.focus.kind === "none" ? "none" : input.focus.label ?? input.focus.kind}` });
  const c: Ctx = { st: structuredClone(input.state), changed: false, actions: [], jobs: [], library: [], input, job };
  const system = `You are the agent inside Extral Studio, a motion-graphics video editor. You can change the project with tools.
Each turn reply with ONE JSON object only:
  {"tool": "<name>", "args": {...}}   to use a tool (you will get its result), or
  {"reply": "<short answer for the user>"}   when you are done (say what you changed).
Tools:
${toolList}
How to build a scene from a description: (1) add_scene (or use the scene the user names / selected) — "create scene 4" means add_scene with position 4 if it doesn't exist;
(2) split the description into ELEMENTS: one background, the main objects, particles, a camera move; (3) for each element: search_assets, then add_asset if a result fits,
otherwise create_asset for that ONE element (it is put into the scene automatically); (4) if the description mentions camera movement (zoom, orbit, dolly, pan, cinematic move), search_assets with category "camera" and add_asset it;
(5) use edit_scene for positions, sizes, colours, lighting and camera tuning — one part per call. If a create_asset fails, use the closest existing asset instead and carry on.
New assets do not need approval to be used in the project; Asset Review is only for the shared library later.
Rules: scenes can be named by number ("2"), id or name. Prefer edit_scene for changes to an existing scene. Max one element per create_asset call.
Never change locked layers. Do at most ${MAX_STEPS} tool calls. If the request is just a question, reply directly.
Selection: ${focusText(input.state, input.focus)}
Project: "${input.state.project.name}", ${input.state.project.scenes.length} scene(s).`;

  const graph = new StateGraph(State)
    .addNode("think", async (s: S) => {
      checkCancel(job);
      const r = await loggedTask(job, `agent step ${s.steps + 1}`, { task: "chat", system, messages: s.convo.slice(-30), json: true, maxTokens: 1200, projectId: input.projectId });
      if (!r.ok) throw Object.assign(new Error(r.stop.message), { stop: r.stop });
      // Models sometimes send several tool calls at once: run them all, in order.
      type Call = { tool?: unknown; args?: unknown; reply?: unknown };
      const objs = extractAllJson(r.text) as Call[];
      const calls = objs.filter((x) => typeof x?.tool === "string" && TOOLS[x.tool as string])
        .map((x) => ({ tool: x.tool as string, args: (x.args && typeof x.args === "object" ? x.args : {}) as Record<string, unknown> }))
        .slice(0, Math.max(0, MAX_STEPS - s.steps));
      if (calls.length) return { pending: calls, convo: [...s.convo, { role: "assistant" as const, content: calls.map((x) => JSON.stringify(x)).join("\n") }] };
      const reply = objs.find((x) => typeof x?.reply === "string")?.reply as string | undefined;
      if (!objs.length && /"tool"\s*:/.test(r.text)) return { reply: "I couldn't read my own plan (invalid tool call). Please try again.", pending: null };
      return { reply: reply ?? r.text.trim() ?? "(no answer)", pending: null };
    })
    .addNode("act", async (s: S) => {
      const results: string[] = [];
      for (const p of s.pending!) {
      const label = `${p.tool.replace(/_/g, " ")}${p.args.scene ? ` · scene ${String(p.args.scene)}` : ""}`;
      checkCancel(job);
      job.steps.push({ at: p.tool, label, detail: JSON.stringify(p.args).slice(0, 160), state: "running" });
      logJob(job, { kind: "tool", label: p.tool, content: JSON.stringify(p.args, null, 1) });
      let result: unknown;
      try { result = await TOOLS[p.tool]!.run(c, p.args); job.steps[job.steps.length - 1]!.state = "done"; }
      catch (e) {
        if (e instanceof Cancelled) throw e;
        result = { error: (e as Error).message }; const st = job.steps[job.steps.length - 1]!; st.state = "error"; st.detail = (e as Error).message.slice(0, 200);
      }
      logJob(job, { kind: "result", label: p.tool, content: JSON.stringify(result, null, 1).slice(0, 8000) });
      results.push(`Tool result for ${p.tool}: ${JSON.stringify(result).slice(0, 4000)}`);
      }
      return { steps: s.steps + s.pending!.length, pending: null, convo: [...s.convo, { role: "user" as const, content: results.join("\n\n") }] };
    })
    .addEdge(START, "think")
    .addConditionalEdges("think", (s: S) => (s.pending?.length ? "act" : END), { act: "act", [END]: END })
    .addEdge("act", "think")
    .compile();

  void (async () => {
    try {
      c.library = await listAssets({}).catch(() => []);
      const convo: AiMessage[] = [...input.history.slice(-12), { role: "user", content: input.message }];
      const out = (await graph.invoke({ convo, steps: 0, reply: null, pending: null }, { recursionLimit: MAX_STEPS * 2 + 4 })) as S;
      let state: ProjectState | undefined;
      if (c.changed) {
        const v = ProjectStateSchema.safeParse(c.st);
        if (!v.success) throw new Error(`The changes didn't pass the project check: ${v.error.issues[0]?.message ?? "invalid"}`);
        state = v.data as ProjectState;
      }
      job.result = { reply: out.reply ?? "Done.", actions: c.actions, jobs: c.jobs, state };
      job.status = "done";
      logJob(job, { kind: "result", label: "reply", content: `${out.reply ?? "Done."}\n\nChanges:\n${c.actions.join("\n") || "(none)"}` });
    } catch (e) {
      const stop = (e as { stop?: AgentJob["stop"] }).stop;
      if (e instanceof Cancelled) { job.status = "cancelled"; job.error = "Stopped by you. Changes made so far are kept."; }
      else if (stop) { job.status = "stopped"; job.stop = { ...stop, role: "master" }; }
      else { job.status = "error"; job.error = (e as Error).message; }
      logJob(job, { kind: "error", label: "end", content: job.error ?? job.stop?.message ?? "" });
      // Keep what was already done (the app applies it), e.g. after Stop.
      if (c.changed) {
        const v = ProjectStateSchema.safeParse(c.st);
        job.result = { reply: "", actions: c.actions, jobs: c.jobs, ...(v.success ? { state: v.data as ProjectState } : {}) };
      }
    } finally {
      job.finishedAt = Date.now();
    }
  })();
  return job;
}
