/**
 * Asset library (v0.3). PostgreSQL `assets` is the source of truth for metadata;
 * studio-data/library/<id>/ holds manifest.json (mirror) and thumbnail.png.
 * Every create/edit/review is logged in `asset_events` (training data).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  ASSETS, codeAssetToDef, defaultParams, getAssetDef, registerAssetDef, type CodeAssetDef, type CodeAssetDraft, type CodeAssetRecord,
  type LibraryAsset, type Params, type SimilarRef,
} from "@pms/shared";
import { config } from "../config";
import { getPool } from "../db";

export const libraryRoot = () => resolve(config.dataDir, "library");
const ID_RE = /^[a-z0-9-]{1,80}$/;

export function assetDir(id: string): string {
  if (!ID_RE.test(id)) throw new Error("Invalid asset id");
  return join(libraryRoot(), id);
}

function pool() {
  const p = getPool();
  if (!p) throw new Error("The asset library needs the database. Run scripts/setup-db.ps1.");
  return p;
}

interface Row {
  id: string; name: string; description: string; category: string; subcategory: string; tags: string[]; base: string;
  params: Params; version: string; parent_id: string | null; source: LibraryAsset["source"]; status: LibraryAsset["status"];
  rating: number | null; review_notes: string; rejection_reason: string; thumbnail: boolean; created_at: Date; updated_at: Date;
  code: string | null; def: CodeAssetDef | null; phash: string | null; similar_assets: SimilarRef[] | null;
}
const toAsset = (r: Row): LibraryAsset => ({
  id: r.id, name: r.name, description: r.description, category: r.category, subcategory: r.subcategory, tags: r.tags,
  base: r.base, params: r.params, version: r.version, parentId: r.parent_id, source: r.source, status: r.status, rating: r.rating,
  reviewNotes: r.review_notes, rejectionReason: r.rejection_reason, thumbnail: r.thumbnail,
  createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString(),
  hasCode: r.code !== null && r.code !== undefined, similar: r.similar_assets ?? [], phash: r.phash ?? null,
});

/** Category used by the library UI: 2D layers are their own group. */
export const libraryCategory = (base: string) => {
  const d = getAssetDef(base);
  if (!d) return "object";
  return d.category === "object" && d.space === "screen" ? "2d" : d.category;
};

function writeManifest(a: LibraryAsset) {
  const dir = assetDir(a.id);
  mkdirSync(dir, { recursive: true });
  const def = getAssetDef(a.base);
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({
    ...a, code: { base: a.base, implementation: a.hasCode ? "code.js" : "builtin", space: def?.space ?? null, paramDefs: def?.params ?? [] },
  }, null, 2) + "\n", "utf8");
}

// ---------------- v0.5 code assets ----------------

/** Make every stored code asset known to getAssetDef (server side: validation, manifests, categories). */
export async function registerCodeDefs(): Promise<number> {
  const p = getPool();
  if (!p) return 0;
  const r = await p.query<{ id: string; version: string; def: CodeAssetDef }>("select id, version, def from assets where code is not null and def is not null");
  for (const row of r.rows) registerAssetDef(codeAssetToDef(row.id, row.def, row.version));
  return r.rowCount ?? 0;
}

/** Code assets for the editor and the render page (everything except rejected ones). */
export async function listCodeAssets(): Promise<CodeAssetRecord[]> {
  const r = await pool().query<{ id: string; version: string; status: string; def: CodeAssetDef; code: string }>(
    "select id, version, status, def, code from assets where code is not null and def is not null and status <> 'rejected'");
  return r.rows;
}

export async function getCodeAsset(id: string): Promise<CodeAssetRecord & { name: string }> {
  const r = await pool().query<{ id: string; version: string; status: string; def: CodeAssetDef; code: string; name: string }>(
    "select id, version, status, def, code, name from assets where id = $1 and code is not null", [id]);
  if (!r.rows[0]) throw new Error("Code asset not found");
  return r.rows[0];
}

/** Store a new AI-made code asset in Asset Review (it is its own base). */
export async function createCodeAsset(input: { draft: CodeAssetDraft; parentId: string | null; prompt: string; version?: string }): Promise<LibraryAsset> {
  const d = input.draft;
  const slug = d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "asset";
  const id = `${slug}-${Date.now().toString(36)}`;
  const def: CodeAssetDef = { name: d.name, description: d.description, category: d.category, space: d.space, tags: d.tags, params: d.params };
  const version = input.version ?? "1.0.0";
  registerAssetDef(codeAssetToDef(id, def, version));
  const params = Object.fromEntries(d.params.map((p) => [p.key, p.default])) as Params;
  await pool().query(
    `insert into assets (id, name, description, category, tags, base, params, version, parent_id, source, status, code, def)
     values ($1,$2,$3,$4,$5,$1,$6,$7,$8,'ai','review',$9,$10)`,
    [id, d.name, d.description, libraryCategory(id), d.tags.map((t) => t.toLowerCase()), JSON.stringify(params), version, input.parentId, d.code, JSON.stringify(def)],
  );
  const dir = assetDir(id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "code.js"), d.code, "utf8");
  await logEvent(id, "ai_created", { prompt: input.prompt, parentId: input.parentId, def });
  const a = await getAsset(id);
  writeManifest(a);
  return a;
}

export async function setSimilar(id: string, similar: SimilarRef[]) {
  await pool().query("update assets set similar_assets = $2 where id = $1", [id, JSON.stringify(similar)]);
}
export async function setPhash(id: string, phash: string) {
  if (!/^[0-9a-f]{16}$/.test(phash)) throw new Error("Invalid phash");
  await pool().query("update assets set phash = $2 where id = $1", [id, phash]);
}
export const codeFile = (id: string) => { const f = join(assetDir(id), "code.js"); return existsSync(f) ? readFileSync(f, "utf8") : null; };
export { logEvent as logAssetEvent };

async function logEvent(assetId: string, action: string, data: unknown) {
  await pool().query("insert into asset_events (asset_id, action, data) values ($1, $2, $3)", [assetId, action, JSON.stringify(data ?? {})]);
}

/** Built-in code assets become approved library entries (once). */
export async function seedBuiltins() {
  const p = getPool();
  if (!p) return 0;
  let added = 0;
  for (const d of ASSETS) {
    const r = await p.query(
      `insert into assets (id, name, description, category, tags, base, params, version, source, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'builtin','approved') on conflict (id) do nothing`,
      [d.id, d.name, d.description, libraryCategory(d.id), d.tags, d.id, JSON.stringify(defaultParams(d.id)), d.version],
    );
    if (r.rowCount) { added++; writeManifest(await getAsset(d.id)); }
  }
  return added;
}

export async function listAssets(filter: { status?: string; q?: string; category?: string }): Promise<LibraryAsset[]> {
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.status) { args.push(filter.status); where.push(`status = $${args.length}`); }
  if (filter.category) { args.push(filter.category); where.push(`category = $${args.length}`); }
  if (filter.q) {
    args.push(`%${filter.q.toLowerCase()}%`);
    where.push(`(lower(name) like $${args.length} or lower(description) like $${args.length} or exists (select 1 from unnest(tags) t where lower(t) like $${args.length}))`);
  }
  const r = await pool().query<Row>(
    `select * from assets ${where.length ? "where " + where.join(" and ") : ""} order by status = 'review' desc, coalesce(rating, 0) desc, name`, args);
  return r.rows.map(toAsset);
}

export async function getAsset(id: string): Promise<LibraryAsset> {
  const r = await pool().query<Row>("select * from assets where id = $1", [id]);
  if (!r.rows[0]) throw new Error("Asset not found");
  return toAsset(r.rows[0]);
}

export async function createAsset(input: { name: string; base: string; params: Params; description: string; tags: string[]; parentId: string | null; source: LibraryAsset["source"] }) {
  const def = getAssetDef(input.base);
  if (!def) throw new Error(`Unknown code asset "${input.base}"`);
  const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "asset";
  const id = `${slug}-${Date.now().toString(36)}`;
  await pool().query(
    `insert into assets (id, name, description, category, tags, base, params, parent_id, source, status)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'review')`,
    [id, input.name, input.description || def.description, libraryCategory(input.base), input.tags.length ? input.tags : def.tags,
      input.base, JSON.stringify(input.params), input.parentId, input.source],
  );
  await logEvent(id, "create", input);
  const a = await getAsset(id);
  writeManifest(a);
  return a;
}

export async function updateAsset(id: string, patch: Partial<Pick<LibraryAsset, "name" | "description" | "category" | "subcategory" | "tags" | "params" | "rating" | "reviewNotes">>) {
  const before = await getAsset(id);
  const cols: [string, unknown][] = [];
  if (patch.name !== undefined) cols.push(["name", patch.name]);
  if (patch.description !== undefined) cols.push(["description", patch.description]);
  if (patch.category !== undefined) cols.push(["category", patch.category]);
  if (patch.subcategory !== undefined) cols.push(["subcategory", patch.subcategory]);
  if (patch.tags !== undefined) cols.push(["tags", patch.tags]);
  if (patch.params !== undefined) cols.push(["params", JSON.stringify(patch.params)]);
  if (patch.rating !== undefined) cols.push(["rating", patch.rating]);
  if (patch.reviewNotes !== undefined) cols.push(["review_notes", patch.reviewNotes]);
  if (!cols.length) return before;
  await pool().query(
    `update assets set ${cols.map(([c], i) => `${c} = $${i + 2}`).join(", ")}, updated_at = now() where id = $1`,
    [id, ...cols.map(([, v]) => v)],
  );
  await logEvent(id, "edit", { before: Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof LibraryAsset]])), after: patch });
  const a = await getAsset(id);
  writeManifest(a);
  return a;
}

function bumpVersion(v: string, kind: "version" | "variant") {
  const [maj, min, pat] = v.split(".").map((x) => Number(x) || 0);
  return kind === "version" ? `${maj}.${(min ?? 0) + 1}.0` : `${maj}.${min}.${(pat ?? 0) + 1}`;
}

/** Approve / reject / request changes. Approving as a version or variant links it to its parent. */
export async function reviewAsset(id: string, r: { action: "approve" | "reject" | "request_changes"; rating?: number | null; reason?: string; as: "new" | "version" | "variant"; parentId?: string | null }) {
  const a = await getAsset(id);
  if (r.action === "reject" && !r.reason?.trim()) throw new Error("A rejection needs a reason");
  if (r.action === "approve") {
    let version = a.version;
    let parentId = a.parentId;
    if (r.as !== "new") {
      if (!r.parentId) throw new Error("Choose which asset this is a version or variant of");
      const parent = await getAsset(r.parentId);
      version = bumpVersion(parent.version, r.as);
      parentId = parent.id;
    }
    await pool().query(
      `update assets set status = 'approved', rating = coalesce($2, rating), version = $3, parent_id = $4, rejection_reason = '', updated_at = now() where id = $1`,
      [id, r.rating ?? null, version, parentId],
    );
  } else if (r.action === "reject") {
    await pool().query(`update assets set status = 'rejected', rating = coalesce($2, rating), rejection_reason = $3, updated_at = now() where id = $1`,
      [id, r.rating ?? null, r.reason]);
  } else {
    await pool().query(`update assets set status = 'review', review_notes = $2, updated_at = now() where id = $1`, [id, r.reason ?? ""]);
  }
  await logEvent(id, r.action, r);
  const out = await getAsset(id);
  writeManifest(out);
  return out;
}

export function saveThumbnail(id: string, png: Buffer) {
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) throw new Error("Thumbnail must be a PNG");
  const dir = assetDir(id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "thumbnail.png"), png);
  return pool().query("update assets set thumbnail = true where id = $1", [id]);
}

export const thumbnailPath = (id: string) => {
  const p = join(assetDir(id), "thumbnail.png");
  return existsSync(p) ? p : null;
};
