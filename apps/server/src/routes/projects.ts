import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import type { FastifyInstance } from "fastify";
import { PlanSchema } from "@pms/shared";
import { saveAudio } from "../projects/audio";
import {
  createProject, listProjects, projectDir, projectFile, readProject, readSnapshot, sceneHistory, writeProject,
} from "../projects/store";

const MIME: Record<string, string> = {
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac", ".ogg": "audio/ogg",
  ".opus": "audio/ogg", ".flac": "audio/flac", ".json": "application/json", ".png": "image/png",
};

/** Project API: list, create, load, save, scene history, audio upload, file serving. */
export async function projectRoutes(app: FastifyInstance) {
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: 500 * 1024 * 1024 }, (_req, body, done) => done(null, body));

  const fail = (reply: { code: (n: number) => { send: (b: unknown) => unknown } }, e: unknown, code = 400) =>
    reply.code(code).send({ error: (e as Error).message });

  app.get("/api/projects", async () => listProjects());

  app.post<{ Body: { name?: string } }>("/api/projects", async (req, reply) => {
    try {
      return createProject(String(req.body?.name ?? "Untitled project"));
    } catch (e) {
      return fail(reply, e);
    }
  });

  /** v0.6: the video plan (script, theme, shots) of a project: plan/plan.json. */
  app.get<{ Params: { id: string } }>("/api/projects/:id/plan", async (req, reply) => {
    try { const f = join(projectDir(req.params.id), "plan", "plan.json"); return PlanSchema.parse(existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {}); }
    catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
  });
  app.put<{ Params: { id: string }; Body: unknown }>("/api/projects/:id/plan", async (req, reply) => {
    const p = PlanSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
    try {
      const dir = join(projectDir(req.params.id), "plan");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "plan.json"), JSON.stringify(p.data, null, 1), "utf8");
      return { ok: true };
    } catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
  });

  /** v0.6: AI chat history of a project (plan/chat.json), so the conversation survives reloads. */
  app.get<{ Params: { id: string } }>("/api/projects/:id/chat", async (req, reply) => {
    try {
      const f = join(projectDir(req.params.id), "plan", "chat.json");
      return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : { messages: [] };
    } catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
  });
  app.put<{ Params: { id: string }; Body: { messages?: unknown } }>("/api/projects/:id/chat", async (req, reply) => {
    try {
      const raw = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const messages = raw.slice(-200).filter((m): m is Record<string, unknown> => !!m && typeof m === "object")
        .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content ?? "").slice(0, 8000),
          ...(typeof m.meta === "string" ? { meta: m.meta.slice(0, 300) } : {}), ...(m.error === true ? { error: true } : {}),
          ...(Array.isArray(m.actions) ? { actions: m.actions.filter((x): x is string => typeof x === "string").slice(0, 20).map((x) => x.slice(0, 300)) } : {}),
          ...(typeof m.jobId === "string" && /^[0-9a-f-]{36}$/.test(m.jobId) ? { jobId: m.jobId } : {}),
          at: typeof m.at === "number" ? m.at : Date.now() }));
      const dir = join(projectDir(req.params.id), "plan");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "chat.json"), JSON.stringify({ messages }, null, 1), "utf8");
      return { ok: true, count: messages.length };
    } catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
  });

  app.get<{ Params: { id: string } }>("/api/projects/:id", async (req, reply) => {
    try {
      return readProject(req.params.id);
    } catch (e) {
      return fail(reply, e, 404);
    }
  });

  app.put<{ Params: { id: string } }>("/api/projects/:id", { bodyLimit: 20 * 1024 * 1024 }, async (req, reply) => {
    try {
      const s = writeProject(req.params.id, req.body);
      return { ok: true, updatedAt: s.project.updatedAt };
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.get<{ Params: { id: string; sceneId: string } }>("/api/projects/:id/scenes/:sceneId/history", async (req, reply) => {
    try {
      return sceneHistory(req.params.id, req.params.sceneId);
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.get<{ Params: { id: string; sceneId: string; file: string } }>("/api/projects/:id/scenes/:sceneId/history/:file", async (req, reply) => {
    try {
      return readSnapshot(req.params.id, req.params.sceneId, req.params.file);
    } catch (e) {
      return fail(reply, e, 404);
    }
  });

  /** Upload: raw file body, original name in the x-filename header. */
  app.post<{ Params: { id: string } }>("/api/projects/:id/audio", async (req, reply) => {
    try {
      const name = decodeURIComponent(String(req.headers["x-filename"] ?? "audio.mp3"));
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new Error("Empty upload");
      return saveAudio(req.params.id, name, req.body);
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.get<{ Params: { id: string }; Querystring: { path?: string } }>("/api/projects/:id/file", async (req, reply) => {
    try {
      const full = projectFile(req.params.id, String(req.query.path ?? ""));
      if (!existsSync(full) || !statSync(full).isFile()) return reply.code(404).send({ error: "Not found" });
      reply.header("content-type", MIME[extname(full).toLowerCase()] ?? "application/octet-stream");
      reply.header("cache-control", "no-cache");
      return reply.send(createReadStream(full));
    } catch (e) {
      return fail(reply, e);
    }
  });
}
