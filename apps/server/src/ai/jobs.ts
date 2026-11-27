import { appendFile, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { AgentJob, AiRunRequest, AiRunResult, JobLogEntry } from "@pms/shared";
import { config } from "../config";
import { runTask } from "./router";

/**
 * Shared runtime for AI jobs (create-asset, chat agent, pipeline): registry, cancel, waiting for
 * child jobs, and a full log of every step. The log is kept on the job (the app shows it) and
 * appended to studio-data/logs/ai-jobs.jsonl (one JSON line per entry) for later tuning.
 */
const jobs = new Map<string, AgentJob>();
const cancelled = new Set<string>();
const logDir = () => resolve(config.dataDir, "logs");
let logDirReady = false;

export const getJob = (id: string) => jobs.get(id);
export function registerJob(job: AgentJob) {
  jobs.set(job.id, job);
  if (jobs.size > 300) jobs.delete(jobs.keys().next().value!);
}

export class Cancelled extends Error { constructor() { super("Stopped by you"); } }
export const isCancelled = (id: string) => cancelled.has(id);
export function checkCancel(job: AgentJob) { if (cancelled.has(job.id)) throw new Cancelled(); }
/** Stop a job and every job it started. */
export function cancelJob(id: string): boolean {
  const job = jobs.get(id);
  if (!job) return false;
  cancelled.add(id);
  for (const c of job.children ?? []) cancelJob(c);
  return true;
}

export function logJob(job: AgentJob, e: Omit<JobLogEntry, "t">) {
  const entry: JobLogEntry = { t: Date.now(), ...e, content: e.content.length > 60_000 ? `${e.content.slice(0, 60_000)}\n…(cut)` : e.content };
  job.log ??= [];
  job.log.push(entry);
  if (job.log.length > 400) job.log.splice(0, job.log.length - 400);
  try {
    if (!logDirReady) { mkdirSync(logDir(), { recursive: true }); logDirReady = true; }
    appendFile(join(logDir(), "ai-jobs.jsonl"), JSON.stringify({ job: job.id, jobKind: job.kind, ...entry }) + "\n", () => undefined);
  } catch { /* logging must never break a job */ }
}

/** runTask with the prompt and the raw reply written to the job log. */
export async function loggedTask(job: AgentJob, label: string, req: AiRunRequest): Promise<AiRunResult> {
  checkCancel(job);
  logJob(job, { kind: "prompt", label, content: `${req.system ? `SYSTEM:\n${req.system}\n\n` : ""}${req.messages.map((m) => `${m.role.toUpperCase()}:\n${m.content}`).join("\n\n")}` });
  const r = await runTask(req);
  if (r.ok) logJob(job, { kind: "response", label, model: r.modelName, content: `${r.text}\n\n[${r.usage.input}+${r.usage.output} tokens · ${(r.latencyMs / 1000).toFixed(1)} s${r.warning ? ` · ${r.warning}` : ""}]` });
  else logJob(job, { kind: "error", label, model: r.stop.modelName, content: r.stop.message });
  checkCancel(job);
  return r;
}

/** A job's log: from memory, or (after a restart) from studio-data/logs/ai-jobs.jsonl. */
export async function readJobLog(id: string): Promise<JobLogEntry[]> {
  const j = jobs.get(id);
  if (j?.log) return j.log;
  const { readFile } = await import("node:fs/promises");
  try {
    const text = await readFile(join(logDir(), "ai-jobs.jsonl"), "utf8");
    const out: JobLogEntry[] = [];
    for (const line of text.split("\n")) {
      if (!line.includes(id)) continue;
      try { const e = JSON.parse(line) as JobLogEntry & { job: string }; if (e.job === id) out.push({ t: e.t, kind: e.kind, label: e.label, model: e.model, content: e.content }); } catch { /* skip */ }
    }
    return out;
  } catch { return []; }
}

/** Wait until a job finishes (or the parent is stopped). */
export async function waitForJob(id: string, parent?: AgentJob, timeoutMs = 10 * 60_000): Promise<AgentJob | undefined> {
  const t0 = Date.now();
  for (;;) {
    const j = jobs.get(id);
    if (!j || j.status !== "running") return j;
    if (parent && cancelled.has(parent.id)) throw new Cancelled();
    if (Date.now() - t0 > timeoutMs) return j;
    await new Promise((r) => setTimeout(r, 500));
  }
}
