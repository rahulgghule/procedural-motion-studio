import { createReadStream } from "node:fs";
import type { FastifyInstance } from "fastify";
import { LibraryCreateSchema, LibraryEditSchema, LibraryReviewSchema } from "@pms/shared";
import { ingestCodeAsset, PipelineError, updateSimilarity } from "../ai/assetPipeline";
import { createAsset, getAsset, getCodeAsset, listAssets, listCodeAssets, reviewAsset, saveThumbnail, setPhash, thumbnailPath, updateAsset } from "../library/store";

/** Asset library + Asset Review API. */
export async function libraryRoutes(app: FastifyInstance) {
  app.addContentTypeParser("image/png", { parseAs: "buffer", bodyLimit: 8 * 1024 * 1024 }, (_req, body, done) => done(null, body));
  const fail = (reply: { code: (n: number) => { send: (b: unknown) => unknown } }, e: unknown) =>
    reply.code(/database/i.test((e as Error).message) ? 503 : 400).send({ error: (e as Error).message });
  const issues = (e: { issues: { path: (string | number)[]; message: string }[] }) => e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");

  app.get<{ Querystring: { status?: string; q?: string; category?: string } }>("/api/library", async (req, reply) => {
    try { return await listAssets(req.query); } catch (e) { return fail(reply, e); }
  });

  /** v0.5: every non-rejected code asset (definition + code) for the editor and the render page. */
  app.get("/api/library/code", async (_req, reply) => {
    try { return await listCodeAssets(); } catch (e) { return fail(reply, e); }
  });
  /** Manual import of a code asset (same pipeline as AI-made ones: safety check, sandbox, review, similarity). */
  app.post<{ Body: { draft?: unknown; prompt?: unknown } }>("/api/library/code", async (req, reply) => {
    try {
      return await ingestCodeAsset(req.body?.draft, { prompt: typeof req.body?.prompt === "string" ? req.body.prompt.slice(0, 2000) : "manual import" });
    } catch (e) {
      if (e instanceof PipelineError) return reply.code(422).send({ error: e.message, stage: e.stage });
      return fail(reply, e);
    }
  });
  /** Recompute the similarity check of one asset (e.g. after thumbnails / visual hashes changed). */
  app.post<{ Params: { id: string } }>("/api/library/:id/similarity", async (req, reply) => {
    try { return { similar: await updateSimilarity(await getAsset(req.params.id)) }; } catch (e) { return fail(reply, e); }
  });
  app.get<{ Params: { id: string } }>("/api/library/:id/code", async (req, reply) => {
    try { return await getCodeAsset(req.params.id); } catch (e) { return fail(reply, e); }
  });
  /** Perceptual hash of the thumbnail (computed in the browser), used by the similarity check. */
  app.put<{ Params: { id: string }; Body: { phash?: unknown } }>("/api/library/:id/phash", async (req, reply) => {
    if (typeof req.body?.phash !== "string") return reply.code(400).send({ error: "phash must be a string" });
    try { await setPhash(req.params.id, req.body.phash); return { ok: true }; } catch (e) { return fail(reply, e); }
  });

  app.get<{ Params: { id: string } }>("/api/library/:id", async (req, reply) => {
    try { return await getAsset(req.params.id); } catch (e) { return fail(reply, e); }
  });

  /** New asset (e.g. "Save to library" from a scene) → goes to Asset Review. */
  app.post("/api/library", async (req, reply) => {
    const p = LibraryCreateSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: issues(p.error) });
    try { return await createAsset(p.data); } catch (e) { return fail(reply, e); }
  });

  app.patch<{ Params: { id: string } }>("/api/library/:id", async (req, reply) => {
    const p = LibraryEditSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: issues(p.error) });
    try { return await updateAsset(req.params.id, p.data); } catch (e) { return fail(reply, e); }
  });

  app.post<{ Params: { id: string } }>("/api/library/:id/review", async (req, reply) => {
    const p = LibraryReviewSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: issues(p.error) });
    try { return await reviewAsset(req.params.id, p.data); } catch (e) { return fail(reply, e); }
  });

  /** Batch approve/reject from the review queue. */
  app.post<{ Body: { ids?: string[]; action?: string; reason?: string } }>("/api/library/batch-review", async (req, reply) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 200) : [];
    const p = LibraryReviewSchema.safeParse({ action: req.body?.action, reason: req.body?.reason });
    if (!p.success || !ids.length) return reply.code(400).send({ error: "Give ids and an action" });
    try {
      const out = [];
      for (const id of ids) out.push(await reviewAsset(id, p.data));
      return out;
    } catch (e) { return fail(reply, e); }
  });

  app.put<{ Params: { id: string } }>("/api/library/:id/thumbnail", async (req, reply) => {
    try {
      if (!Buffer.isBuffer(req.body)) throw new Error("Send the PNG as the request body");
      await saveThumbnail(req.params.id, req.body);
      return { ok: true };
    } catch (e) { return fail(reply, e); }
  });

  app.get<{ Params: { id: string } }>("/api/library/:id/thumbnail", async (req, reply) => {
    try {
      const p = thumbnailPath(req.params.id);
      if (!p) return reply.code(404).send({ error: "No thumbnail yet" });
      reply.header("content-type", "image/png").header("cache-control", "no-cache");
      return reply.send(createReadStream(p));
    } catch (e) { return fail(reply, e); }
  });
}
