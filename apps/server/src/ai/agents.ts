import { randomUUID } from "node:crypto";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { ASSET_SDK, type AgentJob, type AiStop, type AiTaskId, type CodeAssetDraft, type LibraryAsset } from "@pms/shared";
import type { SandboxResult } from "@pms/rendering";
import { checkDraft, PipelineError, sandbox, storeTested } from "./assetPipeline";
import { resolveModelId } from "./router";
import { Cancelled, checkCancel, loggedTask, logJob, registerJob } from "./jobs";
import { getCodeAsset, getAsset } from "../library/store";
import { getModel, getSettings } from "./store";

/**
 * v0.5 agents (SPEC §6.1). The create-asset workflow is a LangGraph state graph:
 *   refine (Master) → create (Creative/Claude) → test (safety + sandbox) ─fail→ fix (Creative) → test …
 *                                                                        └ok──→ librarian (Master) → store
 * Runs as a background job with progress steps. Any model stop (offline, limit, budget, approval) ends
 * the job as "stopped" so the app can ask the user (Switch & continue / Wait / Cancel) and start again.
 */
export interface CreateAssetInput {
  request: string;
  /** Instruct AI: change this existing code asset instead of making a new one (result = new version). */
  baseAssetId?: string;
  overrides?: { master?: string; creative?: string };
  approved?: boolean;
  projectId?: string;
}

const MAX_ATTEMPTS = 3;
export { getJob, registerJob } from "./jobs";

class Stopped extends Error { constructor(public stop: AiStop, public role: "master" | "creative") { super(stop.message); } }

/** Every top-level JSON object in a model reply (handles ```json fences, chatter, and several objects in a row). */
export function extractAllJson(text: string): unknown[] {
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1]!);
  const body = fenced.length ? fenced.join("\n") : text;
  const out: unknown[] = [];
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { if (depth > 0) inStr = true; continue; }
    if (ch === "{") { if (depth === 0) start = i; depth++; }
    else if (ch === "}" && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) { try { out.push(JSON.parse(body.slice(start, i + 1))); } catch { /* not JSON */ } start = -1; }
    }
  }
  return out;
}

/** The first JSON object in a model reply. */
export function extractJson(text: string): unknown {
  const all = extractAllJson(text);
  if (all.length) return all[0];
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("The reply contained no JSON object");
  return JSON.parse(text.slice(a, b + 1));
}

const State = Annotation.Root({
  input: Annotation<CreateAssetInput>(),
  brief: Annotation<string>(),
  baseCode: Annotation<string | null>(),
  draft: Annotation<CodeAssetDraft | null>(),
  rawDraft: Annotation<unknown>(),
  lastError: Annotation<string | null>(),
  attempts: Annotation<number>(),
  test: Annotation<SandboxResult | null>(),
  result: Annotation<{ asset: LibraryAsset; warnings: string[] } | null>(),
});
type S = typeof State.State;

const DRAFT_FORMAT = `Reply with ONE JSON object only (no prose, no code fences):
{"name": string, "description": string (what it is and does, 1-2 sentences), "category": "object" | "background" | "particles",
 "space": "world" | "screen", "tags": string[],
 "params": [ {"key": string, "label": string, "type": "number", "min": number, "max": number, "step": number, "default": number}
           | {"key", "label", "type": "color", "default": "#rrggbb"} | {"key", "label", "type": "boolean", "default": boolean}
           | {"key", "label", "type": "select", "options": [{"value","label"}], "default": string} ],
 "code": string (the whole create function as JavaScript source)}
Expose 3-8 useful params (colours, speed, size, density…). Read them with num/str/flag so defaults also work.
ONE ELEMENT ONLY: one object, OR one background, OR one particle effect. Never combine them in one asset.`;

export function startCreateAsset(input: CreateAssetInput): AgentJob {
  const job: AgentJob = { id: randomUUID(), kind: "create-asset", status: "running", steps: [], startedAt: Date.now() };
  registerJob(job);
  logJob(job, { kind: "info", label: "request", content: `${input.baseAssetId ? `Change asset ${input.baseAssetId}: ` : ""}${input.request}` });
  const names = { master: "Master", creative: "Creative model" };
  const step = (at: string, label: string, detail?: string) => {
    checkCancel(job);
    for (const s of job.steps) if (s.state === "running") s.state = "done";
    job.steps.push({ at, label, detail, state: "running" });
  };
  const call = async (role: "master" | "creative", task: AiTaskId, system: string, user: string, json: boolean, maxTokens: number) => {
    const res = await loggedTask(job, `${role} · ${task}`, { task, system, messages: [{ role: "user", content: user }], json, maxTokens,
      overrideModel: input.overrides?.[role], approved: input.approved, projectId: input.projectId });
    if (!res.ok) throw new Stopped(res.stop, role);
    return res;
  };

  const graph = new StateGraph(State)
    .addNode("refine", async (s: S) => {
      step("refine", `${names.master} is refining the request`, "Master model");
      const base = s.baseCode ? `\nThe owner wants to CHANGE an existing asset. Describe exactly what to change and what must stay the same.` : "";
      const r = await call("master", "prompt_refine",
        `You turn a creator's rough request into a precise brief for a motion-graphics programmer who writes three.js code assets for videos. ` +
        `Write 3-6 short sentences: what it looks like, how it moves, colours, which parameters to expose, and the category (object, background or particles).${base} Reply with the brief only.`,
        s.input.request, false, 600);
      return { brief: r.text.trim() || s.input.request };
    })
    .addNode("create", async (s: S) => {
      step("create", s.baseCode ? `${names.creative} is changing the asset code` : `${names.creative} is writing the asset code`, "Creative model");
      const user = s.baseCode
        ? `Brief:\n${s.brief}\n\nOwner's instruction: ${s.input.request}\n\nCurrent asset (JSON with its code):\n${s.baseCode}\n\nReturn the complete updated asset.`
        : `Brief:\n${s.brief}\n\nOwner's words: ${s.input.request}`;
      const r = await call("creative", "asset_creation", `You write code assets for Extral Studio, a procedural motion-graphics video studio.\n\n${ASSET_SDK}\n\n${DRAFT_FORMAT}`, user, true, 16000);
      let raw: unknown = null, err: string | null = null;
      try { raw = extractJson(r.text); } catch (e) { err = `Your reply was not valid JSON: ${(e as Error).message}`; }
      return { rawDraft: raw, lastError: err, attempts: (s.attempts ?? 0) + 1 };
    })
    .addNode("check", async (s: S) => {
      if (s.lastError) return {};
      step("check", `Testing the code (attempt ${s.attempts} of ${MAX_ATTEMPTS})`, "safety check + render in the sandbox");
      try {
        const draft = checkDraft(s.rawDraft);
        const test = await sandbox(draft);
        return { draft, test, lastError: null };
      } catch (e) {
        const msg = e instanceof PipelineError ? `${e.stage}: ${e.message}` : (e as Error).message;
        job.steps[job.steps.length - 1]!.detail = msg.slice(0, 300);
        logJob(job, { kind: "error", label: "check", content: msg });
        return { lastError: msg };
      }
    })
    .addNode("fix", async (s: S) => {
      step("fix", `${names.creative} is fixing a problem`, s.lastError?.slice(0, 200));
      const r = await call("creative", "asset_creation", `You write code assets for Extral Studio.\n\n${ASSET_SDK}\n\n${DRAFT_FORMAT}`,
        `Your previous asset failed this check:\n${s.lastError}\n\nPrevious reply:\n${JSON.stringify(s.rawDraft ?? "").slice(0, 50_000)}\n\nFix it and return the complete corrected JSON.`, true, 16000);
      let raw: unknown = null, err: string | null = null;
      try { raw = extractJson(r.text); } catch (e) { err = `Your reply was not valid JSON: ${(e as Error).message}`; }
      return { rawDraft: raw, lastError: err, attempts: s.attempts + 1 };
    })
    .addNode("librarian", async (s: S) => {
      step("librarian", `Librarian (${names.master}) is writing metadata`);
      const d = s.draft!;
      try {
        const r = await call("master", "metadata_tags", "You catalogue motion-graphics assets. Reply with JSON only.",
          `Asset: ${JSON.stringify({ name: d.name, description: d.description, category: d.category, params: d.params.map((p) => p.label) })}\n` +
          `Return {"name": string (2-4 words, Title Case), "description": string (1-2 plain sentences), "tags": string[] (4-8 lowercase)}.`, true, 400);
        const m = extractJson(r.text) as { name?: unknown; description?: unknown; tags?: unknown };
        const draft: CodeAssetDraft = {
          ...d,
          name: typeof m.name === "string" && m.name.trim().length >= 2 ? m.name.trim().slice(0, 60) : d.name,
          description: typeof m.description === "string" && m.description.trim().length >= 5 ? m.description.trim().slice(0, 500) : d.description,
          tags: Array.isArray(m.tags) ? [...new Set([...m.tags.filter((t): t is string => typeof t === "string").map((t) => t.toLowerCase().slice(0, 30)), ...d.tags])].slice(0, 12) : d.tags,
        };
        return { draft };
      } catch (e) {
        if (e instanceof Stopped) throw e;
        job.steps[job.steps.length - 1]!.detail = "kept Claude's metadata";
        return {};
      }
    })
    .addNode("store", async (s: S) => {
      step("store", "Saving to Asset Review", "thumbnail + similarity check");
      let parentId: string | null = null, version: string | undefined;
      if (s.input.baseAssetId) {
        const base = await getAsset(s.input.baseAssetId);
        parentId = base.parentId ?? base.id;
        const [maj, min] = base.version.split(".").map(Number);
        version = `${maj ?? 1}.${(min ?? 0) + 1}.0`;
      }
      const result = await storeTested(s.draft!, s.test!, { prompt: s.input.request, brief: s.brief, attempts: s.attempts, parentId, version });
      return { result };
    })
    .addEdge(START, "refine")
    .addEdge("refine", "create")
    .addEdge("create", "check")
    .addConditionalEdges("check", (s: S) => (s.lastError ? (s.attempts >= MAX_ATTEMPTS ? "giveup" : "fix") : "ok"), { fix: "fix", ok: "librarian", giveup: END })
    .addEdge("fix", "check")
    .addEdge("librarian", "store")
    .addEdge("store", END)
    .compile();

  void (async () => {
    try {
      // Show which models do the work (the routing slots decide; overrides win).
      const settings = await getSettings();
      const nameOf = async (id: string) => (await getModel(id))?.name ?? id;
      names.master = await nameOf(resolveModelId(settings, "prompt_refine", input.overrides?.master));
      names.creative = await nameOf(resolveModelId(settings, "asset_creation", input.overrides?.creative));
      let baseCode: string | null = null;
      if (input.baseAssetId) {
        const c = await getCodeAsset(input.baseAssetId);
        baseCode = JSON.stringify({ ...c.def, code: c.code });
      }
      const out = (await graph.invoke({ input, baseCode, attempts: 0, draft: null, test: null, result: null, lastError: null, rawDraft: null, brief: "" }, { recursionLimit: 20 })) as S;
      for (const s of job.steps) if (s.state === "running") s.state = out.result ? "done" : "error";
      if (out.result) { job.status = "done"; job.asset = out.result.asset; job.warnings = out.result.warnings; logJob(job, { kind: "result", label: "asset", content: `${out.result.asset.name} (${out.result.asset.id}) saved to Asset Review` }); }
      else { job.status = "error"; job.error = `Gave up after ${MAX_ATTEMPTS} attempts. Last problem: ${out.lastError ?? "unknown"}`; }
    } catch (e) {
      for (const s of job.steps) if (s.state === "running") s.state = "error";
      if (e instanceof Cancelled) { job.status = "cancelled"; job.error = "Stopped by you"; }
      else if (e instanceof Stopped) { job.status = "stopped"; job.stop = { ...e.stop, role: e.role }; }
      else { job.status = "error"; job.error = (e as Error).message; }
      logJob(job, { kind: "error", label: "end", content: job.error ?? job.stop?.message ?? "stopped" });
    } finally {
      job.finishedAt = Date.now();
    }
  })();
  return job;
}
