import { z } from "zod";

/**
 * v0.4 model router: shared types. Keys never leave the server: the browser only sees `hasKey`.
 * SPEC §6.3–6.4, §9.4–9.5, §12.
 */
export const PROVIDERS = ["ollama", "lmstudio", "gemini", "openai-compatible", "claude-cli"] as const;
export type ProviderType = (typeof PROVIDERS)[number];

const PROVIDER_INFO_BASE = { gemini: "https://generativelanguage.googleapis.com/v1beta" };

export const PROVIDER_INFO: Record<ProviderType, { label: string; local: boolean; needsKey: boolean; baseUrl: string; hint: string }> = {
  ollama: { label: "Ollama (offline)", local: true, needsKey: false, baseUrl: "http://127.0.0.1:11434", hint: "Runs on this PC. Install Ollama, then `ollama pull qwen3:8b`." },
  lmstudio: { label: "LM Studio (offline)", local: true, needsKey: false, baseUrl: "http://127.0.0.1:1234/v1", hint: "Runs on this PC. Start LM Studio's local server." },
  gemini: { label: "Google Gemini (API)", local: false, needsKey: true, baseUrl: "https://generativelanguage.googleapis.com/v1beta", hint: "Free API key from Google AI Studio." },
  "openai-compatible": { label: "OpenAI-compatible API", local: false, needsKey: true, baseUrl: "https://api.groq.com/openai/v1", hint: "Groq, OpenRouter, Mistral, Cerebras… (set the base URL)." },
  "claude-cli": { label: "Claude (subscription via Claude Code CLI)", local: false, needsKey: false, baseUrl: "", hint: "Uses your Claude subscription login on this PC. Personal use only." },
};

/**
 * Ready-made setups for the "+ Add model" form. Most key-based services speak the OpenAI API, so
 * they all use the "openai-compatible" provider with their own base URL and model id.
 */
export const MODEL_PRESETS: { id: string; label: string; provider: ProviderType; baseUrl: string; modelId: string; note: string }[] = [
  { id: "tokenrouter", label: "TokenRouter (many models, one key)", provider: "openai-compatible", baseUrl: "https://api.tokenrouter.com/v1", modelId: "", note: "Key from tokenrouter.com. Paste the key, then Fetch models and pick one (free ones are listed first)." },
  { id: "deepseek", label: "DeepSeek", provider: "openai-compatible", baseUrl: "https://api.deepseek.com/v1", modelId: "deepseek-chat", note: "Key from platform.deepseek.com. Models: deepseek-chat, deepseek-reasoner." },
  { id: "openrouter", label: "OpenRouter (many models, one key)", provider: "openai-compatible", baseUrl: "https://openrouter.ai/api/v1", modelId: "deepseek/deepseek-chat", note: "Key from openrouter.ai. Model ids look like vendor/model, e.g. deepseek/deepseek-chat." },
  { id: "groq", label: "Groq", provider: "openai-compatible", baseUrl: "https://api.groq.com/openai/v1", modelId: "llama-3.3-70b-versatile", note: "Key from console.groq.com. Very fast, free tier with limits." },
  { id: "mistral", label: "Mistral", provider: "openai-compatible", baseUrl: "https://api.mistral.ai/v1", modelId: "mistral-small-latest", note: "Key from console.mistral.ai." },
  { id: "cerebras", label: "Cerebras", provider: "openai-compatible", baseUrl: "https://api.cerebras.ai/v1", modelId: "llama-3.3-70b", note: "Key from cloud.cerebras.ai." },
  { id: "together", label: "Together AI", provider: "openai-compatible", baseUrl: "https://api.together.xyz/v1", modelId: "deepseek-ai/DeepSeek-V3", note: "Key from api.together.ai." },
  { id: "gemini", label: "Google Gemini", provider: "gemini", baseUrl: PROVIDER_INFO_BASE.gemini, modelId: "gemini-flash-lite-latest", note: "Key from aistudio.google.com/apikey." },
  { id: "custom", label: "Other OpenAI-compatible service", provider: "openai-compatible", baseUrl: "", modelId: "", note: "Paste the service's base URL (usually ends in /v1) and model id from its docs." },
];

export interface ModelStatus { state: "unknown" | "ok" | "error"; message?: string; testedAt?: string }
export interface Benchmark { at: string; tokensPerSec: number; avgMs: number; jsonValid: number; tasks: { name: string; ms: number; outTokens: number; jsonOk: boolean | null }[] }

export interface AiModel {
  id: string;
  name: string;
  provider: ProviderType;
  modelId: string;
  baseUrl: string;
  hasKey: boolean;
  /** USD per million tokens (0 = free / offline / subscription). */
  priceIn: number;
  priceOut: number;
  /** Free-tier limits the router enforces (null = none). */
  rpm: number | null;
  rpd: number | null;
  /** May receive private data (local models, Claude). */
  private: boolean;
  enabled: boolean;
  caps: { vision: boolean; tools: boolean; context: number };
  status: ModelStatus;
  bench: Benchmark | null;
}

export const AiModelInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  provider: z.enum(PROVIDERS),
  modelId: z.string().trim().min(1).max(120),
  baseUrl: z.string().trim().max(300).default(""),
  priceIn: z.number().min(0).max(1000).default(0),
  priceOut: z.number().min(0).max(1000).default(0),
  rpm: z.number().int().min(1).max(100000).nullable().default(null),
  rpd: z.number().int().min(1).max(10000000).nullable().default(null),
  private: z.boolean().default(false),
  enabled: z.boolean().default(true),
  caps: z.object({ vision: z.boolean(), tools: z.boolean(), context: z.number().int().min(0).max(10_000_000) }).default({ vision: false, tools: false, context: 32768 }),
});
export type AiModelInput = z.infer<typeof AiModelInputSchema>;

/** Every backend task has a routing slot. At the start all point to Master (asset creation → Creative). */
export const AI_TASKS = [
  { id: "chat", label: "AI chat", note: "The AI chat panel" },
  { id: "prompt_refine", label: "Prompt refinement", note: "Turns a rough request into a precise one" },
  { id: "shot_planning", label: "Shot planning", note: "Script → scenes and shots (v0.6)" },
  { id: "asset_creation", label: "Asset creation", note: "New code assets (v0.5)" },
  { id: "scene_edit", label: "Scene editing by prompt", note: "Edits one scene part file (v0.5)" },
  { id: "metadata_tags", label: "Metadata and tags", note: "Names, descriptions, tags for assets" },
  { id: "similarity", label: "Similarity check", note: "Compares new assets with the library (v0.5)" },
  { id: "review", label: "Review", note: "Video and asset review helpers (v0.7)" },
] as const;
export type AiTaskId = (typeof AI_TASKS)[number]["id"];
export const AI_TASK_IDS = AI_TASKS.map((t) => t.id) as [AiTaskId, ...AiTaskId[]];

/** A routing target: the Master (whichever side is active), the Creative model, or a specific model id. */
export type RouteTarget = "master" | "creative" | string;

export interface AiSettings {
  /** Master toggle: local (e.g. Qwen 3 8B in Ollama) ⇄ cloud (e.g. Gemini Flash). */
  master: "local" | "cloud";
  masterLocal: string;
  masterCloud: string;
  creative: string;
  /** Advanced mode shows the per-task routing table. */
  advanced: boolean;
  routing: Record<AiTaskId, { primary: RouteTarget; fallback: string | null }>;
  budgets: { dailyUsd: number | null; monthlyUsd: number | null; warnAt: number };
  /** Ask before every Claude call (approval gate). */
  askBeforeClaude: boolean;
  /**
   * Testing mode: every enabled model may do every task. If a model fails, is busy, out of
   * tokens/quota or offline, the next one is used automatically (no question asked).
   */
  autoSwitch: boolean;
  /** Order the models are tried in auto-switch mode (ids; models not listed come after, in list order). */
  autoOrder: string[];
}

const target = z.string().min(1).max(80);
export const AiSettingsSchema = z.object({
  master: z.enum(["local", "cloud"]),
  masterLocal: target,
  masterCloud: target,
  creative: target,
  advanced: z.boolean(),
  routing: z.record(z.enum(AI_TASK_IDS), z.object({ primary: target, fallback: target.nullable() })),
  budgets: z.object({ dailyUsd: z.number().min(0).nullable(), monthlyUsd: z.number().min(0).nullable(), warnAt: z.number().min(0.1).max(1) }),
  askBeforeClaude: z.boolean(),
  autoSwitch: z.boolean().default(false),
  autoOrder: z.array(target).max(100).default([]),
});

export const DEFAULT_AI_SETTINGS: AiSettings = {
  master: "local",
  masterLocal: "qwen3-8b",
  masterCloud: "gemini-flash",
  creative: "claude-opus",
  advanced: false,
  routing: Object.fromEntries(AI_TASKS.map((t) => [t.id, { primary: t.id === "asset_creation" ? "creative" : "master", fallback: null }])) as AiSettings["routing"],
  budgets: { dailyUsd: null, monthlyUsd: null, warnAt: 0.8 },
  askBeforeClaude: false,
  autoSwitch: false,
  autoOrder: [],
};

export const AiMessageSchema = z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(200_000) });
export type AiMessage = z.infer<typeof AiMessageSchema>;

export const AiRunSchema = z.object({
  task: z.enum(AI_TASK_IDS),
  messages: z.array(AiMessageSchema).min(1).max(100),
  system: z.string().max(50_000).optional(),
  json: z.boolean().optional(),
  maxTokens: z.number().int().min(1).max(64_000).optional(),
  /** Use this model for this one call (after "Switch & continue"). */
  overrideModel: z.string().max(80).optional(),
  /** The user already approved a Claude call (approval gate). */
  approved: z.boolean().optional(),
  projectId: z.string().max(80).optional(),
  sceneId: z.string().max(80).optional(),
});
export type AiRunRequest = z.infer<typeof AiRunSchema>;

export type StopReason = "limit" | "budget" | "offline" | "auth" | "approval" | "config" | "error";
export interface AiStop {
  reason: StopReason;
  message: string;
  modelId: string;
  modelName: string;
  /** Suggested switch for "Switch & continue". */
  alternative: { modelId: string; name: string; master?: "local" | "cloud" } | null;
}
export interface AiUsageStats { input: number; output: number; cached: number; costUsd: number; billed: boolean }
export type AiRunResult =
  | { ok: true; text: string; modelId: string; modelName: string; usage: AiUsageStats; latencyMs: number; warning?: string }
  | { ok: false; stop: AiStop };

export interface AiUsageRow {
  id: number;
  createdAt: string;
  projectId: string | null;
  task: string;
  provider: string;
  modelId: string;
  model: string;
  input: number;
  output: number;
  cached: number;
  costUsd: number;
  billed: boolean;
  latencyMs: number;
  status: "ok" | "error" | "stopped";
  error: string | null;
}
export interface UsageTotals { calls: number; input: number; output: number; cached: number; costUsd: number; equivUsd: number }
export interface AiUsageSummary {
  today: UsageTotals; week: UsageTotals; month: UsageTotals; all: UsageTotals;
  byModel: (UsageTotals & { key: string })[];
  byTask: (UsageTotals & { key: string })[];
  byProject: (UsageTotals & { key: string })[];
  daily: { day: string; costUsd: number; tokens: number; calls: number }[];
  budgets: AiSettings["budgets"];
}

/** v0.5 agent jobs (create / change a code asset). Polled by the app for progress. */
export interface JobStep { at: string; label: string; detail?: string; state: "running" | "done" | "error" }
/** One line of an AI job's log: what was sent to a model, what came back, which tool ran and its result. */
export interface JobLogEntry { t: number; kind: "prompt" | "response" | "tool" | "result" | "error" | "info"; label: string; model?: string; content: string }

export interface AgentJob {
  id: string;
  kind: "create-asset" | "agent";
  status: "running" | "done" | "error" | "stopped" | "cancelled";
  /** Full log (prompts, raw replies, tools, results). Also written to studio-data/logs/ai-jobs.jsonl. */
  log?: JobLogEntry[];
  /** Jobs this one started (e.g. assets the agent creates); cancelled together. */
  children?: string[];
  steps: JobStep[];
  stop?: AiStop & { role: "master" | "creative" };
  error?: string;
  /** The new library asset (status "review"). */
  asset?: import("./scene/types").LibraryAsset;
  warnings?: string[];
  /** Chat agent result: reply, what changed, background jobs it started, and the new project (apply as one undo step). */
  result?: { reply: string; actions: string[]; jobs: string[]; state?: import("./scene/types").ProjectState; shots?: import("./scene/plan").Shot[] };
  startedAt: number;
  finishedAt?: number;
}
