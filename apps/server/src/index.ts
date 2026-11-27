import Fastify from "fastify";
import { config } from "./config";
import { getPool, migrate } from "./db";
import { seedModels } from "./ai/store";
import { registerCodeDefs, seedBuiltins } from "./library/store";
import { aiRoutes } from "./routes/ai";
import { feedbackRoutes } from "./routes/feedback";
import { exportRoutes, markInterruptedJobs } from "./routes/exportJobs";
import { libraryRoutes } from "./routes/library";
import { projectRoutes } from "./routes/projects";
import { health } from "./system/probe";

const app = Fastify({ logger: { level: "info" } });

app.get("/api/health", async () => health());
await app.register(exportRoutes);
await app.register(projectRoutes);
await app.register(libraryRoutes);
await app.register(aiRoutes);
await app.register(feedbackRoutes);

// Apply pending DB migrations on start, then make sure the built-in code assets are in the library.
if (getPool()) {
  try {
    const applied = await migrate();
    if (applied.length) app.log.info(`DB migrations applied: ${applied.join(", ")}`);
    await registerCodeDefs();
    const interrupted = await markInterruptedJobs();
    if (interrupted) app.log.info(`Render queue: ${interrupted} job(s) marked interrupted`);
    const seeded = await seedBuiltins();
    if (seeded) app.log.info(`Library: added ${seeded} built-in assets`);
    const models = await seedModels();
    if (models) app.log.info(`AI: added ${models} starter models`);
  } catch (e) {
    app.log.warn(`DB not ready: ${(e as Error).message}`);
  }
}

// Localhost only by default. Remote access (v1.1) will add auth before binding to other interfaces.
await app.listen({ port: config.port, host: "127.0.0.1" });
app.log.info(`Extral Studio server on http://localhost:${config.port}  data: ${config.dataDir}`);
