import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { AiMessage, AiModel } from "@pms/shared";
import { config } from "../config";

/**
 * Provider adapters. Each turns one chat request into one call and returns text + token usage.
 * Failures are classified so the router can stop and ask (limit / offline / auth) instead of guessing.
 */
export interface ChatRequest { system?: string; messages: AiMessage[]; json?: boolean; maxTokens?: number; temperature?: number; /** Per-request limit (default 180 s). */ timeoutMs?: number }
export interface ChatResult { text: string; input: number; output: number; cached: number; costUsd?: number }
export type ErrorKind = "offline" | "limit" | "auth" | "config" | "error";

export class ProviderError extends Error {
  constructor(public kind: ErrorKind, message: string) { super(message); }
}

const TIMEOUT_MS = 180_000;

/** "Busy" answers (overloaded / bad gateway) are temporary: wait and try again before giving up. */
const BUSY = new Set([500, 502, 503, 504]);
const RETRY_DELAYS_MS = [2000, 5000, 10000];

async function http(url: string, init: RequestInit, label: string, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  let res: Response;
  let attempt = 0;
  for (;;) {
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      const msg = (e as Error).message;
      if (/timeout|aborted/i.test(msg)) throw new ProviderError("limit", `${label} did not answer within ${Math.round(timeoutMs / 1000)} s (probably overloaded)`);
      throw new ProviderError("offline", `${label} is not reachable (${(e as { cause?: { code?: string } }).cause?.code ?? msg})`);
    }
    if (!BUSY.has(res.status) || attempt >= RETRY_DELAYS_MS.length) break;
    await res.text().catch(() => "");
    await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
    attempt++;
  }
  if (BUSY.has(res.status)) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new ProviderError("limit", `${label} is busy (${res.status}) and still busy after ${attempt + 1} tries. It's usually temporary: wait a minute, or switch model. ${detail}`);
  }
  const text = await res.text();
  let body: unknown = text;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok) {
    const detail = typeof body === "object" && body ? JSON.stringify((body as { error?: unknown }).error ?? body).slice(0, 300) : String(text).slice(0, 300);
    if (res.status === 429) throw new ProviderError("limit", `${label} rate or usage limit reached (429). ${detail}`);
    if (res.status === 401 || res.status === 403) throw new ProviderError("auth", `${label} rejected the API key (${res.status}). ${detail}`);
    if (res.status === 404) throw new ProviderError("config", `${label}: model or endpoint not found (404). ${detail}`);
    throw new ProviderError("error", `${label} error ${res.status}. ${detail}`);
  }
  return body;
}

const base = (m: AiModel) => m.baseUrl.replace(/\/+$/, "");

async function ollama(m: AiModel, r: ChatRequest): Promise<ChatResult> {
  const messages = [...(r.system ? [{ role: "system", content: r.system }] : []), ...r.messages];
  const body = await http(`${base(m)}/api/chat`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: m.modelId, messages, stream: false, think: false, ...(r.json ? { format: "json" } : {}),
      options: { temperature: r.temperature ?? 0.4, ...(r.maxTokens ? { num_predict: r.maxTokens } : {}) } }),
  }, "Ollama", r.timeoutMs) as { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number };
  return { text: body.message?.content ?? "", input: body.prompt_eval_count ?? 0, output: body.eval_count ?? 0, cached: 0 };
}

async function openaiCompatible(m: AiModel, r: ChatRequest, key: string | null, label: string): Promise<ChatResult> {
  const messages = [...(r.system ? [{ role: "system", content: r.system }] : []), ...r.messages];
  const body = await http(`${base(m)}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ model: m.modelId, messages, temperature: r.temperature ?? 0.4, ...(r.maxTokens ? { max_tokens: r.maxTokens } : {}),
      ...(r.json ? { response_format: { type: "json_object" } } : {}) }),
  }, label, r.timeoutMs) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } };
  return { text: body.choices?.[0]?.message?.content ?? "", input: body.usage?.prompt_tokens ?? 0, output: body.usage?.completion_tokens ?? 0,
    cached: body.usage?.prompt_tokens_details?.cached_tokens ?? 0 };
}

async function gemini(m: AiModel, r: ChatRequest, key: string | null): Promise<ChatResult> {
  if (!key) throw new ProviderError("auth", "No API key saved for this Gemini model (Settings → Models → Edit)");
  const body = await http(`${base(m)}/models/${encodeURIComponent(m.modelId)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      ...(r.system ? { systemInstruction: { parts: [{ text: r.system }] } } : {}),
      contents: r.messages.map((x) => ({ role: x.role === "assistant" ? "model" : "user", parts: [{ text: x.content }] })),
      generationConfig: { temperature: r.temperature ?? 0.4, ...(r.maxTokens ? { maxOutputTokens: r.maxTokens } : {}), ...(r.json ? { responseMimeType: "application/json" } : {}) },
    }),
  }, "Gemini", r.timeoutMs) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; cachedContentTokenCount?: number; thoughtsTokenCount?: number } };
  const u = body.usageMetadata ?? {};
  return { text: body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "", input: u.promptTokenCount ?? 0,
    output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0), cached: u.cachedContentTokenCount ?? 0 };
}

/**
 * Claude through the locally installed Claude Code CLI in headless mode, using the owner's
 * subscription login (SPEC §6.4). No tools, no MCP servers, no project files: it runs in an
 * empty sandbox folder and can only return text. Usage and the API-equivalent cost come from its JSON.
 */
async function claudeCli(m: AiModel, r: ChatRequest): Promise<ChatResult> {
  const cwd = resolve(config.dataDir, "ai-sandbox");
  mkdirSync(cwd, { recursive: true });
  const prompt = r.messages.length === 1 ? r.messages[0]!.content
    : r.messages.map((x) => `${x.role === "user" ? "User" : "Assistant"}: ${x.content}`).join("\n\n") + "\n\nAssistant:";
  const system = [r.system, r.json ? "Reply with valid JSON only, no prose and no code fences." : ""].filter(Boolean).join("\n\n");
  const args = ["-p", "--model", m.modelId, "--output-format", "json", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
    ...(system ? ["--system-prompt", system] : [])];
  const bin = process.env.CLAUDE_CLI || "claude";
  const out = await new Promise<string>((ok, fail) => {
    // Clean environment: the CLI must use its own login, not variables inherited from a host Claude session.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC_BASE_URL$)/.test(k)));
    if (process.env.CLAUDE_CLI) delete env.CLAUDE_CLI;
    const p = spawn(bin, args, { cwd, windowsHide: true, env });
    let so = "", se = "";
    const timer = setTimeout(() => { p.kill(); fail(new ProviderError("error", `Claude CLI did not answer within ${TIMEOUT_MS / 1000} s`)); }, TIMEOUT_MS);
    p.stdout.on("data", (d) => { so += d; });
    p.stderr.on("data", (d) => { se += d; });
    p.on("error", (e) => { clearTimeout(timer); fail(new ProviderError("offline", `Claude Code CLI not found (${(e as Error).message}). Install it or set CLAUDE_CLI in .env`)); });
    p.on("close", (code) => { clearTimeout(timer); if (so.trim()) ok(so); else fail(new ProviderError(/login|auth|credential/i.test(se) ? "auth" : "error", `Claude CLI exited with ${code}: ${se.slice(0, 400)}`)); });
    p.stdin.end(prompt);
  });
  let j: { is_error?: boolean; result?: string; subtype?: string; total_cost_usd?: number; usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } };
  try { j = JSON.parse(out.trim().split("\n").pop()!); } catch { throw new ProviderError("error", `Claude CLI returned unreadable output: ${out.slice(0, 200)}`); }
  if (j.is_error) {
    const msg = j.result ?? j.subtype ?? "unknown error";
    const auth = /logged in|log ?in|auth|credential|api key/i.test(msg);
    throw new ProviderError(auth ? "auth" : /limit|usage|quota|rate/i.test(msg) ? "limit" : "error",
      `Claude: ${msg}${auth ? " (open a terminal, run `claude`, then `/login` once)" : ""}`);
  }
  const u = j.usage ?? {};
  return { text: j.result ?? "", input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
    output: u.output_tokens ?? 0, cached: u.cache_read_input_tokens ?? 0, costUsd: j.total_cost_usd };
}

export function callProvider(m: AiModel, r: ChatRequest, key: string | null): Promise<ChatResult> {
  switch (m.provider) {
    case "ollama": return ollama(m, r);
    case "lmstudio": return openaiCompatible(m, r, null, "LM Studio");
    case "openai-compatible": return openaiCompatible(m, r, key, m.name);
    case "gemini": return gemini(m, r, key);
    case "claude-cli": return claudeCli(m, r);
  }
}

/** Models installed in Ollama (auto-detect for the Add model form). */
export async function ollamaModels(baseUrl: string): Promise<{ name: string; size: number }[]> {
  const body = await http(`${baseUrl.replace(/\/+$/, "")}/api/tags`, { method: "GET" }, "Ollama") as { models?: { name: string; size: number }[] };
  return (body.models ?? []).map((x) => ({ name: x.name, size: x.size }));
}

/** Pull a model through Ollama (can take minutes for a first download). */
export async function ollamaPull(baseUrl: string, name: string): Promise<void> {
  const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/pull`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: name, stream: false }), signal: AbortSignal.timeout(60 * 60_000),
  }).catch((e) => { throw new ProviderError("offline", `Ollama is not reachable (${(e as Error).message})`); });
  if (!res.ok) throw new ProviderError("error", `Ollama pull failed: ${(await res.text()).slice(0, 300)}`);
}
