import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import { exportVideo, type ExportTarget } from "@pms/rendering";
import { ExportRequestSchema, clipAudioToWindow, frameSize, sceneLayout, sceneRangeWindow, slugify, totalDuration, type ExportJob } from "@pms/shared";
import { config, paths } from "../config";
import { getPool } from "../db";
import { listProjects, projectDir, projectFile, readProject } from "../projects/store";
import { ensureExportDir, pickFolder } from "../system/folderPicker";

const jobs = new Map<string, ExportJob>();
/** Files produced by exports in this session ("Show in folder" is only allowed for these and renders/). */
const exported = new Set<string>();
let running: Promise<void> = Promise.resolve();
const controllers = new Map<string, AbortController>();

// ---- v0.6 render queue persistence (best effort: the export still works without the database) ----
async function saveJob(job: ExportJob) {
  const p = getPool();
  if (!p) return;
  await p.query(
    `insert into render_jobs (id, project_id, label, request, status, frame, total_frames, output_path, encoder_used, error, started_at, finished_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,to_timestamp($11/1000.0),to_timestamp($12/1000.0))
     on conflict (id) do update set status=excluded.status, frame=excluded.frame, output_path=excluded.output_path, encoder_used=excluded.encoder_used,
       error=excluded.error, started_at=excluded.started_at, finished_at=excluded.finished_at`,
    [job.id, job.request.projectId ?? null, job.label ?? "", JSON.stringify(job.request), job.status, job.frame, job.totalFrames, job.outputPath ?? null,
      job.encoderUsed ?? null, job.error ?? null, job.status === "queued" ? null : job.startedAt, job.finishedAt ?? null],
  ).catch(() => undefined);
}
/** Jobs that were queued or running when the server stopped can't continue: mark them. */
export async function markInterruptedJobs() {
  const p = getPool();
  if (!p) return 0;
  const r = await p.query("update render_jobs set status = 'error', error = 'Interrupted: the server stopped', finished_at = now() where status in ('queued', 'rendering', 'encoding')");
  return r.rowCount ?? 0;
}
async function listJobs(limit = 50): Promise<ExportJob[]> {
  const p = getPool();
  const live = [...jobs.values()];
  if (!p) return live.sort((a, b) => b.startedAt - a.startedAt);
  const r = await p.query<{ id: string; label: string; request: ExportJob["request"]; status: ExportJob["status"]; frame: number; total_frames: number; output_path: string | null;
    encoder_used: string | null; error: string | null; created_at: Date; started_at: Date | null; finished_at: Date | null }>("select * from render_jobs order by created_at desc limit $1", [limit]);
  return r.rows.map((x) => jobs.get(x.id) ?? {
    id: x.id, label: x.label, request: x.request, status: x.status, frame: x.frame, totalFrames: x.total_frames, outputPath: x.output_path ?? undefined,
    encoderUsed: x.encoder_used ?? undefined, error: x.error ?? undefined, startedAt: (x.started_at ?? x.created_at).getTime(), finishedAt: x.finished_at?.getTime(),
  });
}

/**
 * Resolves what to render and where: a whole project (scenes + audio) goes to the
 * project's export location (or its renders/ folder); a built-in test scene goes to studio-data/renders.
 */
function resolveTarget(req: ExportJob["request"]): { target: ExportTarget; label: string; outDir: string } {
  if (req.projectId) {
    const state = readProject(req.projectId);
    const layout = sceneLayout(state);
    if (totalDuration(layout) <= 0) throw new Error("The project has no scenes to export");
    // Whole video, one scene or a scene range: render that window of the timeline (same order and
    // timing) and re-time the audio so it stays in sync.
    const win = req.scenes ? sceneRangeWindow(layout, req.scenes.from, req.scenes.to) : null;
    const start = win?.start ?? 0;
    const end = win?.end ?? totalDuration(layout);
    if (end - start <= 0) throw new Error("The chosen scenes have no length");
    const audio = clipAudioToWindow(state.project.audio, start, end).map((c) => ({
      path: projectFile(req.projectId!, c.file), start: c.start, offset: c.offset, duration: c.duration,
      volume: c.volume, fadeIn: c.fadeIn, fadeOut: c.fadeOut,
    }));
    const dir = state.project.output.exportDir;
    const outDir = dir ? ensureExportDir(dir) : ensureExportDir(join(projectDir(req.projectId), "renders"));
    const part = !win ? "" : win.from === win.to ? `_scene${win.from + 1}` : `_scenes${win.from + 1}-${win.to + 1}`;
    const query = `project=${req.projectId}${win ? `&from=${win.from}&to=${win.to}` : ""}`;
    return { target: { query, duration: end - start, audio }, label: slugify(state.project.name) + part, outDir };
  }
  return {
    target: { query: `scene=${encodeURIComponent(req.sceneId!)}&seed=${req.seed ?? 42}`, duration: req.duration! },
    label: req.sceneId!, outDir: paths.renders,
  };
}

function outputName(label: string, req: ExportJob["request"]): string {
  const { width, height } = frameSize(req.resolution, req.aspect);
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  return `${label}_${width}x${height}_${req.fps}fps_${stamp}.mp4`;
}

export async function exportRoutes(app: FastifyInstance) {
  /** Queue an export. Jobs run one at a time (the GPU is shared). */
  app.post("/api/export", async (request, reply) => {
    const parsed = ExportRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues.map((i) => i.message).join("; ") });
    const req = parsed.data;
    let resolved: ReturnType<typeof resolveTarget>;
    try {
      resolved = resolveTarget(req);
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
    const range = req.scenes ? (req.scenes.from === req.scenes.to ? ` · scene ${req.scenes.from + 1}` : ` · scenes ${req.scenes.from + 1}–${req.scenes.to + 1}`) : "";
    const job: ExportJob = {
      id: randomUUID(),
      request: req,
      label: `${resolved.label}${range}`,
      status: "queued",
      frame: 0,
      totalFrames: Math.max(1, Math.round(resolved.target.duration * req.fps)),
      startedAt: Date.now(),
    };
    jobs.set(job.id, job);
    const ctrl = new AbortController();
    controllers.set(job.id, ctrl);
    void saveJob(job);
    const outputPath = resolve(resolved.outDir, outputName(resolved.label, req));
    running = running.then(async () => {
      if (ctrl.signal.aborted) { job.status = "cancelled"; job.finishedAt = Date.now(); void saveJob(job); controllers.delete(job.id); return; }
      job.status = "rendering";
      job.startedAt = Date.now();
      void saveJob(job);
      let lastSave = 0;
      try {
        const res = await exportVideo(req, {
          webUrl: config.webUrl,
          outputPath,
          target: resolved.target,
          signal: ctrl.signal,
          onProgress: (p) => {
            job.frame = p.frame;
            job.status = p.phase;
            if (Date.now() - lastSave > 2000) { lastSave = Date.now(); void saveJob(job); }
          },
        });
        Object.assign(job, { status: "done", outputPath: res.outputPath, encoderUsed: res.encoderUsed, gpuRenderer: res.gpuRenderer });
        exported.add(resolve(res.outputPath));
      } catch (e) {
        if (ctrl.signal.aborted) { job.status = "cancelled"; job.error = undefined; }
        else { job.status = "error"; job.error = (e as Error).message; app.log.error(e); }
      } finally {
        job.finishedAt = Date.now();
        controllers.delete(job.id);
        void saveJob(job);
      }
    });
    return job;
  });

  /** v0.6 render queue: recent jobs (live progress for running ones). */
  app.get<{ Querystring: { limit?: string } }>("/api/render/jobs", async (req) => listJobs(Math.min(200, Math.max(1, Number(req.query.limit) || 50))));
  /** Cancel a queued or running export. */
  app.post<{ Params: { id: string } }>("/api/export/:id/cancel", async (req, reply) => {
    const c = controllers.get(req.params.id);
    if (!c) return reply.code(404).send({ error: "This job is not queued or running" });
    c.abort();
    const job = jobs.get(req.params.id);
    if (job && job.status === "queued") { job.status = "cancelled"; job.finishedAt = Date.now(); void saveJob(job); }
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>("/api/export/:id", async (request, reply) => {
    const job = jobs.get(request.params.id);
    return job ?? reply.code(404).send({ error: "Job not found" });
  });

  /**
   * Opens Windows Explorer with the exported video selected. Allowed: an existing .mp4 inside
   * studio-data/renders, a project's renders/ folder or a project's export location (survives
   * server restarts), or a file exported in this session.
   */
  app.post<{ Body: { path?: string } }>("/api/open-folder", async (request, reply) => {
    const raw = String(request.body?.path ?? "");
    if (!raw) return reply.code(400).send({ error: "No file given" });
    const target = resolve(raw);
    const inside = (dir: string) => { const rel = relative(resolve(dir), target); return !!rel && !rel.startsWith("..") && !isAbsolute(rel); };
    const roots = [paths.renders];
    for (const p of listProjects()) {
      roots.push(join(projectDir(p.id), "renders"));
      try { const dir = readProject(p.id).project.output.exportDir; if (dir) roots.push(dir); } catch { /* unreadable project */ }
    }
    const allowed = exported.has(target) || (/\.mp4$/i.test(target) && roots.some(inside));
    if (!allowed) return reply.code(400).send({ error: "Only exported videos can be shown" });
    if (!existsSync(target)) return reply.code(404).send({ error: "The file is not there any more (moved or deleted)" });
    // Explorer needs /select,"path" with the quotes around the path only (paths here contain spaces).
    spawn("explorer.exe", [`/select,"${target}"`], { detached: true, stdio: "ignore", windowsVerbatimArguments: true }).unref();
    return { ok: true };
  });

  /** Native Windows folder picker for the export location (opens on this PC). */
  app.post<{ Body: { initial?: string } }>("/api/system/pick-folder", async (request, reply) => {
    try {
      const path = await pickFolder(request.body?.initial);
      return { path: path ? ensureExportDir(path) : null };
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
  });
}
