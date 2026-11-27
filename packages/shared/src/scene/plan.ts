import { z } from "zod";

/**
 * v0.6 pipeline: script → shot list (Master agent) → dry run (asset matches + cost) → build scenes.
 * The plan is saved in the project folder (plan/plan.json).
 */
const text = (max: number) => z.string().trim().max(max);
export const ShotSchema = z.object({
  title: text(80).min(1),
  seconds: z.coerce.number().min(1).max(120),
  narration: text(1500).default(""),
  visual: text(600).default(""),
  background: text(200).default(""),
  objects: z.array(text(160)).max(4).default([]),
  particles: text(160).nullable().default(null),
  camera: text(120).nullable().default(null),
  titleText: text(120).nullable().default(null),
});
export type Shot = z.infer<typeof ShotSchema>;

export const PlanSchema = z.object({
  script: text(30_000).default(""),
  notes: text(4000).default(""),
  themeId: z.string().max(60).default("cinematic-space"),
  targetSeconds: z.number().min(5).max(3600).nullable().default(null),
  sceneCount: z.number().int().min(1).max(30).nullable().default(null),
  budgetUsd: z.number().min(0).nullable().default(null),
  createMissing: z.boolean().default(false),
  shots: z.array(ShotSchema).max(30).default([]),
});
export type Plan = z.infer<typeof PlanSchema>;
export const emptyPlan = (): Plan => PlanSchema.parse({});

/** Dry-run result for one shot: what the library already has for each need. */
export interface ShotMatch { need: string; kind: "background" | "object" | "2d" | "particles" | "camera"; assetId: string | null; assetName: string | null; score: number; why: string[] }
export interface DryRun {
  shots: { title: string; seconds: number; matches: ShotMatch[] }[];
  missing: { need: string; kind: string; shot: number }[];
  estimate: { calls: number; inputTokens: number; outputTokens: number; usd: number; free: boolean; model: string; note: string };
  totalSeconds: number;
}
