import type { FastifyInstance, FastifyReply } from "fastify";
import { AiModelInputSchema, AiRunSchema, AiSettingsSchema, PROVIDERS, PROVIDER_INFO, type AiSettings } from "@pms/shared";
import { listProviderModels, ollamaModels, ollamaPull } from "../ai/providers";
import { benchmarkModel, runTask, testModel } from "../ai/router";
import { getJob, startCreateAsset } from "../ai/agents";
import { cancelJob, readJobLog } from "../ai/jobs";
import { editScenePart } from "../ai/sceneEdit";
import { startAgent } from "../ai/chatAgent";
import { dryRun, startBuild, startPlanShots } from "../ai/pipeline";
import { BUILTIN_THEMES, PlanSchema, ProjectStateSchema, SceneDocSchema, ThemeSchema } from "@pms/shared";
import {
  copyModelKey, createModel, deleteModel, getModel, getModelKey, getSettings, listModels, saveSettings, setModelKey, updateModel, usageRows, usageSummary,
} from "../ai/store";

/** Model router API: registry, write-only keys, settings, test/benchmark, runs and usage. Keys never appear in responses. */
export async function aiRoutes(app: FastifyInstance) {
  const fail = (reply: FastifyReply, e: unknown) => reply.code(/database/i.test((e as Error).message) ? 503 : 400).send({ error: (e as Error).message });
  const issues = (e: { issues: { path: (string | number)[]; message: string }[] }) => e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");

  app.get("/api/ai/models", async (_req, reply) => { try { return await listModels(); } catch (e) { return fail(reply, e); } });

  app.post("/api/ai/models", async (req, reply) => {
    const p = AiModelInputSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: issues(p.error) });
    try { return await createModel(p.data); } catch (e) { return fail(reply, e); }
  });

  app.put<{ Params: { id: string } }>("/api/ai/models/:id", async (req, reply) => {
    const p = AiModelInputSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: issues(p.error) });
    try { return await updateModel(req.params.id, p.data); } catch (e) { return fail(reply, e); }
  });

  app.delete<{ Params: { id: string } }>("/api/ai/models/:id", async (req, reply) => {
    try { await deleteModel(req.params.id); return { ok: true }; } catch (e) { return fail(reply, e); }
  });

  /** Write-only API key (stored encrypted; "" removes it). */
  app.put<{ Params: { id: string }; Body: { apiKey?: unknown; fromModel?: unknown } }>("/api/ai/models/:id/key", async (req, reply) => {
    if (typeof req.body?.fromModel === "string" && req.body.fromModel) {
      try { return { ok: true, hasKey: await copyModelKey(req.body.fromModel, req.params.id) }; } catch (e) { return fail(reply, e); }
    }
    if (typeof req.body?.apiKey !== "string" || req.body.apiKey.length > 500) return reply.code(400).send({ error: "apiKey must be a string" });
    try {
      if (!(await getModel(req.params.id))) return reply.code(404).send({ error: "Model not found" });
      await setModelKey(req.params.id, req.body.apiKey);
      return { ok: true, hasKey: !!req.body.apiKey.trim() };
    } catch (e) { return fail(reply, e); }
  });

  app.post<{ Params: { id: string } }>("/api/ai/models/:id/test", async (req, reply) => {
    try { return await testModel(req.params.id); } catch (e) { return fail(reply, e); }
  });
  app.post<{ Params: { id: string } }>("/api/ai/models/:id/benchmark", async (req, reply) => {
    try { return await benchmarkModel(req.params.id); } catch (e) { return fail(reply, e); }
  });

  /** Auto-detect models installed in Ollama, and pull new ones. */
  /**
   * "Fetch models": the list a provider offers for this base URL + key. The key is used for this one
   * request (or the saved key of an existing model via fromModel) and is not stored or returned.
   */
  app.post<{ Body: { provider?: unknown; baseUrl?: unknown; apiKey?: unknown; fromModel?: unknown } }>("/api/ai/provider-models", async (req, reply) => {
    const b = req.body ?? {};
    const provider = typeof b.provider === "string" ? b.provider : "";
    const baseUrl = typeof b.baseUrl === "string" ? b.baseUrl.trim() : "";
    if (!PROVIDERS.includes(provider as never) || provider === "claude-cli") return reply.code(400).send({ error: "This type can't list models" });
    if (!/^https?:\/\/[^\s]+$/i.test(baseUrl)) return reply.code(400).send({ error: "Enter a base URL starting with http:// or https://" });
    let key = typeof b.apiKey === "string" && b.apiKey.trim() ? b.apiKey.trim().slice(0, 500) : null;
    try {
      if (!key && typeof b.fromModel === "string" && b.fromModel) key = await getModelKey(b.fromModel);
      return { models: await listProviderModels(provider, baseUrl, key) };
    } catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
  });

  app.get<{ Querystring: { baseUrl?: string } }>("/api/ai/ollama/models", async (req, reply) => {
    try { return { models: await ollamaModels(req.query.baseUrl || PROVIDER_INFO.ollama.baseUrl) }; } catch (e) { return reply.code(200).send({ models: [], error: (e as Error).message }); }
  });
  app.post<{ Body: { name?: unknown; baseUrl?: unknown } }>("/api/ai/ollama/pull", async (req, reply) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (!/^[\w.:/-]{1,120}$/.test(name)) return reply.code(400).send({ error: "Invalid model name" });
    try { await ollamaPull(typeof req.body?.baseUrl === "string" && req.body.baseUrl ? req.body.baseUrl : PROVIDER_INFO.ollama.baseUrl, name); return { ok: true }; }
    catch (e) { return fail(reply, e); }
  });

  app.get("/api/ai/settings", async (_req, reply) => { try { return await getSettings(); } catch (e) { return fail(reply, e); } });
  app.put("/api/ai/settings", async (req, reply) => {
    const p = AiSettingsSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: issues(p.error) });
    try { return await saveSettings(p.data as AiSettings); } catch (e) { return fail(reply, e); }
  });

  /** Run one task through the router. A stop (limit, offline, budget…) is a normal 200 reply with ok:false. */
  app.post("/api/ai/run", async (req, reply) => {
    const p = AiRunSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: issues(p.error) });
    try { return await runTask(p.data); } catch (e) { return fail(reply, e); }
  });

  /**
   * v0.5 agents: create a code asset from a request (or change one: baseAssetId = Instruct AI).
   * Returns a job at once; poll /api/ai/jobs/:id for progress. A model stop ends the job as "stopped".
   */
  app.post<{ Body: { request?: unknown; baseAssetId?: unknown; overrides?: { master?: unknown; creative?: unknown }; approved?: unknown; projectId?: unknown } }>("/api/ai/create-asset", async (req, reply) => {
    const b = req.body ?? {};
    const request = typeof b.request === "string" ? b.request.trim() : "";
    if (request.length < 3 || request.length > 4000) return reply.code(400).send({ error: "Describe the asset (3–4000 characters)" });
    const str = (v: unknown) => (typeof v === "string" && /^[a-z0-9-]{1,80}$/.test(v) ? v : undefined);
    return startCreateAsset({
      request, baseAssetId: str(b.baseAssetId), approved: b.approved === true, projectId: str(b.projectId),
      overrides: { master: str(b.overrides?.master), creative: str(b.overrides?.creative) },
    });
  });
  /** v0.6 chat agent: tools for scenes and assets; returns a job (poll /api/ai/jobs/:id); result.state is applied by the app. */
  app.post<{ Body: { state?: unknown; history?: unknown; message?: unknown; focus?: unknown; projectId?: unknown; themeTags?: unknown } }>("/api/ai/agent", async (req, reply) => {
    const b = req.body ?? {};
    const message = typeof b.message === "string" ? b.message.trim() : "";
    if (message.length < 1 || message.length > 4000) return reply.code(400).send({ error: "Write a message (up to 4000 characters)" });
    const st = ProjectStateSchema.safeParse(b.state);
    if (!st.success) return reply.code(400).send({ error: "Invalid project" });
    const history = Array.isArray(b.history) ? b.history.filter((m): m is { role: "user" | "assistant"; content: string } =>
      !!m && typeof m === "object" && ((m as { role?: unknown }).role === "user" || (m as { role?: unknown }).role === "assistant") && typeof (m as { content?: unknown }).content === "string").slice(-20)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) })) : [];
    const f = (b.focus ?? {}) as Record<string, unknown>;
    const focus = { kind: (["scene", "object", "camera", "layer"].includes(String(f.kind)) ? f.kind : "none") as "none", sceneId: typeof f.sceneId === "string" ? f.sceneId : undefined,
      objectId: typeof f.objectId === "string" ? f.objectId : undefined, layer: typeof f.layer === "string" ? f.layer : undefined, label: typeof f.label === "string" ? f.label.slice(0, 80) : undefined };
    const themeTags = Array.isArray(b.themeTags) ? b.themeTags.filter((x): x is string => typeof x === "string").slice(0, 20) : undefined;
    return startAgent({ projectId: typeof b.projectId === "string" ? b.projectId : undefined, state: st.data as never, history, message, focus, themeTags });
  });
  // ---- v0.6 pipeline: script → shots → dry run → build ----
  const planAndTheme = (b: { plan?: unknown; theme?: unknown }) => {
    const plan = PlanSchema.safeParse(b.plan ?? {});
    if (!plan.success) throw new Error(`Invalid plan: ${plan.error.issues[0]?.message}`);
    const theme = b.theme ? ThemeSchema.safeParse(b.theme) : null;
    if (theme && !theme.success) throw new Error(`Invalid theme: ${theme.error.issues[0]?.message}`);
    return { plan: plan.data, theme: theme?.data ?? BUILTIN_THEMES.find((t) => t.id === plan.data.themeId) ?? BUILTIN_THEMES[0]! };
  };
  app.post<{ Body: { plan?: unknown; theme?: unknown; projectId?: unknown } }>("/api/ai/plan-shots", async (req, reply) => {
    try {
      const { plan, theme } = planAndTheme(req.body ?? {});
      if (plan.script.trim().length < 20) return reply.code(400).send({ error: "Write or paste the script first (at least a few sentences)" });
      return startPlanShots({ projectId: typeof req.body?.projectId === "string" ? req.body.projectId : undefined, plan, theme });
    } catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
  });
  app.post<{ Body: { plan?: unknown; theme?: unknown } }>("/api/ai/dry-run", async (req, reply) => {
    try { const { plan, theme } = planAndTheme(req.body ?? {}); return await dryRun(plan, theme); } catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
  });
  app.post<{ Body: { plan?: unknown; theme?: unknown; state?: unknown; replace?: unknown; projectId?: unknown } }>("/api/ai/build", async (req, reply) => {
    try {
      const { plan, theme } = planAndTheme(req.body ?? {});
      if (!plan.shots.length) return reply.code(400).send({ error: "Plan the shots first" });
      const st = ProjectStateSchema.safeParse(req.body?.state);
      if (!st.success) return reply.code(400).send({ error: "Invalid project" });
      return startBuild({ projectId: typeof req.body?.projectId === "string" ? req.body.projectId : undefined, state: st.data as never, plan, theme, replace: req.body?.replace === true });
    } catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
  });

  /** Stop an AI job (and the jobs it started). Changes already made by the chat agent are kept. */
  app.post<{ Params: { id: string } }>("/api/ai/jobs/:id/cancel", async (req, reply) => (cancelJob(req.params.id) ? { ok: true } : reply.code(404).send({ error: "Job not found" })));
  /** Full log of an AI job (prompts sent, raw replies, tools, results). */
  app.get<{ Params: { id: string } }>("/api/ai/jobs/:id/log", async (req) => ({ log: await readJobLog(req.params.id) }));
  app.get<{ Params: { id: string } }>("/api/ai/jobs/:id", async (req, reply) => getJob(req.params.id) ?? reply.code(404).send({ error: "Job not found (the server may have restarted)" }));

  /** v0.5: edit ONE part of a scene by prompt. Returns the new part for the app to apply (undoable), or a stop. */
  app.post<{ Body: { instruction?: unknown; scene?: unknown; allowedAssets?: unknown; overrides?: { master?: unknown }; approved?: unknown; projectId?: unknown } }>("/api/ai/edit-scene", async (req, reply) => {
    const b = req.body ?? {};
    const instruction = typeof b.instruction === "string" ? b.instruction.trim() : "";
    if (instruction.length < 2 || instruction.length > 2000) return reply.code(400).send({ error: "Say what to change (2–2000 characters)" });
    const scene = SceneDocSchema.safeParse(b.scene);
    if (!scene.success) return reply.code(400).send({ error: "Invalid scene" });
    const allowed = Array.isArray(b.allowedAssets) ? b.allowedAssets.filter((x): x is string => typeof x === "string").slice(0, 500) : [];
    const str = (v: unknown) => (typeof v === "string" && /^[a-z0-9-]{1,80}$/.test(v) ? v : undefined);
    return editScenePart({ instruction, scene: scene.data as never, allowedAssets: allowed, overrides: { master: str(b.overrides?.master) }, approved: b.approved === true, projectId: str(b.projectId) });
  });

  app.get("/api/ai/usage/summary", async (_req, reply) => { try { return await usageSummary(); } catch (e) { return fail(reply, e); } });
  app.get<{ Querystring: { limit?: string } }>("/api/ai/usage", async (req, reply) => {
    try { return await usageRows(Number(req.query.limit) || 100); } catch (e) { return fail(reply, e); }
  });
  app.get("/api/ai/usage.csv", async (_req, reply) => {
    try {
      const rows = await usageRows(5000);
      const esc = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const head = ["id", "time", "project", "task", "provider", "model_id", "model", "input", "output", "cached", "cost_usd", "billed", "latency_ms", "status", "error"];
      const lines = rows.map((r) => [r.id, r.createdAt, r.projectId, r.task, r.provider, r.modelId, r.model, r.input, r.output, r.cached, r.costUsd.toFixed(6), r.billed, r.latencyMs, r.status, r.error].map(esc).join(","));
      return reply.header("content-type", "text/csv; charset=utf-8").header("content-disposition", 'attachment; filename="ai-usage.csv"').send([head.join(","), ...lines].join("\n"));
    } catch (e) { return fail(reply, e); }
  });
}
