import { z } from "zod";
import { defaultParams } from "./assets";
import type { SceneDoc } from "./types";

/**
 * Themes (v0.6): one look for a whole video. Applied to scenes by the pipeline and the Plan tab:
 * background (asset + colours), title style, lighting and the default camera move.
 */
export const ThemeSchema = z.object({
  id: z.string().min(1).max(60).regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(1).max(60),
  description: z.string().max(300).default(""),
  palette: z.object({
    background: z.string().regex(/^#[0-9a-fA-F]{6}$/), accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    text: z.string().regex(/^#[0-9a-fA-F]{6}$/), secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }),
  background: z.enum(["starfield", "nebula", "solid"]),
  title: z.object({ size: z.number().min(16).max(240), bold: z.boolean(), letterSpacing: z.number().min(-10).max(40), fadeIn: z.number().min(0).max(5) }),
  lighting: z.object({ color: z.string().regex(/^#[0-9a-fA-F]{6}$/), ambient: z.number().min(0).max(2), sunIntensity: z.number().min(0).max(5) }),
  camera: z.object({ move: z.enum(["none", "dolly", "orbit", "pan", "crane", "zoom"]), strength: z.number().min(0).max(3) }),
  tags: z.array(z.string().max(30)).max(12).default([]),
});
export type Theme = z.infer<typeof ThemeSchema>;

export const BUILTIN_THEMES: Theme[] = [
  { id: "cinematic-space", name: "Cinematic space", description: "Deep space, slow dolly, bold white titles.",
    palette: { background: "#05060a", accent: "#2ec4d6", text: "#ffffff", secondary: "#9fb3c8" }, background: "starfield",
    title: { size: 84, bold: true, letterSpacing: 2, fadeIn: 0.8 }, lighting: { color: "#ffffff", ambient: 0.12, sunIntensity: 1.6 },
    camera: { move: "dolly", strength: 1 }, tags: ["space", "cinematic", "dark", "stars"] },
  { id: "neon-tech", name: "Neon tech", description: "Purple nebula, neon accents, orbiting camera.",
    palette: { background: "#0a0414", accent: "#c13cff", text: "#f3e9ff", secondary: "#2fd4ff" }, background: "nebula",
    title: { size: 76, bold: true, letterSpacing: 4, fadeIn: 0.5 }, lighting: { color: "#d8c4ff", ambient: 0.25, sunIntensity: 1.3 },
    camera: { move: "orbit", strength: 1 }, tags: ["neon", "tech", "purple", "futuristic", "nebula"] },
  { id: "clean-minimal", name: "Clean minimal", description: "Flat dark background, calm pan, light titles.",
    palette: { background: "#16181d", accent: "#5b8def", text: "#f4f6fa", secondary: "#8a93a6" }, background: "solid",
    title: { size: 64, bold: false, letterSpacing: 1, fadeIn: 0.6 }, lighting: { color: "#ffffff", ambient: 0.35, sunIntensity: 1.2 },
    camera: { move: "pan", strength: 0.6 }, tags: ["minimal", "clean", "simple", "flat"] },
  { id: "warm-documentary", name: "Warm documentary", description: "Warm light, gentle crane, golden accents.",
    palette: { background: "#120c07", accent: "#f0b429", text: "#fff6e5", secondary: "#d9a066" }, background: "starfield",
    title: { size: 72, bold: true, letterSpacing: 0, fadeIn: 1 }, lighting: { color: "#ffd9a8", ambient: 0.2, sunIntensity: 1.5 },
    camera: { move: "crane", strength: 0.8 }, tags: ["warm", "documentary", "gold", "history"] },
];

const MOVE_PARAM: Record<string, string> = { dolly: "distance", orbit: "angle", pan: "x", crane: "height", zoom: "amount" };

/** Apply a theme to one scene (returns a new scene). Locked layers keep their look. */
export function applyTheme(scene: SceneDoc, theme: Theme, opts: { camera?: boolean } = {}): SceneDoc {
  const s: SceneDoc = structuredClone(scene);
  const p = theme.palette;
  const bgParams = theme.background === "solid" ? { color: p.background }
    : theme.background === "nebula" ? { ...defaultParams("nebula"), colorA: p.accent, colorB: p.secondary }
    : defaultParams("starfield");
  s.background = { asset: theme.background, params: bgParams, locked: true };
  s.lighting = { ...s.lighting, color: theme.lighting.color, ambient: theme.lighting.ambient, sunIntensity: theme.lighting.sunIntensity };
  for (const o of s.objects) {
    if (o.locked) continue;
    if (o.asset === "text") o.params = { ...o.params, color: p.text, size: o.params.size === undefined || Number(o.params.size) >= 60 ? theme.title.size : o.params.size, bold: theme.title.bold, letterSpacing: theme.title.letterSpacing, fadeIn: theme.title.fadeIn };
    if (o.asset === "rect" || o.asset === "circle") o.params = { ...o.params, stroke: p.accent };
    if (o.asset === "line") o.params = { ...o.params, color: p.accent };
  }
  if (opts.camera !== false) {
    if (theme.camera.move === "none") s.camera.motion = null;
    else {
      const d = defaultParams(theme.camera.move);
      const k = MOVE_PARAM[theme.camera.move]!;
      s.camera.motion = { asset: theme.camera.move, params: { ...d, [k]: Number(d[k] ?? 1) * theme.camera.strength, start: 0, duration: s.duration } };
    }
  }
  return s;
}

export const getBuiltinTheme = (id: string) => BUILTIN_THEMES.find((t) => t.id === id);
