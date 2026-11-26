import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Repo root = procedural-motion-studio/ */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const envFile = resolve(REPO_ROOT, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const config = {
  port: Number(process.env.SERVER_PORT ?? 4310),
  webUrl: process.env.WEB_URL ?? "http://localhost:5173",
  databaseUrl: process.env.DATABASE_URL || undefined,
  dataDir: resolve(REPO_ROOT, process.env.STUDIO_DATA_DIR ?? "../studio-data"),
};

export const paths = {
  renders: resolve(config.dataDir, "renders"),
  backups: resolve(config.dataDir, "backups"),
  tmp: resolve(config.dataDir, "tmp"),
  migrations: resolve(REPO_ROOT, "db/migrations"),
};

for (const p of [config.dataDir, paths.renders, paths.backups, paths.tmp]) mkdirSync(p, { recursive: true });
