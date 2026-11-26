import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { config, paths } from "../config";

let pool: pg.Pool | undefined;

/** Returns the shared pool, or undefined when DATABASE_URL is not set yet. */
export function getPool(): pg.Pool | undefined {
  if (!config.databaseUrl) return undefined;
  pool ??= new pg.Pool({ connectionString: config.databaseUrl, max: 5 });
  return pool;
}

export async function dbStatus(): Promise<{ status: "connected" | "not-configured" | "error"; message?: string }> {
  const p = getPool();
  if (!p) return { status: "not-configured", message: "Run scripts/setup-db.ps1" };
  try {
    await p.query("select 1");
    return { status: "connected" };
  } catch (e) {
    return { status: "error", message: (e as Error).message };
  }
}

/** Applies db/migrations/*.sql in name order, once each (tracked in schema_migrations). */
export async function migrate(): Promise<string[]> {
  const p = getPool();
  if (!p) throw new Error("DATABASE_URL is not set. Run scripts/setup-db.ps1 first.");
  await p.query(`create table if not exists schema_migrations (
    version text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await p.query<{ version: string }>("select version from schema_migrations")).rows.map((r) => r.version));
  const files = readdirSync(paths.migrations).filter((f) => f.endsWith(".sql")).sort();
  const applied: string[] = [];
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = readFileSync(join(paths.migrations, f), "utf8");
    const client = await p.connect();
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query("insert into schema_migrations(version) values ($1)", [f]);
      await client.query("commit");
      applied.push(f);
    } catch (e) {
      await client.query("rollback");
      throw new Error(`Migration ${f} failed: ${(e as Error).message}`);
    } finally {
      client.release();
    }
  }
  return applied;
}
