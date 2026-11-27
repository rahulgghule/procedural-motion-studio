import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import { FeedbackInputSchema, type FeedbackItem } from "@pms/shared";
import { config } from "../config";

/**
 * Owner feedback (Help → Report a problem / idea): bugs, things not working, feature ideas, each with
 * the app context and recent errors. Saved in studio-data/feedback.json; listed in Settings → My feedback.
 */
const file = () => join(resolve(config.dataDir), "feedback.json");

function readAll(): FeedbackItem[] {
  try { return existsSync(file()) ? (JSON.parse(readFileSync(file(), "utf8")) as { items: FeedbackItem[] }).items ?? [] : []; } catch { return []; }
}
function writeAll(items: FeedbackItem[]) {
  mkdirSync(resolve(config.dataDir), { recursive: true });
  writeFileSync(file(), JSON.stringify({ items }, null, 1), "utf8");
}

export async function feedbackRoutes(app: FastifyInstance) {
  app.get("/api/feedback", async () => readAll());
  app.post("/api/feedback", async (req, reply) => {
    const p = FeedbackInputSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
    const item: FeedbackItem = { ...p.data, id: randomUUID(), createdAt: new Date().toISOString(), status: "open" };
    writeAll([item, ...readAll()].slice(0, 1000));
    return item;
  });
  app.patch<{ Params: { id: string }; Body: { status?: unknown } }>("/api/feedback/:id", async (req, reply) => {
    const items = readAll();
    const it = items.find((x) => x.id === req.params.id);
    if (!it) return reply.code(404).send({ error: "Not found" });
    if (req.body?.status === "open" || req.body?.status === "fixed") it.status = req.body.status;
    writeAll(items);
    return it;
  });
  app.delete<{ Params: { id: string } }>("/api/feedback/:id", async (req) => {
    writeAll(readAll().filter((x) => x.id !== req.params.id));
    return { ok: true };
  });
}
