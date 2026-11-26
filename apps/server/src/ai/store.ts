import {
  AI_TASKS, DEFAULT_AI_SETTINGS, PROVIDER_INFO, type AiModel, type AiModelInput, type AiSettings, type AiUsageRow, type AiUsageSummary,
  type Benchmark, type ModelStatus, type UsageTotals,
} from "@pms/shared";
import { getPool } from "../db";
import { decrypt, encrypt } from "./secrets";

/** Model registry, settings and the AI call log (PostgreSQL). */
function pool() {
  const p = getPool();
  if (!p) throw new Error("The database is not configured (AI settings and usage need it)");
  return p;
}

interface Row {
  id: string; name: string; provider: string; model_id: string; base_url: string; price_in: string; price_out: string;
  rpm: number | null; rpd: number | null; private: boolean; enabled: boolean; caps: Partial<AiModel["caps"]>; status: ModelStatus; bench: Benchmark | null; has_key: boolean;
}
const toModel = (r: Row): AiModel => ({
  id: r.id, name: r.name, provider: r.provider as AiModel["provider"], modelId: r.model_id, baseUrl: r.base_url, hasKey: r.has_key,
  priceIn: Number(r.price_in), priceOut: Number(r.price_out), rpm: r.rpm, rpd: r.rpd, private: r.private, enabled: r.enabled,
  caps: { vision: false, tools: false, context: 32768, ...r.caps }, status: r.status ?? { state: "unknown" }, bench: r.bench,
});
const SELECT = "select m.*, exists (select 1 from ai_secrets s where s.model_id = m.id) as has_key from ai_models m";

/** Starting setup (SPEC §6.4): Qwen 3 8B local ⇄ Gemini Flash cloud as Master, Claude Opus via subscription as Creative. */
const STARTERS: (AiModelInput & { id: string })[] = [
  { id: "qwen3-8b", name: "Qwen 3 8B", provider: "ollama", modelId: "qwen3:8b", baseUrl: PROVIDER_INFO.ollama.baseUrl, priceIn: 0, priceOut: 0, rpm: null, rpd: null, private: true, enabled: true, caps: { vision: false, tools: true, context: 32768 } },
  { id: "gemini-flash", name: "Gemini Flash", provider: "gemini", modelId: "gemini-flash-latest", baseUrl: PROVIDER_INFO.gemini.baseUrl, priceIn: 0, priceOut: 0, rpm: 10, rpd: 250, private: false, enabled: true, caps: { vision: true, tools: true, context: 1_000_000 } },
  { id: "claude-opus", name: "Claude Opus", provider: "claude-cli", modelId: "opus", baseUrl: "", priceIn: 0, priceOut: 0, rpm: null, rpd: null, private: true, enabled: true, caps: { vision: true, tools: true, context: 200_000 } },
];

export async function seedModels() {
  const p = getPool();
  if (!p) return 0;
  let n = 0;
  for (const m of STARTERS) {
    const r = await p.query(
      `insert into ai_models (id, name, provider, model_id, base_url, price_in, price_out, rpm, rpd, private, enabled, caps)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict (id) do nothing`,
      [m.id, m.name, m.provider, m.modelId, m.baseUrl, m.priceIn, m.priceOut, m.rpm, m.rpd, m.private, m.enabled, JSON.stringify(m.caps)],
    );
    n += r.rowCount ?? 0;
  }
  return n;
}

export async function listModels(): Promise<AiModel[]> {
  return (await pool().query<Row>(`${SELECT} order by m.created_at, m.name`)).rows.map(toModel);
}

export async function getModel(id: string): Promise<AiModel | null> {
  const r = await pool().query<Row>(`${SELECT} where m.id = $1`, [id]);
  return r.rows[0] ? toModel(r.rows[0]) : null;
}

export async function createModel(m: AiModelInput): Promise<AiModel> {
  const slug = m.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "model";
  const id = `${slug}-${Date.now().toString(36)}`;
  await pool().query(
    `insert into ai_models (id, name, provider, model_id, base_url, price_in, price_out, rpm, rpd, private, enabled, caps)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [id, m.name, m.provider, m.modelId, m.baseUrl || PROVIDER_INFO[m.provider].baseUrl, m.priceIn, m.priceOut, m.rpm, m.rpd, m.private, m.enabled, JSON.stringify(m.caps)],
  );
  return (await getModel(id))!;
}

export async function updateModel(id: string, m: AiModelInput): Promise<AiModel> {
  const r = await pool().query(
    `update ai_models set name=$2, provider=$3, model_id=$4, base_url=$5, price_in=$6, price_out=$7, rpm=$8, rpd=$9, private=$10,
       enabled=$11, caps=$12, status='{"state":"unknown"}', updated_at=now() where id=$1`,
    [id, m.name, m.provider, m.modelId, m.baseUrl || PROVIDER_INFO[m.provider].baseUrl, m.priceIn, m.priceOut, m.rpm, m.rpd, m.private, m.enabled, JSON.stringify(m.caps)],
  );
  if (!r.rowCount) throw new Error("Model not found");
  return (await getModel(id))!;
}

export async function deleteModel(id: string) {
  const s = await getSettings();
  if ([s.masterLocal, s.masterCloud, s.creative].includes(id)) throw new Error("This model is the Master or Creative model. Choose another one first.");
  await pool().query("delete from ai_models where id = $1", [id]);
}

export async function setModelStatus(id: string, status: ModelStatus) {
  await pool().query("update ai_models set status = $2 where id = $1", [id, JSON.stringify(status)]);
}
export async function setModelBench(id: string, bench: Benchmark) {
  await pool().query("update ai_models set bench = $2 where id = $1", [id, JSON.stringify(bench)]);
}

/** Write-only: the key is stored encrypted; an empty string removes it. */
export async function setModelKey(id: string, apiKey: string) {
  if (!apiKey.trim()) { await pool().query("delete from ai_secrets where model_id = $1", [id]); return; }
  const e = encrypt(apiKey.trim());
  await pool().query(
    `insert into ai_secrets (model_id, ciphertext, iv, tag) values ($1,$2,$3,$4)
     on conflict (model_id) do update set ciphertext=excluded.ciphertext, iv=excluded.iv, tag=excluded.tag, updated_at=now()`,
    [id, e.ciphertext, e.iv, e.tag],
  );
}
/** Copy the saved (encrypted) key of one model to another, e.g. several models of the same provider. */
export async function copyModelKey(from: string, to: string): Promise<boolean> {
  const r = await pool().query(
    `insert into ai_secrets (model_id, ciphertext, iv, tag) select $2, ciphertext, iv, tag from ai_secrets where model_id = $1
     on conflict (model_id) do update set ciphertext=excluded.ciphertext, iv=excluded.iv, tag=excluded.tag, updated_at=now()`, [from, to]);
  return (r.rowCount ?? 0) > 0;
}

export async function getModelKey(id: string): Promise<string | null> {
  const r = await pool().query<{ ciphertext: string; iv: string; tag: string }>("select ciphertext, iv, tag from ai_secrets where model_id = $1", [id]);
  return r.rows[0] ? decrypt(r.rows[0]) : null;
}

export async function getSettings(): Promise<AiSettings> {
  const r = await pool().query<{ value: Partial<AiSettings> }>("select value from ai_settings where key = 'router'");
  const v = r.rows[0]?.value ?? {};
  const routing = { ...DEFAULT_AI_SETTINGS.routing, ...(v.routing ?? {}) };
  for (const t of AI_TASKS) routing[t.id] ??= DEFAULT_AI_SETTINGS.routing[t.id];
  return { ...DEFAULT_AI_SETTINGS, ...v, routing, budgets: { ...DEFAULT_AI_SETTINGS.budgets, ...(v.budgets ?? {}) } };
}
export async function saveSettings(s: AiSettings): Promise<AiSettings> {
  await pool().query(
    `insert into ai_settings (key, value) values ('router', $1) on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [JSON.stringify(s)],
  );
  return getSettings();
}

export interface UsageInsert {
  projectId?: string; sceneId?: string; agent: string; task: string; provider: string; modelId: string; model: string;
  input: number; output: number; cached: number; costUsd: number; billed: boolean; latencyMs: number; status: "ok" | "error" | "stopped"; error?: string;
}
export async function logUsage(u: UsageInsert) {
  await pool().query(
    `insert into ai_usage (project_id, scene_id, agent, task, provider, model_id, model, input_tokens, output_tokens, cached_tokens, cost_usd, billed, latency_ms, status, error)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [u.projectId ?? null, u.sceneId ?? null, u.agent, u.task, u.provider, u.modelId, u.model, u.input, u.output, u.cached, u.costUsd, u.billed, u.latencyMs, u.status, u.error?.slice(0, 1000) ?? null],
  );
}

/** Calls of a model in the last `seconds` (for free-tier rpm / rpd limits). */
export async function recentCalls(modelId: string, seconds: number): Promise<number> {
  const r = await pool().query<{ n: string }>(
    "select count(*) n from ai_usage where model_id = $1 and status <> 'stopped' and created_at > now() - make_interval(secs => $2)", [modelId, seconds]);
  return Number(r.rows[0]?.n ?? 0);
}

/** Money actually spent (billed calls) since local midnight / the 1st of the month. */
export async function spent(): Promise<{ today: number; month: number }> {
  const r = await pool().query<{ today_usd: string; month_usd: string }>(
    `select coalesce(sum(cost_usd) filter (where created_at >= date_trunc('day', now())), 0) as today_usd,
            coalesce(sum(cost_usd) filter (where created_at >= date_trunc('month', now())), 0) as month_usd
     from ai_usage where billed`);
  return { today: Number(r.rows[0]?.today_usd ?? 0), month: Number(r.rows[0]?.month_usd ?? 0) };
}

const TOT = `count(*) calls, coalesce(sum(input_tokens),0) input, coalesce(sum(output_tokens),0) output, coalesce(sum(cached_tokens),0) cached,
  coalesce(sum(cost_usd) filter (where billed),0) cost, coalesce(sum(cost_usd),0) equiv`;
const totals = (r: Record<string, string> | undefined): UsageTotals => ({
  calls: Number(r?.calls ?? 0), input: Number(r?.input ?? 0), output: Number(r?.output ?? 0), cached: Number(r?.cached ?? 0),
  costUsd: Number(r?.cost ?? 0), equivUsd: Number(r?.equiv ?? 0),
});

export async function usageSummary(): Promise<AiUsageSummary> {
  const p = pool();
  const period = async (since: string) => totals((await p.query(`select ${TOT} from ai_usage where status <> 'stopped' ${since}`)).rows[0]);
  const group = async (col: string) => (await p.query(`select ${col} as key, ${TOT} from ai_usage where status <> 'stopped' group by 1 order by equiv desc, calls desc limit 20`))
    .rows.map((r) => ({ key: String(r.key ?? "(none)"), ...totals(r) }));
  const daily = (await p.query(
    `select to_char(d, 'YYYY-MM-DD') as day, coalesce(sum(u.cost_usd),0) cost, coalesce(sum(u.input_tokens + u.output_tokens),0) tokens, count(u.id) calls
     from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d
     left join ai_usage u on date_trunc('day', u.created_at) = d and u.status <> 'stopped' group by d order by d`)).rows
    .map((r) => ({ day: r.day as string, costUsd: Number(r.cost), tokens: Number(r.tokens), calls: Number(r.calls) }));
  return {
    today: await period("and created_at >= date_trunc('day', now())"),
    week: await period("and created_at >= now() - interval '7 days'"),
    month: await period("and created_at >= date_trunc('month', now())"),
    all: await period(""),
    byModel: await group("model_id"), byTask: await group("task"), byProject: await group("project_id"),
    daily, budgets: (await getSettings()).budgets,
  };
}

interface UsageDbRow {
  id: string; created_at: Date; project_id: string | null; task: string; provider: string; model_id: string; model: string; input_tokens: number;
  output_tokens: number; cached_tokens: number; cost_usd: string; billed: boolean; latency_ms: number; status: AiUsageRow["status"]; error: string | null;
}
export async function usageRows(limit = 100): Promise<AiUsageRow[]> {
  const r = await pool().query<UsageDbRow>("select * from ai_usage order by id desc limit $1", [Math.min(Math.max(1, limit), 5000)]);
  return r.rows.map((x) => ({
    id: Number(x.id), createdAt: x.created_at.toISOString(), projectId: x.project_id, task: x.task, provider: x.provider, modelId: x.model_id, model: x.model,
    input: x.input_tokens, output: x.output_tokens, cached: x.cached_tokens, costUsd: Number(x.cost_usd), billed: x.billed, latencyMs: x.latency_ms, status: x.status, error: x.error,
  }));
}
