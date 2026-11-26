/**
 * Project storage on disk (studio-data/projects/<id>/).
 *
 *   project.json                 project doc (name, output, scene order, audio clips)
 *   scenes/<sceneId>/scene.json  scene meta (id, name, duration, seed, parts)
 *   scenes/<sceneId>/{background,camera,lighting,particles,objects}.json   part files
 *   scenes/<sceneId>/assets/<assetId>/manifest.json   copy of each used asset's manifest
 *   scenes/<sceneId>/history/<timestamp>.json         snapshots (last 30)
 *   scenes/<sceneId>/index.html  loader: opens the scene in the studio renderer
 *   code/project.ts, code/scenes/NN-name.ts  the project as code modules (generated on save, read-only)
 *   audio/                       imported audio files
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import {
  ProjectStateSchema, assetManifest, newProjectState, normalizeProject, projectCodeFiles, slugify,
  type ProjectState, type ProjectSummary, type SceneDoc,
} from "@pms/shared";
import { config } from "../config";
import { getPool } from "../db";
import { libraryRoot } from "../library/store";

export const projectsRoot = () => resolve(config.dataDir, "projects");
const PARTS = ["background", "camera", "lighting", "particles", "objects"] as const;
const HISTORY_KEEP = 30;
const ID_RE = /^[a-z0-9-]{1,80}$/;

export function projectDir(id: string): string {
  if (!ID_RE.test(id)) throw new Error("Invalid project id");
  return join(projectsRoot(), id);
}

/** Resolves a path inside a project folder; refuses anything outside it. */
export function projectFile(id: string, rel: string): string {
  const base = projectDir(id);
  const full = resolve(base, rel);
  const r = relative(base, full);
  if (!r || r.startsWith("..") || resolve(base, r) !== full) throw new Error("Path is outside the project");
  return full;
}

const readJson = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const writeJson = (p: string, v: unknown) => writeFileSync(p, JSON.stringify(v, null, 2) + "\n", "utf8");

export function listProjects(): ProjectSummary[] {
  const root = projectsRoot();
  if (!existsSync(root)) return [];
  const out: ProjectSummary[] = [];
  for (const id of readdirSync(root)) {
    const f = join(root, id, "project.json");
    if (!ID_RE.test(id) || !existsSync(f)) continue;
    try {
      const p = readJson<ProjectState["project"]>(f);
      out.push({ id, name: p.name, updatedAt: p.updatedAt, scenes: p.scenes.length });
    } catch {
      /* skip broken project */
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function readScene(dir: string): SceneDoc {
  const meta = readJson<{ id: string; name: string; duration: number; seed: number }>(join(dir, "scene.json"));
  const part = <T>(n: string) => readJson<T>(join(dir, `${n}.json`));
  return {
    id: meta.id, name: meta.name, duration: meta.duration, seed: meta.seed,
    background: part("background"), camera: part("camera"), lighting: part("lighting"), particles: part("particles"),
    objects: part<{ objects: SceneDoc["objects"] }>("objects").objects,
  };
}

export function readProject(id: string): ProjectState {
  const dir = projectDir(id);
  const project = readJson<ProjectState["project"]>(join(dir, "project.json"));
  const scenes: Record<string, SceneDoc> = {};
  for (const sid of project.scenes) scenes[sid] = readScene(join(dir, "scenes", sid));
  return normalizeProject({ project, scenes }); // fills fields added after v0.2
}

const loaderHtml = (projectId: string, sceneId: string) => `<!doctype html>
<meta charset="utf-8">
<title>${sceneId}</title>
<!-- Scene loader: opens this scene in the Extral Studio renderer (the app must be running). -->
<script>location.href = "http://localhost:5173/render.html?project=${projectId}&scene=${sceneId}&w=1920&h=1080&view=1";</script>
`;

function writeScene(projectId: string, dir: string, s: SceneDoc) {
  mkdirSync(join(dir, "history"), { recursive: true });
  const sceneMeta = { version: 1, id: s.id, name: s.name, duration: s.duration, seed: s.seed, parts: PARTS.map((p) => `${p}.json`) };
  const files: Record<string, unknown> = {
    "scene.json": sceneMeta,
    "background.json": s.background,
    "camera.json": s.camera,
    "lighting.json": s.lighting,
    "particles.json": s.particles,
    "objects.json": { objects: s.objects },
  };
  // Only write files whose content changed (keeps timestamps meaningful).
  let changed = false;
  for (const [name, value] of Object.entries(files)) {
    const p = join(dir, name);
    const text = JSON.stringify(value, null, 2) + "\n";
    if (!existsSync(p) || readFileSync(p, "utf8") !== text) {
      writeFileSync(p, text, "utf8");
      changed = true;
    }
  }
  // Copy-on-use: record the manifest of every asset this scene uses.
  const used = new Set([s.background.asset, ...(s.particles.enabled ? [s.particles.asset] : []), ...s.objects.map((o) => o.asset),
    ...(s.camera.motion ? [s.camera.motion.asset] : [])]);
  for (const a of used) {
    const m = assetManifest(a);
    const adir = join(dir, "assets", a);
    if (m && !existsSync(join(adir, "manifest.json"))) {
      mkdirSync(adir, { recursive: true });
      writeJson(join(adir, "manifest.json"), { ...m, copiedAt: new Date().toISOString() });
    }
    // Code assets (v0.5): the scene keeps its own copy of the code it was made with.
    const libCode = /^[a-z0-9-]{1,80}$/.test(a) ? join(libraryRoot(), a, "code.js") : "";
    if (libCode && existsSync(libCode) && !existsSync(join(adir, "code.js"))) {
      mkdirSync(adir, { recursive: true });
      writeFileSync(join(adir, "code.js"), readFileSync(libCode, "utf8"), "utf8");
    }
  }
  // Library assets: copy the library manifest (exact version used) into the scene.
  const refs = [s.background.library, s.camera.motion?.library, ...s.objects.map((o) => o.library)].filter(Boolean) as { id: string; version: string }[];
  for (const r of refs) {
    const src = join(libraryRoot(), r.id, "manifest.json");
    const dst = join(dir, "assets", `lib-${r.id}@${r.version}`, "manifest.json");
    if (/^[a-z0-9-]{1,80}$/.test(r.id) && existsSync(src) && !existsSync(dst)) {
      mkdirSync(join(dst, ".."), { recursive: true });
      writeFileSync(dst, readFileSync(src, "utf8"), "utf8");
    }
  }
  if (!existsSync(join(dir, "index.html"))) writeFileSync(join(dir, "index.html"), loaderHtml(projectId, s.id), "utf8");
  if (changed) {
    writeJson(join(dir, "history", `${Date.now()}.json`), s);
    const snaps = readdirSync(join(dir, "history")).filter((f) => f.endsWith(".json")).sort();
    for (const old of snaps.slice(0, Math.max(0, snaps.length - HISTORY_KEEP))) rmSync(join(dir, "history", old));
  }
}

/** Validates and writes a whole project. Removed scenes' folders are deleted. */
export function writeProject(id: string, input: unknown): ProjectState {
  const parsed = ProjectStateSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const state = parsed.data as ProjectState;
  if (state.project.id !== id) throw new Error("Project id mismatch");
  const dir = projectDir(id);
  mkdirSync(join(dir, "scenes"), { recursive: true });
  // Everything about one video lives in its project folder.
  for (const sub of ["audio", "renders", "reviews", "plan"]) mkdirSync(join(dir, sub), { recursive: true });
  state.project.updatedAt = new Date().toISOString();
  writeJson(join(dir, "project.json"), state.project);
  for (const sid of state.project.scenes) writeScene(id, join(dir, "scenes", sid), state.scenes[sid]!);
  for (const old of readdirSync(join(dir, "scenes"))) {
    if (!state.project.scenes.includes(old) && statSync(join(dir, "scenes", old)).isDirectory()) {
      rmSync(join(dir, "scenes", old), { recursive: true, force: true });
    }
  }
  writeCode(dir, state);
  void touchDb(id, state.project.name);
  return state;
}

/** The project as code modules (same text as the Source code tab), refreshed on every save. */
function writeCode(dir: string, state: ProjectState) {
  const files = projectCodeFiles(state);
  mkdirSync(join(dir, "code", "scenes"), { recursive: true });
  for (const f of files) writeFileSync(join(dir, "code", f.path), f.code, "utf8");
  const keep = new Set(files.map((f) => f.path.split("/").pop()));
  for (const old of readdirSync(join(dir, "code", "scenes"))) if (!keep.has(old)) rmSync(join(dir, "code", "scenes", old), { force: true });
}

export function createProject(name: string): ProjectState {
  const base = slugify(name);
  let id = base;
  for (let i = 2; existsSync(join(projectsRoot(), id)); i++) id = `${base}-${i}`;
  return writeProject(id, newProjectState(id, name.trim().slice(0, 80) || "Untitled project"));
}

export function sceneHistory(id: string, sceneId: string): { file: string; savedAt: string }[] {
  const dir = projectFile(id, join("scenes", sceneId, "history"));
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).sort().reverse()
    .map((f) => ({ file: f, savedAt: new Date(Number(f.slice(0, -5))).toISOString() }));
}

export function readSnapshot(id: string, sceneId: string, file: string): SceneDoc {
  if (!/^\d+\.json$/.test(file)) throw new Error("Invalid snapshot");
  return readJson<SceneDoc>(projectFile(id, join("scenes", sceneId, "history", file)));
}

/** Mirror the project in the DB `projects` table (best effort; the folder is the source of truth). */
async function touchDb(id: string, name: string) {
  const pool = getPool();
  if (!pool) return;
  try {
    const dataPath = `projects/${id}`;
    const r = await pool.query("update projects set name=$1, updated_at=now() where data_path=$2", [name, dataPath]);
    if (r.rowCount === 0) {
      await pool.query(
        "insert into projects (workspace_id, name, data_path) select id, $1, $2 from workspaces order by created_at limit 1",
        [name, dataPath],
      );
    }
  } catch {
    /* DB optional */
  }
}
