import { z } from "zod";
import { ThemeSchema } from "./theme";

/** zod schemas used by the server to validate saved projects (never trust the client). */
const vec3 = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const ease = z.enum(["linear", "easeIn", "easeOut", "easeInOut", "step"]);
const key3 = z.object({ t: z.number().min(0).max(3600), v: vec3, ease });
const params = z.record(z.union([z.number().finite(), z.string().max(2000), z.boolean()]));
const id = z.string().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/);
const libRef = z.object({ id, version: z.string().max(20) }).optional();

const objectDoc = z.object({
  id, name: z.string().max(80), asset: z.string().max(64), params,
  space: z.enum(["world", "screen"]),
  transform: z.object({ position: vec3, rotation: vec3, scale: vec3 }),
  tracks: z.object({ position: z.array(key3).optional(), rotation: z.array(key3).optional(), scale: z.array(key3).optional() }),
  locked: z.boolean(), visible: z.boolean(), library: libRef,
});

export const SceneDocSchema = z.object({
  id, name: z.string().max(80), duration: z.number().min(0.1).max(3600), seed: z.number().int().min(0).max(2 ** 31 - 1),
  background: z.object({ asset: z.string().max(64), params, locked: z.boolean(), library: libRef }),
  camera: z.object({
    position: vec3, target: vec3, fov: z.number().min(5).max(120), roll: z.number().min(-360).max(360),
    tracks: z.object({ position: z.array(key3).optional(), target: z.array(key3).optional() }),
    motion: z.object({ asset: z.string().max(64), params, library: libRef }).nullable(),
  }),
  lighting: z.object({ sunAzimuth: z.number(), sunElevation: z.number(), sunIntensity: z.number().min(0).max(20),
    ambient: z.number().min(0).max(5), color: z.string().max(20) }),
  particles: z.object({ enabled: z.boolean(), asset: z.string().max(64), params }),
  objects: z.array(objectDoc).max(200),
});

const audioClip = z.object({
  id, name: z.string().max(120), file: z.string().max(200).regex(/^audio\/[A-Za-z0-9._-]+$/),
  track: z.enum(["voice", "music"]), start: z.number().min(0), offset: z.number().min(0), duration: z.number().min(0.05),
  sourceDuration: z.number().min(0), volume: z.number().min(0).max(2), fadeIn: z.number().min(0), fadeOut: z.number().min(0),
  peaks: z.array(z.number().min(0).max(1)).max(2000),
});

export const ProjectStateSchema = z.object({
  project: z.object({
    version: z.literal(1), id, name: z.string().min(1).max(80), createdAt: z.string(), updatedAt: z.string(),
    output: z.object({ resolution: z.enum(["720p", "1080p", "1440p", "2160p"]), aspect: z.enum(["16:9", "9:16", "1:1"]),
      fps: z.number().int().min(1).max(120), exportDir: z.string().max(500).optional() }),
    scenes: z.array(id).min(1).max(200),
    audio: z.array(audioClip).max(200),
    theme: ThemeSchema.optional(),
  }),
  scenes: z.record(SceneDocSchema),
}).refine((s) => s.project.scenes.every((sid) => s.scenes[sid]?.id === sid), { message: "Scene list and scene data don't match" });

/** Library asset edits from the client (metadata + parameter preset). */
export const LibraryEditSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  description: z.string().max(1000).optional(),
  category: z.string().max(40).optional(),
  subcategory: z.string().max(40).optional(),
  tags: z.array(z.string().min(1).max(30)).max(30).optional(),
  params: params.optional(),
  rating: z.number().int().min(1).max(10).nullable().optional(),
  reviewNotes: z.string().max(2000).optional(),
});

export const LibraryCreateSchema = z.object({
  name: z.string().min(1).max(80),
  base: z.string().min(1).max(64),
  params,
  description: z.string().max(1000).default(""),
  tags: z.array(z.string().min(1).max(30)).max(30).default([]),
  parentId: z.string().max(80).nullable().default(null),
  source: z.enum(["user", "promoted", "ai"]).default("user"),
});

export const LibraryReviewSchema = z.object({
  action: z.enum(["approve", "reject", "request_changes"]),
  rating: z.number().int().min(1).max(10).nullable().optional(),
  reason: z.string().max(2000).optional(),
  /** approve as a new asset, or as a new version/variant of parentId */
  as: z.enum(["new", "version", "variant"]).default("new"),
  parentId: z.string().max(80).nullable().optional(),
});
