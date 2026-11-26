import { registerCodeAsset, unregisterCodeAsset } from "@pms/engine";
import { codeAssetToDef, registerAssetDef, unregisterAssetDef, type CodeAssetRecord } from "@pms/shared";

/**
 * Loads library code assets (v0.5) into this page: their definitions (params, category) for the
 * editor and their code for the engine. Used by the editor and by the headless render page, so a
 * scene that uses an AI-made asset looks the same in preview and in export.
 */
const loaded = new Map<string, string>(); // id → version + code length (skip unchanged)

export async function loadCodeAssets(fetchJson: (url: string) => Promise<unknown> = (u) => fetch(u).then((r) => r.json())): Promise<{ changed: boolean; errors: Record<string, string> }> {
  const list = (await fetchJson("/api/library/code")) as CodeAssetRecord[] | { error: string };
  if (!Array.isArray(list)) return { changed: false, errors: {} };
  let changed = false;
  const errors: Record<string, string> = {};
  const seen = new Set<string>();
  for (const a of list) {
    seen.add(a.id);
    const sig = `${a.version}:${a.code.length}:${a.code.slice(0, 64)}`;
    registerAssetDef(codeAssetToDef(a.id, a.def, a.version));
    if (loaded.get(a.id) === sig) continue;
    const err = registerCodeAsset(a.id, a.code);
    if (err) errors[a.id] = err;
    loaded.set(a.id, sig);
    changed = true;
  }
  for (const id of [...loaded.keys()]) {
    if (!seen.has(id)) { unregisterCodeAsset(id); unregisterAssetDef(id); loaded.delete(id); changed = true; }
  }
  return { changed, errors };
}
