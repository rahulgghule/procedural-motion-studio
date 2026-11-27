import { randomUUID } from "node:crypto";
import { openSandbox } from "@pms/rendering";
import {
  BUILTIN_THEMES, PlanSchema, ShotSchema, SCENE_TEMPLATES, applyTheme, defaultParams, getAssetDef, makeObject, rankAssets, uid,
  type AgentJob, type DryRun, type LibraryAsset, type Plan, type ProjectState, type SceneDoc, type Shot, type ShotMatch, type Theme,
} from "@pms/shared";
import { config } from "../config";
import { listAssets } from "../library/store";
import { extractJson, startCreateAsset } from "./agents";
import { Cancelled, checkCancel, loggedTask, logJob, registerJob, waitForJob } from "./jobs";
import { resolveModelId } from "./router";
import { getModel, getSettings } from "./store";

/**
 * v0.6 pipeline (SPEC §4, §19 v0.6): script → shot list (Master) → dry run (asset matches, missing
 * assets, cost estimate) → build scenes one by one (retrieval + theme + layout), each checked in the
 * headless sandbox (errors, black frames). The app applies the built project as one undo step.
 */
const MATCH_MIN = 0.25;

export const themeOf = (project: ProjectState["project"], themeId?: string): Theme =>
  (themeId ? BUILTIN_THEMES.find((t) => t.id === themeId) : undefined) ?? project.theme ?? BUILTIN_THEMES[0]!;

// ---------------- shot list ----------------
export function startPlanShots(input: { projectId?: string; plan: Plan; theme: Theme }): AgentJob {
  const job: AgentJob = { id: randomUUID(), kind: "agent", status: "running", steps: [{ at: "plan", label: "Master is reading the script and planning shots", state: "running" }], startedAt: Date.now() };
  registerJob(job);
  void (async () => {
    try {
      const p = input.plan;
      const want = [p.sceneCount ? `exactly ${p.sceneCount} shots` : "5-10 shots", p.targetSeconds ? `about ${p.targetSeconds} seconds in total` : "4-12 seconds each"].join(", ");
      const r = await loggedTask(job, "shot planning", { task: "shot_planning", json: true, maxTokens: 6000, projectId: input.projectId,
        system: `You plan explainer videos made of procedural motion graphics (3D code objects, 2D titles, space/abstract backgrounds, particles, camera moves). ` +
          `Theme: "${input.theme.name}" (${input.theme.description}). Plan ${want}. Reply with JSON only:\n` +
          `{"shots": [{"title": string, "seconds": number, "narration": string, "visual": string (what we see), "background": string (e.g. "star field", "purple nebula"), ` +
          `"objects": string[] (0-3 main things on screen, e.g. "Earth", "orbit ring"), "particles": string|null, "camera": string|null (e.g. "slow dolly in", "orbit"), "titleText": string|null (short on-screen text)}]}`,
        messages: [{ role: "user", content: `Script:\n${p.script}\n\n${p.notes ? `Notes: ${p.notes}` : ""}` }] });
      if (!r.ok) throw Object.assign(new Error(r.stop.message), { stop: r.stop });
      const raw = extractJson(r.text) as { shots?: unknown[] };
      const shots = (raw.shots ?? []).slice(0, 30).map((s) => ShotSchema.safeParse(s)).filter((x) => x.success).map((x) => x.data!);
      if (!shots.length) throw new Error("The model returned no usable shots. Try again or add more detail to the script.");
      job.steps[0]!.state = "done";
      job.steps[0]!.detail = `${shots.length} shots · ${r.modelName}`;
      job.result = { reply: `${shots.length} shots planned`, actions: [], jobs: [], shots } as AgentJob["result"];
      job.status = "done";
    } catch (e) {
      job.steps[0]!.state = "error";
      const stop = (e as { stop?: AgentJob["stop"] }).stop;
      if (stop) { job.status = "stopped"; job.stop = { ...stop, role: "master" }; } else { job.status = "error"; job.error = (e as Error).message; }
    } finally { job.finishedAt = Date.now(); }
  })();
  return job;
}

// ---------------- dry run ----------------
const kindCategory = (k: ShotMatch["kind"]) => (k === "object" ? "object" : k);
function needsOf(shot: Shot): { need: string; kind: ShotMatch["kind"] }[] {
  const out: { need: string; kind: ShotMatch["kind"] }[] = [];
  if (shot.background) out.push({ need: shot.background, kind: "background" });
  for (const o of shot.objects) out.push({ need: o, kind: "object" });
  if (shot.particles) out.push({ need: shot.particles, kind: "particles" });
  if (shot.camera) out.push({ need: shot.camera, kind: "camera" });
  return out;
}
function match(need: string, kind: ShotMatch["kind"], library: LibraryAsset[], theme: Theme, exclude: string[] = []): ShotMatch {
  const best = rankAssets({ text: need, category: kindCategory(kind), themeTags: theme.tags, exclude, includeReview: true }, library, 1)[0];
  return best && best.score >= MATCH_MIN && best.relevance >= 0.3
    ? { need, kind, assetId: best.id, assetName: best.name, score: best.score, why: best.why }
    : { need, kind, assetId: null, assetName: null, score: best?.score ?? 0, why: best ? [`closest: ${best.name} (${best.score})`] : [] };
}

export async function dryRun(plan: Plan, theme: Theme): Promise<DryRun> {
  const library = await listAssets({});
  const shots = plan.shots.map((s) => {
    const usedObj: string[] = [];
    return { title: s.title, seconds: s.seconds, matches: needsOf(s).map((n) => {
      const m = match(n.need, n.kind, library, theme, n.kind === "object" ? usedObj : []);
      if (n.kind === "object" && m.assetId) usedObj.push(m.assetId);
      return m;
    }) };
  });
  const missing = shots.flatMap((s, i) => s.matches.filter((m) => !m.assetId && m.kind !== "camera").map((m) => ({ need: m.need, kind: m.kind, shot: i + 1 })));
  // Building a scene from existing assets uses no AI. Each missing asset (if "create missing" is on) costs
  // about: Master brief + metadata (2 calls) and Creative code (≈1.6 calls with fixes).
  const s = await getSettings();
  const creative = await getModel(resolveModelId(s, "asset_creation"));
  const master = await getModel(resolveModelId(s, "prompt_refine"));
  const n = plan.createMissing ? missing.length : 0;
  const creativeCalls = Math.round(n * 1.6), masterCalls = n * 2;
  const inTok = creativeCalls * 4500 + masterCalls * 900, outTok = creativeCalls * 3500 + masterCalls * 300;
  const usd = creativeCalls * (4500 * (creative?.priceIn ?? 0) + 3500 * (creative?.priceOut ?? 0)) / 1e6 + masterCalls * (900 * (master?.priceIn ?? 0) + 300 * (master?.priceOut ?? 0)) / 1e6;
  return {
    shots, missing, totalSeconds: plan.shots.reduce((a, x) => a + x.seconds, 0),
    estimate: { calls: creativeCalls + masterCalls, inputTokens: inTok, outputTokens: outTok, usd: Math.round(usd * 10000) / 10000, free: usd === 0,
      model: creative?.name ?? "Creative model",
      note: n ? `${n} missing asset(s) would be created (≈${creativeCalls + masterCalls} AI calls). Scenes themselves are built without AI.` : "Everything can be built from the library: no AI calls needed." },
  };
}

// ---------------- build ----------------
function layoutObjects(count: number): [number, number, number][] {
  if (count <= 1) return [[0, 0, 0]];
  if (count === 2) return [[-1.2, 0, 0], [1.2, 0, 0]];
  return Array.from({ length: count }, (_, i) => [((i - (count - 1) / 2) * 1.6), (i % 2 ? -0.3 : 0.3), 0] as [number, number, number]);
}

export function startBuild(input: { projectId?: string; state: ProjectState; plan: Plan; theme: Theme; replace: boolean }): AgentJob {
  const job: AgentJob = { id: randomUUID(), kind: "agent", status: "running", steps: [], startedAt: Date.now() };
  registerJob(job);
  void (async () => {
    let sandbox: Awaited<ReturnType<typeof openSandbox>> | null = null;
    const actions: string[] = [], jobs: string[] = [];
    try {
      const library = await listAssets({});
      const st = structuredClone(input.state);
      st.project.theme = input.theme;
      try { sandbox = await openSandbox(config.webUrl); } catch { actions.push("Technical checks skipped: the headless browser didn't start"); }
      const built: SceneDoc[] = [];
      for (const [i, shot] of input.plan.shots.entries()) {
        job.steps.push({ at: `scene-${i + 1}`, label: `Scene ${i + 1}: ${shot.title}`, state: "running" });
        const step = job.steps[job.steps.length - 1]!;
        let s = SCENE_TEMPLATES.blank!.build(shot.title);
        s.duration = shot.seconds;
        s.seed = 42 + i;
        s = applyTheme(s, input.theme);
        const used: string[] = [];
        checkCancel(job);
        // A library match is used as is; a missing element is created with AI (if allowed), waited for,
        // and used in this scene right away (it also goes to Asset Review for the library).
        const use = async (m: ShotMatch): Promise<LibraryAsset | null> => {
          if (m.assetId) { used.push(m.assetName!); return library.find((a) => a.id === m.assetId)!; }
          if (!input.plan.createMissing || m.kind === "camera") return null;
          const kind = m.kind === "background" ? "background only" : m.kind === "particles" ? "particle effect only" : "single object";
          step.detail = `creating "${m.need}"…`;
          const j = startCreateAsset({ request: `${m.need} (${kind}, for a video scene: ${shot.visual})`.slice(0, 600), projectId: input.projectId });
          job.children = [...(job.children ?? []), j.id]; jobs.push(j.id);
          const done = await waitForJob(j.id, job);
          if (done?.status === "done" && done.asset) { library.unshift(done.asset); used.push(`${done.asset.name} (new)`); actions.push(`Created "${done.asset.name}" for scene ${i + 1}`); return done.asset; }
          actions.push(`Could not create "${m.need}" for scene ${i + 1}: ${done?.error ?? done?.stop?.message ?? "timed out"}`);
          return null;
        };
        // Background: a good library match wins, otherwise the theme background stays.
        if (shot.background) { const a = await use(match(shot.background, "background", library, input.theme)); if (a) s.background = { asset: a.base, params: { ...defaultParams(a.base), ...a.params }, locked: true, library: { id: a.id, version: a.version } }; }
        const usedObj: string[] = [];
        const objs: { need: string; a: LibraryAsset | null }[] = [];
        for (const o of shot.objects) { const m = match(o, "object", library, input.theme, usedObj); if (m.assetId) usedObj.push(m.assetId); const a = await use(m); if (a) { usedObj.push(a.id); objs.push({ need: o, a }); } }
        const pos = layoutObjects(objs.length);
        objs.forEach((x, k) => { s.objects.push(makeObject(x.a!.base, x.a!.name, { id: uid("obj"), params: { ...defaultParams(x.a!.base), ...x.a!.params }, space: getAssetDef(x.a!.base)?.space === "screen" ? "screen" : "world", library: { id: x.a!.id, version: x.a!.version }, transform: { position: pos[k]!, rotation: [0, 0, 0], scale: [objs.length > 2 ? 0.6 : 1, objs.length > 2 ? 0.6 : 1, objs.length > 2 ? 0.6 : 1] } })); });
        if (shot.particles) { const a = await use(match(shot.particles, "particles", library, input.theme)); if (a) s.particles = { enabled: true, asset: a.base, params: { ...defaultParams(a.base), ...a.params } }; }
        if (shot.camera) { const a = await use(match(shot.camera, "camera", library, input.theme)); if (a) s.camera.motion = { asset: a.base, params: { ...defaultParams(a.base), ...a.params, start: 0, duration: s.duration }, library: { id: a.id, version: a.version } }; }
        if (shot.titleText) s.objects.push(makeObject("text", "Title", { id: uid("obj"), space: "screen", params: { ...defaultParams("text"), text: shot.titleText, color: input.theme.palette.text, size: input.theme.title.size, bold: input.theme.title.bold, letterSpacing: input.theme.title.letterSpacing, fadeIn: input.theme.title.fadeIn, fadeOut: 0.4 }, transform: { position: [0, objs.length ? -380 : 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } }));
        // Technical check in the headless sandbox.
        let detail = used.length ? `uses ${used.join(", ")}` : "theme only";
        if (sandbox) {
          const chk = await sandbox.checkScene(s).catch((e: Error) => ({ ok: false, problems: [`check failed: ${e.message}`], thumbnail: "" }));
          if (!chk.ok) { detail += ` · ⚠ ${chk.problems.join("; ")}`; actions.push(`Scene ${i + 1}: ${chk.problems.join("; ")}`); }
        }
        step.detail = detail;
        step.state = "done";
        built.push(s);
      }
      if (input.replace) { st.scenes = {}; st.project.scenes = []; }
      for (const s of built) { st.scenes[s.id] = s; st.project.scenes.push(s.id); }
      actions.unshift(`${input.replace ? "Built" : "Added"} ${built.length} scene${built.length === 1 ? "" : "s"} (${built.reduce((a, s) => a + s.duration, 0).toFixed(1)} s) with the "${input.theme.name}" theme`);
      job.result = { reply: "Scenes built", actions, jobs, state: st };
      job.status = "done";
    } catch (e) {
      if (e instanceof Cancelled) { job.status = "cancelled"; job.error = "Stopped by you"; } else { job.status = "error"; job.error = (e as Error).message; }
      logJob(job, { kind: "error", label: "build", content: job.error ?? "" });
      for (const s of job.steps) if (s.state === "running") s.state = "error";
    } finally {
      await sandbox?.close().catch(() => undefined);
      job.finishedAt = Date.now();
    }
  })();
  return job;
}

export const parsePlan = (raw: unknown) => PlanSchema.parse(raw ?? {});
