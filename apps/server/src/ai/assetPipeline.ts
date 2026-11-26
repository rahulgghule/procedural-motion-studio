import { sandboxTest, type SandboxResult } from "@pms/rendering";
import {
  CodeAssetDraftSchema, findSimilar, getAssetDef, validateAssetCode, type CodeAssetDraft, type LibraryAsset, type SimilarityInput,
} from "@pms/shared";
import { config } from "../config";
import { codeFile, createCodeAsset, listAssets, logAssetEvent, saveThumbnail, setPhash, setSimilar } from "../library/store";

/**
 * Every new code asset (from the Creative agent, "Instruct AI", or a manual import) goes through:
 * schema + safety check → sandbox render in the headless browser → stored in Asset Review with its
 * thumbnail → similarity check against the library. Failures throw PipelineError with a message that
 * can be sent back to the model for an automatic fix.
 */
export class PipelineError extends Error {
  constructor(public stage: "schema" | "safety" | "sandbox", message: string) { super(message); }
}

export function checkDraft(raw: unknown): CodeAssetDraft {
  const p = CodeAssetDraftSchema.safeParse(raw);
  if (!p.success) throw new PipelineError("schema", p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const d = p.data;
  const problems = validateAssetCode(d.code);
  for (const prm of d.params) {
    if (prm.type === "number" && (prm.min > prm.max || prm.default < prm.min || prm.default > prm.max)) problems.push(`Param "${prm.key}": default must be within min..max`);
    if (prm.type === "select" && !prm.options.some((o) => o.value === prm.default)) problems.push(`Param "${prm.key}": default must be one of the options`);
  }
  if (new Set(d.params.map((x) => x.key)).size !== d.params.length) problems.push("Param keys must be unique");
  if (problems.length) throw new PipelineError("safety", problems.join("; "));
  return d;
}

export async function sandbox(draft: CodeAssetDraft, version = "1.0.0"): Promise<SandboxResult> {
  const def = { name: draft.name, description: draft.description, category: draft.category, space: draft.space, tags: draft.tags, params: draft.params };
  const r = await sandboxTest(config.webUrl, { id: `t${Date.now().toString(36)}`, version, def, code: draft.code });
  if (!r.ok) throw new PipelineError("sandbox", r.error ?? "Sandbox test failed");
  return r;
}

function similarityInput(a: LibraryAsset): SimilarityInput {
  const def = getAssetDef(a.base);
  return { id: a.id, name: a.name, description: a.description, category: a.category, tags: a.tags, paramKeys: (def?.params ?? []).map((p) => p.key),
    code: a.hasCode ? codeFile(a.id) : null, phash: a.phash ?? null };
}

/** Recompute the similarity list of one asset against every non-rejected library asset. */
export async function updateSimilarity(asset: LibraryAsset) {
  const all = (await listAssets({})).filter((x) => x.status !== "rejected");
  const similar = findSimilar(similarityInput(asset), all.map(similarityInput));
  await setSimilar(asset.id, similar);
  return similar;
}

/** Store a draft that already passed the sandbox: Asset Review row, thumbnail, visual hash, similarity. */
export async function storeTested(draft: CodeAssetDraft, test: SandboxResult, meta: { prompt: string; brief?: string; attempts?: number; parentId?: string | null; version?: string }) {
  const asset = await createCodeAsset({ draft, parentId: meta.parentId ?? null, prompt: meta.prompt, version: meta.version });
  if (test.thumbnail) await saveThumbnail(asset.id, Buffer.from(test.thumbnail.slice(test.thumbnail.indexOf(",") + 1), "base64"));
  if (test.phash) await setPhash(asset.id, test.phash);
  await logAssetEvent(asset.id, "sandbox_passed", { warnings: test.warnings, msPerFrame: test.msPerFrame, brief: meta.brief, attempts: meta.attempts });
  const similar = await updateSimilarity({ ...asset, phash: test.phash ?? null, hasCode: true });
  return { asset: { ...asset, thumbnail: !!test.thumbnail, phash: test.phash ?? null, similar }, warnings: test.warnings };
}

export async function ingestCodeAsset(raw: unknown, meta: { prompt: string; parentId?: string | null; version?: string }) {
  const draft = checkDraft(raw);
  return storeTested(draft, await sandbox(draft, meta.version), meta);
}
