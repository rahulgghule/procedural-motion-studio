import { z } from "zod";

export * from "./scene";
export * from "./ai";
export * from "./feedback";

/** Single source of the app version. Keep in sync with PROJECT.md "Current status". */
export const APP_VERSION = "0.6.0";

export const ASPECTS = ["16:9", "9:16", "1:1"] as const;
export type Aspect = (typeof ASPECTS)[number];

/** Resolution presets, named by the short side (1080p = 1920x1080 in 16:9, 1080x1920 in 9:16). */
export const RESOLUTIONS = {
  "720p": 720,
  "1080p": 1080,
  "1440p": 1440,
  "2160p": 2160,
} as const;
export type ResolutionKey = keyof typeof RESOLUTIONS;

export const FPS_OPTIONS = [24, 25, 30, 50, 60] as const;
export const QUALITY_PRESETS = ["draft", "standard", "high"] as const;
export const ENCODERS = ["auto", "nvenc", "cpu"] as const;

export function frameSize(res: ResolutionKey, aspect: Aspect): { width: number; height: number } {
  const short = RESOLUTIONS[res];
  const long = Math.round((short * 16) / 9 / 2) * 2; // keep even for yuv420p
  if (aspect === "16:9") return { width: long, height: short };
  if (aspect === "9:16") return { width: short, height: long };
  return { width: short, height: short };
}

/**
 * Export request. Either a whole project timeline (`projectId`: all scenes + audio)
 * or a built-in code scene (`sceneId` + `duration` + `seed`, used by tests).
 */
export const ExportRequestSchema = z
  .object({
    projectId: z.string().min(1).max(80).regex(/^[a-z0-9-]+$/).optional(),
    sceneId: z.string().min(1).max(64).optional(),
    resolution: z.enum(["720p", "1080p", "1440p", "2160p"]),
    aspect: z.enum(ASPECTS),
    fps: z.number().int().min(1).max(120),
    duration: z.number().min(0.5).max(600).optional(),
    seed: z.number().int().min(0).max(2 ** 31 - 1).optional(),
    encoder: z.enum(ENCODERS),
    quality: z.enum(QUALITY_PRESETS),
    /** v0.6 codec and rate control: quality preset (default), a fixed CRF/CQ value, or a target bitrate. */
    codec: z.enum(["h264", "h265"]).default("h264"),
    rateControl: z.enum(["preset", "crf", "bitrate"]).default("preset"),
    crf: z.number().int().min(0).max(51).optional(),
    bitrateMbps: z.number().min(0.5).max(200).optional(),
    audioBitrate: z.number().int().refine((v) => [96, 128, 192, 256, 320].includes(v), "96, 128, 192, 256 or 320").default(192),
    audioRate: z.number().int().refine((v) => v === 44100 || v === 48000, "44100 or 48000").default(48000),
    /** Project exports only: scenes from..to (0-based, inclusive). Omitted = the whole video. */
    scenes: z.object({ from: z.number().int().min(0).max(999), to: z.number().int().min(0).max(999) }).optional(),
  })
  .refine((r) => (r.projectId ? !r.sceneId : !!r.sceneId && r.duration !== undefined), {
    message: "Give either projectId, or sceneId with duration",
  })
  .refine((r) => !r.scenes || !!r.projectId, { message: "A scene range needs a projectId" });
export type ExportRequest = z.infer<typeof ExportRequestSchema>;

export type ExportJobStatus = "queued" | "rendering" | "encoding" | "done" | "error" | "cancelled";

export interface ExportJob {
  id: string;
  request: ExportRequest;
  /** v0.6 render queue: project name + range, for the Render tab. */
  label?: string;
  status: ExportJobStatus;
  frame: number;
  totalFrames: number;
  encoderUsed?: string;
  gpuRenderer?: string;
  outputPath?: string;
  error?: string;
  startedAt: number;
  finishedAt?: number;
}

export interface HealthStatus {
  version: string;
  server: "ok";
  database: { status: "connected" | "not-configured" | "error"; message?: string };
  ffmpeg: { found: boolean; version?: string; nvenc: string[] };
  gpu?: { name: string; vramMb: number };
  browser?: { path: string };
  dataDir: string;
}
