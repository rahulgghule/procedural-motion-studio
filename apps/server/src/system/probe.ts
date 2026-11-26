import { spawnSync } from "node:child_process";
import { ffmpegInfo, findBrowser } from "@pms/rendering";
import { APP_VERSION, type HealthStatus } from "@pms/shared";
import { config } from "../config";
import { dbStatus } from "../db";

let cachedStatic: Omit<HealthStatus, "database" | "server" | "version"> | undefined;

function gpuInfo(): HealthStatus["gpu"] {
  const r = spawnSync("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], { encoding: "utf8" });
  if (r.error || r.status !== 0) return undefined;
  const [name, mem] = (r.stdout.split("\n")[0] ?? "").split(",").map((s) => s.trim());
  return name ? { name, vramMb: Number(mem) || 0 } : undefined;
}

/** System checks shown on the splash screen and status bar. Slow probes are cached. */
export async function health(): Promise<HealthStatus> {
  cachedStatic ??= {
    ffmpeg: ffmpegInfo(),
    gpu: gpuInfo(),
    browser: findBrowser() ? { path: findBrowser()! } : undefined,
    dataDir: config.dataDir,
  };
  return { version: APP_VERSION, server: "ok", database: await dbStatus(), ...cachedStatic };
}
