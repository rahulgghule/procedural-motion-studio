import { createReadStream, existsSync, statSync } from "node:fs";
import { extname } from "node:path";
import type { FastifyInstance } from "fastify";
import { saveAudio } from "../projects/audio";
import {
  createProject, listProjects, projectFile, readProject, readSnapshot, sceneHistory, writeProject,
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
