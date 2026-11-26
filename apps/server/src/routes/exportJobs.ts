import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { join, relative, resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import { exportVideo, type ExportTarget } from "@pms/rendering";
import { ExportRequestSchema, clipAudioToWindow, frameSize, sceneLayout, sceneRangeWindow, slugify, totalDuration, type ExportJob } from "@pms/shared";
import { config, paths } from "../config";
import { projectDir, projectFile, readProject } from "../projects/store";
import { ensureExportDir, pickFolder } from "../system/folderPicker";

const jobs = new Map<string, ExportJob>();
/** Files produced by exports in this session ("Show in folder" is only allowed for these and renders/). */
const exported = new Set<string>();
let running: Promise<void> = Promise.resolve();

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
    const job: ExportJob = {
      id: randomUUID(),
      request: req,
      status: "queued",
      frame: 0,
      totalFrames: Math.max(1, Math.round(resolved.target.duration * req.fps)),
      startedAt: Date.now(),
    };
    jobs.set(job.id, job);
    const outputPath = resolve(resolved.outDir, outputName(resolved.label, req));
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
        exported.add(resolve(res.outputPath));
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

  /** Opens Windows Explorer with the file selected. Only exported files (or studio-data/renders) are allowed. */
  app.post<{ Body: { path?: string } }>("/api/open-folder", async (request, reply) => {
    const target = resolve(String(request.body?.path ?? ""));
    const rel = relative(paths.renders, target);
    const inRenders = !!request.body?.path && !rel.startsWith("..") && resolve(paths.renders, rel) === target;
    if (!inRenders && !exported.has(target)) return reply.code(400).send({ error: "Only exported videos can be shown" });
    spawn("explorer.exe", [`/select,${target}`], { detached: true, stdio: "ignore" }).unref();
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
