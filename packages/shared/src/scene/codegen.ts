import { getAssetDef } from "./assets";
import { sceneLayout, totalDuration } from "./timeline";
import type { ObjectDoc, Params, ProjectState, SceneDoc } from "./types";

/**
 * Source-code view of a project. The project is a tree of code modules:
 *   project.ts            entry: output settings, audio, imports every scene in timeline order
 *   scenes/NN-name.ts     one module per scene: imports the code assets it uses
 *   @extral/assets/<id>   code asset components (Earth, Text, Dolly, …: engine code)
 * Generated live from the saved scene format, so it always matches what renders.
 */
export interface CodeFile {
  path: string;
  /** Short label for tabs. */
  label: string;
  language: "ts";
  code: string;
}

const IDENT = /^[A-Za-z_$][\w$]*$/;
const round = (n: number) => (Number.isInteger(n) ? n : Math.round(n * 10000) / 10000);

/** JS literal for a JSON-like value; short arrays/objects stay on one line. */
export function literal(v: unknown, indent = ""): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") return String(round(v));
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "boolean") return String(v);
  const inner = indent + "  ";
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    const parts = v.map((x) => literal(x, inner));
    const flat = `[${parts.join(", ")}]`;
    return flat.length <= 72 && !flat.includes("\n") ? flat : `[\n${parts.map((p) => inner + p).join(",\n")},\n${indent}]`;
  }
  const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
  if (!entries.length) return "{}";
  const parts = entries.map(([k, x]) => `${IDENT.test(k) ? k : JSON.stringify(k)}: ${literal(x, inner)}`);
  const flat = `{ ${parts.join(", ")} }`;
  return flat.length <= 72 && !flat.includes("\n") ? flat : `{\n${parts.map((p) => inner + p).join(",\n")},\n${indent}}`;
}

/** Component name of a code asset: earth → Earth, starfield → Starfield. */
export const componentName = (asset: string) => asset.replace(/(^|[-_])(\w)/g, (_, __, c: string) => c.toUpperCase());

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "scene";
const varName = (s: string) => {
  const c = s.replace(/[^A-Za-z0-9]+(.)?/g, (_, ch: string | undefined) => (ch ? ch.toUpperCase() : "")).replace(/^[^A-Za-z_]+/, "");
  const v = c ? c[0]!.toLowerCase() + c.slice(1) : "scene";
  return /^(default|new|class|function|import|export|const|let|var|return|delete|in|of|do|if|for|while|switch|case)$/.test(v) ? `${v}Scene` : v;
};

export function sceneFilePath(state: ProjectState, sceneId: string): string {
  const i = state.project.scenes.indexOf(sceneId);
  const s = state.scenes[sceneId];
  return `scenes/${String(i + 1).padStart(2, "0")}-${slug(s?.name ?? sceneId)}.ts`;
}

/** Only the params that differ from the asset's defaults (the code shows what was changed). */
export function changedParams(asset: string, params: Params): Params {
  const def = getAssetDef(asset);
  if (!def) return params;
  const out: Params = {};
  for (const [k, v] of Object.entries(params)) {
    const d = def.params.find((p) => p.key === k)?.default;
    if (d === undefined || d !== v) out[k] = v;
  }
  return out;
}

const call = (asset: string, args: Record<string, unknown>, indent: string) => `${componentName(asset)}(${literal(args, indent)})`;

export function objectCode(o: ObjectDoc, indent = ""): string {
  const tracks = Object.fromEntries(Object.entries(o.tracks).filter(([, k]) => k && k.length));
  return call(o.asset, {
    id: o.id, name: o.name, space: o.space,
    ...(o.visible ? {} : { visible: false }), ...(o.locked ? { locked: true } : {}),
    transform: o.transform,
    ...(Object.keys(tracks).length ? { tracks } : {}),
    params: changedParams(o.asset, o.params),
    ...(o.library ? { library: o.library } : {}),
  }, indent);
}

export function backgroundCode(s: SceneDoc, indent = ""): string {
  return call(s.background.asset, { locked: s.background.locked, params: changedParams(s.background.asset, s.background.params) }, indent);
}

export function motionCode(s: SceneDoc, indent = ""): string {
  const m = s.camera.motion;
  return m ? call(m.asset, changedParams(m.asset, m.params), indent) : "null";
}

export function cameraCode(s: SceneDoc, indent = ""): string {
  const c = s.camera;
  const tracks = Object.fromEntries(Object.entries(c.tracks).filter(([, k]) => k && k.length));
  const mark = "§motion§";
  const body = literal({ position: c.position, target: c.target, fov: c.fov, roll: c.roll, ...(Object.keys(tracks).length ? { tracks } : {}), motion: mark }, indent);
  // The camera move is a component nested inside the camera block.
  return `camera(${body.replace(JSON.stringify(mark), motionCode(s, indent + "  "))})`;
}

export function particlesCode(s: SceneDoc, indent = ""): string {
  return s.particles.enabled ? call(s.particles.asset, changedParams(s.particles.asset, s.particles.params), indent) : "null";
}

export const lightingCode = (s: SceneDoc, indent = "") => `lighting(${literal(s.lighting, indent)})`;

/** Imports a scene needs: one per code asset used. */
function sceneImports(s: SceneDoc): string[] {
  const used = new Set<string>([s.background.asset, ...s.objects.map((o) => o.asset)]);
  if (s.camera.motion) used.add(s.camera.motion.asset);
  if (s.particles.enabled) used.add(s.particles.asset);
  return [...used].sort().map((a) => {
    const def = getAssetDef(a);
    return `import { ${componentName(a)} } from "@extral/assets/${a}";${def ? ` // ${def.name} v${def.version}` : ""}`;
  });
}

export function sceneModule(state: ProjectState, sceneId: string): CodeFile {
  const s = state.scenes[sceneId]!;
  const i = state.project.scenes.indexOf(sceneId);
  const path = sceneFilePath(state, sceneId);
  const layers = s.objects.length ? `[\n${s.objects.map((o) => `    ${objectCode(o, "    ")}`).join(",\n")},\n  ]` : "[]";
  const code = [
    `// Scene ${i + 1}: "${s.name}" · ${round(s.duration)} s · seed ${s.seed}`,
    `// Generated from the scene files. Edit in the Inspector / timeline; this view updates live.`,
    `import { defineScene, camera, lighting } from "@extral/studio";`,
    ...sceneImports(s),
    ``,
    `export default defineScene({`,
    `  id: ${literal(s.id)},`,
    `  name: ${literal(s.name)},`,
    `  duration: ${round(s.duration)},`,
    `  seed: ${s.seed},`,
    `  background: ${backgroundCode(s, "  ")},`,
    `  camera: ${cameraCode(s, "  ")},`,
    `  lighting: ${lightingCode(s, "  ")},`,
    `  particles: ${particlesCode(s, "  ")},`,
    `  layers: ${layers},`,
    `});`,
    ``,
  ].join("\n");
  return { path, label: path.split("/").pop()!, language: "ts", code };
}

export function projectModule(state: ProjectState): CodeFile {
  const p = state.project;
  const ids = p.scenes.filter((id) => state.scenes[id]);
  const names = new Map<string, string>();
  for (const id of ids) {
    let n = varName(state.scenes[id]!.name);
    while ([...names.values()].includes(n)) n += "_";
    names.set(id, n);
  }
  const total = totalDuration(sceneLayout(state));
  const audio = p.audio.map(({ peaks: _peaks, sourceDuration: _sd, ...c }) => c);
  const code = [
    `// Extral Studio project: "${p.name}"`,
    `// Entry module: output settings, audio, and every scene in timeline order (${ids.length} scene${ids.length === 1 ? "" : "s"} · ${round(total)} s).`,
    `import { defineProject } from "@extral/studio";`,
    ...ids.map((id) => `import ${names.get(id)} from "./${sceneFilePath(state, id).replace(/\.ts$/, "")}";`),
    ``,
    `export default defineProject({`,
    `  id: ${literal(p.id)},`,
    `  name: ${literal(p.name)},`,
    `  output: ${literal({ resolution: p.output.resolution, aspect: p.output.aspect, fps: p.output.fps }, "  ")},`,
    `  scenes: [${ids.map((id) => names.get(id)).join(", ")}],`,
    `  audio: ${literal(audio, "  ")},`,
    `});`,
    ``,
  ].join("\n");
  return { path: "project.ts", label: "project.ts", language: "ts", code };
}

/** Every module of the project (entry first). Also written to the project folder's code/ directory. */
export function projectCodeFiles(state: ProjectState): CodeFile[] {
  return [projectModule(state), ...state.project.scenes.filter((id) => state.scenes[id]).map((id) => sceneModule(state, id))];
}
