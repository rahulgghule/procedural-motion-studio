import Fastify from "fastify";
import { config } from "./config";
import { getPool, migrate } from "./db";
import { seedBuiltins } from "./library/store";
import { exportRoutes } from "./routes/exportJobs";
import { libraryRoutes } from "./routes/library";
import { projectRoutes } from "./routes/projects";
import { health } from "./system/probe";

const app = Fastify({ logger: { level: "info" } });

app.get("/api/health", async () => health());
await app.register(exportRoutes);
await app.register(projectRoutes);
await app.register(libraryRoutes);

// Apply pending DB migrations on start, then make sure the built-in code assets are in the library.
if (getPool()) {
  try {
    const applied = await migrate();
    if (applied.length) app.log.info(`DB migrations applied: ${applied.join(", ")}`);
    const seeded = await seedBuiltins();
    if (seeded) app.log.info(`Library: added ${seeded} built-in assets`);
  } catch (e) {
    app.log.warn(`DB not ready: ${(e as Error).message}`);
  }
}

// Localhost only by default. Remote access (v1.1) will add auth before binding to other interfaces.
await app.listen({ port: config.port, host: "127.0.0.1" });
app.log.info(`Extral Studio server on http://localhost:${config.port}  data: ${config.dataDir}`);
