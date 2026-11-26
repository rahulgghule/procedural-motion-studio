import Fastify from "fastify";
import { config } from "./config";
import { getPool, migrate } from "./db";
import { exportRoutes } from "./routes/exportJobs";
import { projectRoutes } from "./routes/projects";
import { health } from "./system/probe";

const app = Fastify({ logger: { level: "info" } });

app.get("/api/health", async () => health());
await app.register(exportRoutes);
await app.register(projectRoutes);

// Apply pending DB migrations on start (skipped until the database is set up).
if (getPool()) {
  try {
    const applied = await migrate();
    if (applied.length) app.log.info(`DB migrations applied: ${applied.join(", ")}`);
  } catch (e) {
    app.log.warn(`DB not ready: ${(e as Error).message}`);
  }
}

// Localhost only by default. Remote access (v1.1) will add auth before binding to other interfaces.
await app.listen({ port: config.port, host: "127.0.0.1" });
app.log.info(`Motion Studio server on http://localhost:${config.port}  data: ${config.dataDir}`);
