import type { AiModel, AiRunRequest, AiRunResult, AiSettings, AiStop, AiTaskId, Benchmark, StopReason } from "@pms/shared";
import { callProvider, ProviderError, type ChatRequest, type ChatResult } from "./providers";
import { getModel, getModelKey, getSettings, listModels, logUsage, recentCalls, setModelBench, setModelStatus, spent } from "./store";

/**
 * Model router (SPEC §6.3–6.4). Every task has a routing slot (Master / Creative / a model).
 * Before a call: approval gate, free-tier limits and budgets. On any failure it STOPS AND ASKS
 * (never switches by itself) and suggests an alternative for "Switch & continue".
 * Every call, successful or not, is written to the usage log.
 */
export function resolveModelId(s: AiSettings, task: AiTaskId, override?: string): string {
  if (override) return override;
  const slot = s.routing[task]?.primary ?? "master";
  if (slot === "master") return s.master === "local" ? s.masterLocal : s.masterCloud;
  if (slot === "creative") return s.creative;
  return slot;
}

const isBilled = (m: AiModel) => m.provider !== "claude-cli" && m.priceIn + m.priceOut > 0;
const cost = (m: AiModel, r: ChatResult) => (isBilled(m) || r.costUsd === undefined ? (r.input * m.priceIn + r.output * m.priceOut) / 1e6 : r.costUsd);

async function alternative(s: AiSettings, task: AiTaskId, m: AiModel): Promise<AiStop["alternative"]> {
  const pick = async (id: string | null | undefined, master?: "local" | "cloud") => {
    if (!id || id === m.id) return null;
    const a = await getModel(id);
    return a && a.enabled ? { modelId: a.id, name: a.name, ...(master ? { master } : {}) } : null;
  };
  if (m.id === s.masterLocal) return pick(s.masterCloud, "cloud");
  if (m.id === s.masterCloud) return pick(s.masterLocal, "local");
  return (await pick(s.routing[task]?.fallback)) ?? (await pick(s.master === "local" ? s.masterLocal : s.masterCloud));
}

const STOP_TEXT: Record<StopReason, (name: string) => string> = {
  limit: (n) => `${n} reached its usage or rate limit.`,
  budget: () => "The AI budget is used up.",
  offline: (n) => `${n} is not running or not reachable.`,
  auth: (n) => `${n} needs a valid API key or login.`,
  approval: (n) => `This task uses ${n}. Continue?`,
  config: (n) => `${n} is not set up correctly.`,
  error: (n) => `${n} failed.`,
};

/**
 * Run one task. Normal mode: one model, stop and ask on problems. Auto-switch mode (testing): try the
 * task's model first, then every other enabled model in the auto order, until one answers.
 */
export async function runTask(req: AiRunRequest): Promise<AiRunResult> {
  const s = await getSettings();
  const first = resolveModelId(s, req.task, req.overrideModel);
  if (!s.autoSwitch) return runOnce(req, s, first);
  const models = await listModels();
  const order = [first, ...s.autoOrder, ...models.map((m) => m.id)];
  const candidates = [...new Set(order)].filter((id) => models.some((m) => m.id === id && m.enabled));
  const skipped: string[] = [];
  let last: AiRunResult | null = null;
  for (const id of candidates) {
    const r = await runOnce({ ...req, approved: req.approved }, s, id);
    if (r.ok) {
      if (!skipped.length) return r;
      const note = `Auto-switch: ${skipped.join(", ")} didn't answer, so ${r.modelName} did this.`;
      return { ...r, warning: r.warning ? `${note} ${r.warning}` : note };
    }
    last = r;
    // An approval gate (Claude) is a question for the user, not a failure: in auto mode just skip that model.
    skipped.push(`${r.stop.modelName} (${r.stop.reason})`);
  }
  if (last && !last.ok) return { ok: false, stop: { ...last.stop, message: `No model could do this. Tried: ${skipped.join(", ")}. Last: ${last.stop.message}`, alternative: null } };
  return { ok: false, stop: { reason: "config", message: "Auto-switch is on but no model is enabled (Settings → Models).", modelId: first, modelName: first, alternative: null } };
}

async function runOnce(req: AiRunRequest, s: AiSettings, id: string): Promise<AiRunResult> {
  const m = await getModel(id);
  const stop = async (reason: StopReason, detail: string, model: AiModel | null = m, logIt = true): Promise<AiRunResult> => {
    if (logIt && model) {
      await logUsage({ projectId: req.projectId, sceneId: req.sceneId, agent: "master", task: req.task, provider: model.provider, modelId: model.id, model: model.modelId,
        input: 0, output: 0, cached: 0, costUsd: 0, billed: false, latencyMs: 0, status: reason === "approval" ? "stopped" : reason === "error" || reason === "offline" || reason === "auth" || reason === "config" ? "error" : "stopped", error: detail });
    }
    return { ok: false, stop: { reason, message: `${STOP_TEXT[reason](model?.name ?? id)} ${detail}`.trim(), modelId: model?.id ?? id, modelName: model?.name ?? id,
      alternative: model && reason !== "approval" ? await alternative(s, req.task, model) : null } };
  };
  if (!m) return stop("config", `No model "${id}" in Settings → Models.`, null, false);
  if (!m.enabled) return stop("config", "It is turned off in Settings → Models.");
  if (m.provider === "claude-cli" && s.askBeforeClaude && !req.approved) return stop("approval", "", m, false);
  if (m.rpm && (await recentCalls(m.id, 60)) >= m.rpm) return stop("limit", `Limit: ${m.rpm} requests per minute.`);
  if (m.rpd && (await recentCalls(m.id, 86_400)) >= m.rpd) return stop("limit", `Limit: ${m.rpd} requests per day.`);
  const money = await spent();
  if (isBilled(m)) {
    if (s.budgets.dailyUsd !== null && money.today >= s.budgets.dailyUsd) return stop("budget", `Today: $${money.today.toFixed(4)} of $${s.budgets.dailyUsd}.`);
    if (s.budgets.monthlyUsd !== null && money.month >= s.budgets.monthlyUsd) return stop("budget", `This month: $${money.month.toFixed(4)} of $${s.budgets.monthlyUsd}.`);
  }

  const chat: ChatRequest = { system: req.system, messages: req.messages, json: req.json, maxTokens: req.maxTokens };
  const t0 = Date.now();
  let r: ChatResult;
  try {
    r = await callProvider(m, chat, await getModelKey(m.id));
  } catch (e) {
    const kind = e instanceof ProviderError ? e.kind : "error";
    const msg = (e as Error).message;
    await logUsage({ projectId: req.projectId, sceneId: req.sceneId, agent: "master", task: req.task, provider: m.provider, modelId: m.id, model: m.modelId,
      input: 0, output: 0, cached: 0, costUsd: 0, billed: false, latencyMs: Date.now() - t0, status: "error", error: msg });
    return stop(kind === "config" ? "config" : kind, msg, m, false);
  }
  const latencyMs = Date.now() - t0;
  const usd = cost(m, r);
  const billed = isBilled(m);
  await logUsage({ projectId: req.projectId, sceneId: req.sceneId, agent: "master", task: req.task, provider: m.provider, modelId: m.id, model: m.modelId,
    input: r.input, output: r.output, cached: r.cached, costUsd: usd, billed, latencyMs, status: "ok" });
  let warning: string | undefined;
  const b = s.budgets;
  if (billed && b.dailyUsd && money.today + usd >= b.warnAt * b.dailyUsd) warning = `AI spend today is $${(money.today + usd).toFixed(4)} of the $${b.dailyUsd} daily budget.`;
  else if (billed && b.monthlyUsd && money.month + usd >= b.warnAt * b.monthlyUsd) warning = `AI spend this month is $${(money.month + usd).toFixed(4)} of the $${b.monthlyUsd} monthly budget.`;
  return { ok: true, text: r.text, modelId: m.id, modelName: m.name, usage: { input: r.input, output: r.output, cached: r.cached, costUsd: usd, billed }, latencyMs, ...(warning ? { warning } : {}) };
}

/** Direct call for Test / Benchmark (logged as task "test" / "benchmark"; limits not applied). */
async function direct(m: AiModel, task: string, chat: ChatRequest) {
  const t0 = Date.now();
  try {
    const r = await callProvider(m, chat, await getModelKey(m.id));
    const ms = Date.now() - t0;
    await logUsage({ agent: "settings", task, provider: m.provider, modelId: m.id, model: m.modelId, input: r.input, output: r.output, cached: r.cached,
      costUsd: cost(m, r), billed: isBilled(m), latencyMs: ms, status: "ok" });
    return { r, ms };
  } catch (e) {
    await logUsage({ agent: "settings", task, provider: m.provider, modelId: m.id, model: m.modelId, input: 0, output: 0, cached: 0, costUsd: 0, billed: false,
      latencyMs: Date.now() - t0, status: "error", error: (e as Error).message });
    throw e;
  }
}

export async function testModel(id: string) {
  const m = await getModel(id);
  if (!m) throw new Error("Model not found");
  try {
    const { r, ms } = await direct(m, "test", { messages: [{ role: "user", content: "Reply with exactly: OK" }], maxTokens: m.provider === "claude-cli" ? undefined : 20, timeoutMs: m.provider === "ollama" || m.provider === "lmstudio" ? 120_000 : 30_000 });
    const status = { state: "ok" as const, message: `Answered "${r.text.trim().slice(0, 40)}" in ${(ms / 1000).toFixed(1)} s · ${r.input}+${r.output} tokens`, testedAt: new Date().toISOString() };
    await setModelStatus(id, status);
    return status;
  } catch (e) {
    const status = { state: "error" as const, message: (e as Error).message.slice(0, 400), testedAt: new Date().toISOString() };
    await setModelStatus(id, status);
    return status;
  }
}

const BENCH: { name: string; json: boolean; chat: ChatRequest }[] = [
  { name: "Tag an asset", json: true, chat: { json: true, maxTokens: 300, system: "You catalogue motion-graphics assets. Reply with JSON only.",
    messages: [{ role: "user", content: 'Asset: "Procedural Earth with oceans, clouds and night lights". Return {"name": string, "category": string, "tags": string[] (5 tags)}.' }] } },
  { name: "Refine a prompt", json: false, chat: { maxTokens: 300, messages: [{ role: "user", content: "Rewrite as one precise instruction for a motion designer (max 60 words): make the intro cooler with space stuff" }] } },
  { name: "Plan 5 shots", json: true, chat: { json: true, maxTokens: 600, system: "You plan explainer videos. Reply with JSON only.",
    messages: [{ role: "user", content: 'Script: "The Moon slowly drifts away from Earth, about 3.8 cm each year." Return {"shots": [{"n": number, "seconds": number, "visual": string, "camera": string}]} with exactly 5 shots.' }] } },
];

export async function benchmarkModel(id: string): Promise<Benchmark> {
  const m = await getModel(id);
  if (!m) throw new Error("Model not found");
  const tasks: Benchmark["tasks"] = [];
  for (const b of BENCH) {
    const { r, ms } = await direct(m, "benchmark", b.chat);
    let jsonOk: boolean | null = null;
    if (b.json) { try { JSON.parse(r.text.replace(/^```(?:json)?\s*|\s*```$/g, "")); jsonOk = true; } catch { jsonOk = false; } }
    tasks.push({ name: b.name, ms, outTokens: r.output, jsonOk });
  }
  const totalMs = tasks.reduce((a, t) => a + t.ms, 0);
  const jsonTasks = tasks.filter((t) => t.jsonOk !== null);
  const bench: Benchmark = {
    at: new Date().toISOString(), tasks, avgMs: Math.round(totalMs / tasks.length),
    tokensPerSec: Math.round((tasks.reduce((a, t) => a + t.outTokens, 0) / Math.max(0.001, totalMs / 1000)) * 10) / 10,
    jsonValid: jsonTasks.length ? jsonTasks.filter((t) => t.jsonOk).length / jsonTasks.length : 1,
  };
  await setModelBench(id, bench);
  return bench;
}
