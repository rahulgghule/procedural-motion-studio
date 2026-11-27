import { z } from "zod";
import type { AssetDef, ParamDef } from "./assets";

/**
 * v0.5 code assets: assets whose implementation is a piece of JavaScript stored in the library
 * (made by the Creative agent, reviewed by the owner). The code runs inside the engine with a
 * small, fixed API. It is checked before it is stored, tested in a headless browser, and only
 * used in scenes after a human approves it in Asset Review.
 */

/** The contract given to the Creative model (and shown to the owner). */
export const ASSET_SDK = `Write ONE JavaScript function named create (plain JS, no imports, no TypeScript):

function create(ctx, params) {
  // ctx.THREE  - three.js (r170): build meshes, materials, shaders, points, canvas textures
  // ctx.rng    - seeded random: rng.next() in [0,1), rng.range(a,b), rng.int(a,b). NEVER Math.random
  // ctx.quality - "preview" or "final" (use more detail for final)
  // ctx.setClearColor(hex) - background clear colour (backgrounds only)
  // helpers: num(params,key,default), str(params,key,default), flag(params,key,default),
  //          canvas(width,height) -> a 2D canvas for textures, disposeTree(object3D)
  const root = new ctx.THREE.Group();
  // ... build the asset under root ...
  return {
    root,
    update(t, env) { /* set everything from time t (seconds). env.sunDir, env.pxScale, env.duration */ },
    setParams(next) { /* apply new params in place; return true, or false to rebuild */ return false; },
    dispose() { disposeTree(root); },
  };
}

Rules:
- ONE ELEMENT ONLY. An asset is one building block, never a whole scene:
  * category "object": a single thing (a planet, a crystal, a logo, a chart) about 1-2 units across. No background, no sky, no setClearColor, no particle field around it.
  * category "background": only the sky behind everything (gradient, stars, nebula, clouds) on a far sphere (radius ~500). No planets or objects in it.
  * category "particles": only a THREE.Points effect (dust, sparks, snow). No background, no objects.
  If a request needs several things (e.g. "Earth in a nebula with dust"), make ONLY the main element asked for; the others are separate assets.
- Deterministic: every frame is a pure function of t and params. No Math.random, Date, performance, timers or animation loops.
- No network, no DOM (except helpers.canvas), no window/document/globalThis, no eval/Function/import.
- Units: 3D objects are about 1-2 units across, centred on the origin. 2D screen layers use pixels of a 1920x1080 frame, origin at the centre.
- Backgrounds: a large sphere (radius ~500, side: BackSide) or ctx.setClearColor; they are locked to the camera.
- Resolution-independent: multiply EVERY size in pixels by env.pxScale (output height / 1080), e.g. gl_PointSize = size * env.pxScale * (300.0 / -mvPosition.z) via a uniform you update in update(). The same frame must look the same at 320x200 and at 4K.
- Particles: a THREE.Points cloud with point sizes scaled by env.pxScale (see above).
- Keep it fast: it must render 60 fps in preview on a laptop GPU.`;

export const CODE_CATEGORIES = ["object", "background", "particles"] as const;

const paramDef = z.discriminatedUnion("type", [
  z.object({ key: z.string().regex(/^[a-zA-Z][\w]{0,31}$/), label: z.string().min(1).max(40), type: z.literal("number"), min: z.number(), max: z.number(), step: z.number().positive(), default: z.number(), unit: z.string().max(6).optional() }),
  z.object({ key: z.string().regex(/^[a-zA-Z][\w]{0,31}$/), label: z.string().min(1).max(40), type: z.literal("color"), default: z.string().regex(/^#[0-9a-fA-F]{6}$/) }),
  z.object({ key: z.string().regex(/^[a-zA-Z][\w]{0,31}$/), label: z.string().min(1).max(40), type: z.literal("boolean"), default: z.boolean() }),
  z.object({ key: z.string().regex(/^[a-zA-Z][\w]{0,31}$/), label: z.string().min(1).max(40), type: z.literal("text"), default: z.string().max(200) }),
  z.object({ key: z.string().regex(/^[a-zA-Z][\w]{0,31}$/), label: z.string().min(1).max(40), type: z.literal("select"), options: z.array(z.object({ value: z.string(), label: z.string() })).min(1).max(20), default: z.string() }),
]);

/** What the Creative model must return (JSON). */
export const CodeAssetDraftSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().min(5).max(500),
  category: z.enum(CODE_CATEGORIES),
  space: z.enum(["world", "screen"]).default("world"),
  tags: z.array(z.string().trim().min(1).max(30)).max(12).default([]),
  params: z.array(paramDef).max(16),
  code: z.string().min(40).max(60_000),
});
export type CodeAssetDraft = z.infer<typeof CodeAssetDraftSchema>;

/** Stored definition of a code asset (the library row keeps it as `def`). */
export interface CodeAssetDef { name: string; description: string; category: AssetDef["category"]; space: "world" | "screen"; tags: string[]; params: ParamDef[] }

const FORBIDDEN: [RegExp, string][] = [
  [/\bMath\s*\.\s*random\b/, "Math.random (use ctx.rng)"],
  [/\b(Date|performance)\b/, "Date / performance (frames must be pure functions of t)"],
  [/\b(setTimeout|setInterval|requestAnimationFrame|queueMicrotask)\b/, "timers / animation loops"],
  [/\b(fetch|XMLHttpRequest|WebSocket|EventSource|navigator|sendBeacon)\b/, "network access"],
  [/\b(window|document|globalThis|localStorage|sessionStorage|indexedDB|caches)\b/, "browser globals"],
  [/\b(eval|Function|import|require|importScripts|Worker|SharedWorker|postMessage)\b/, "dynamic code / modules"],
  [/\b(constructor|__proto__|prototype|defineProperty|setPrototypeOf|Reflect|Proxy)\b/, "prototype tricks"],
];

/** Static safety and shape check. Returns problems (empty = OK). Comments and strings are checked too, on purpose. */
export function validateAssetCode(code: string): string[] {
  const problems: string[] = [];
  if (code.length > 60_000) problems.push("Code is longer than 60 000 characters");
  if (!/\bfunction\s+create\s*\(\s*ctx\s*,\s*params\s*\)/.test(code)) problems.push("Missing `function create(ctx, params)`");
  for (const [re, what] of FORBIDDEN) {
    const m = re.exec(code);
    if (m) problems.push(`Not allowed: ${what} ("${m[0]}")`);
  }
  return problems;
}

/** Turn a stored code asset into an AssetDef the editor understands (params, category, space). */
export function codeAssetToDef(id: string, def: CodeAssetDef, version: string): AssetDef {
  return { id, name: def.name, version, category: def.category, space: def.category === "object" ? def.space : undefined, description: def.description, tags: def.tags, params: def.params, source: "code" };
}

/** Library list item for code assets (what the editor and the render page load). */
export interface CodeAssetRecord { id: string; version: string; status: string; def: CodeAssetDef; code: string }
