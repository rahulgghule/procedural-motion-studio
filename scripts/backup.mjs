// Backup: database dump + copy of studio-data (without renders/tmp/backups).
// Usage: pnpm backup            -> studio-data/backups/<date>_v<version>/
// Run it at every version tag (see PROJECT.md "Versioning").
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (existsSync(join(repo, ".env"))) process.loadEnvFile(join(repo, ".env"));
const dataDir = resolve(repo, process.env.STUDIO_DATA_DIR ?? "../studio-data");
const version = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).version;
const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
const out = join(dataDir, "backups", `${stamp}_v${version}`);
mkdirSync(out, { recursive: true });

// Copy each top-level entry separately (Node refuses to copy a folder into its own subfolder).
const SKIP = new Set(["backups", "renders", "tmp"]);
for (const entry of readdirSync(dataDir)) {
  if (SKIP.has(entry)) continue;
  cpSync(join(dataDir, entry), join(out, "studio-data", entry), { recursive: true });
}

let db = "skipped (DATABASE_URL not set)";
if (process.env.DATABASE_URL) {
  const r = spawnSync("pg_dump", ["--no-owner", "-d", process.env.DATABASE_URL, "-f", join(out, "database.sql")], { encoding: "utf8" });
  db = r.status === 0 ? "database.sql" : `FAILED: ${r.stderr.trim()}`;
}
writeFileSync(join(out, "backup-info.json"), JSON.stringify({ version, createdAt: new Date().toISOString(), database: db }, null, 2));
console.log(`Backup written to ${out}\n  data: copied\n  database: ${db}`);
