import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { relative, resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import { exportVideo, type ExportTarget } from "@pms/rendering";
import { ExportRequestSchema, frameSize, sceneLayout, slugify, totalDuration, type ExportJob } from "@pms/shared";
import { config, paths } from "../config";
import { projectFile, readProject } from "../projects/store";

const jobs = new Map<string, ExportJob>();
let running: Promise<void> = Promise.resolve();

/** Resolves what to render: a whole project (scenes + audio) or a built-in test scene. */
function resolveTarget(req: ExportJob["request"]): { target: ExportTarget; label: string } {
  if (req.projectId) {
    const state = readProject(req.projectId);
    const duration = totalDuration(sceneLayout(state));
    if (duration <= 0) throw new Error("The project has no scenes to export");
    const audio = state.project.audio.map((c) => ({
      path: projectFile(req.projectId!, c.file), start: c.start, offset: c.offset, duration: c.duration,
      volume: c.volume, fadeIn: c.fadeIn, fadeOut: c.fadeOut,
    }));
    return { target: { query: `project=${req.projectId}`, duration, audio }, label: slugify(state.project.name) };
  }
  return {
    target: { query: `scene=${encodeURIComponent(req.sceneId!)}&seed=${req.seed ?? 42}`, duration: req.duration! },
    label: req.sceneId!,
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
    const job: ExportJob = {
      id: randomUUID(),
      request: req,
      status: "queued",
      frame: 0,
      totalFrames: Math.max(1, Math.round(resolved.target.duration * req.fps)),
      startedAt: Date.now(),
    };
    jobs.set(job.id, job);
    const outputPath = resolve(paths.renders, outputName(resolved.label, req));
    running = running.then(async () => {
      job.status = "rendering";
      job.startedAt = Date.now();
      try {
        const res = await exportVideo(req, {
          webUrl: config.webUrl,
          outputPath,
          target: resolved.target,
          onProgress: (p) => {
            job.frame = p.frame;
            job.status = p.phase;
          },
        });
        Object.assign(job, { status: "done", outputPath: res.outputPath, encoderUsed: res.encoderUsed, gpuRenderer: res.gpuRenderer });
      } catch (e) {
        job.status = "error";
        job.error = (e as Error).message;
        app.log.error(e);
      } finally {
        job.finishedAt = Date.now();
      }
    });
    return job;
  });

  app.get<{ Params: { id: string } }>("/api/export/:id", async (request, reply) => {
    const job = jobs.get(request.params.id);
    return job ?? reply.code(404).send({ error: "Job not found" });
  });

  /** Opens Windows Explorer with the file selected. Only paths inside studio-data/renders are allowed. */
  app.post<{ Body: { path?: string } }>("/api/open-folder", async (request, reply) => {
    const target = resolve(String(request.body?.path ?? ""));
    const rel = relative(paths.renders, target);
    if (!request.body?.path || rel.startsWith("..") || resolve(paths.renders, rel) !== target) {
      return reply.code(400).send({ error: "Path is outside the renders folder" });
    }
    spawn("explorer.exe", [`/select,${target}`], { detached: true, stdio: "ignore" }).unref();
    return { ok: true };
  });
}
