import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createDocRuntime } from "@pms/engine";
import type { LibraryAsset, Params } from "@pms/shared";
import { api } from "../api/client";
import { useToast } from "../ui/Toast";
import { previewDoc } from "./previewDoc";
import { loadCodeAssets } from "./codeRegistry";
import { dhashFromSource, dhashFromUrl } from "./phash";

export interface LibraryStore {
  assets: LibraryAsset[];
  loading: boolean;
  /** Set when the library can't load (e.g. database not set up). */
  error?: string;
  refresh: () => Promise<void>;
  get: (id: string) => LibraryAsset | undefined;
  create: (a: { name: string; base: string; params: Params; description?: string; tags?: string[]; source?: "user" | "promoted" }) => Promise<LibraryAsset | null>;
  update: (id: string, patch: Parameters<typeof api.libraryUpdate>[1]) => Promise<LibraryAsset | null>;
  review: (id: string, r: Parameters<typeof api.libraryReview>[1]) => Promise<LibraryAsset | null>;
  batch: (ids: string[], action: "approve" | "reject", reason?: string) => Promise<void>;
  /** Changes when a thumbnail is re-rendered (cache-buster for <img>). */
  thumbKey: (id: string) => string;
  /** Changes whenever library code assets (v0.5) are (re)loaded: viewers redraw so new code shows. */
  codeVersion: number;
  /** Compile errors of code assets, by id. */
  codeErrors: Record<string, string>;
  reloadCode: () => Promise<void>;
  regenerateThumbnail: (id: string) => Promise<void>;
}

const Ctx = createContext<LibraryStore | null>(null);
export function useLibrary(): LibraryStore {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLibrary outside LibraryProvider");
  return v;
}

/** Renders a code asset to a 320×200 PNG (off-screen WebGL, then the context is released). */
export async function renderThumbnail(base: string, params: Params): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const { doc, thumbAt } = previewDoc(base, params, true);
  const rt = createDocRuntime({ canvas, width: 320, height: 200, quality: "preview", preserveDrawingBuffer: true }, doc);
  try {
    await document.fonts?.ready;
    rt.renderAt(Math.max(0, thumbAt - 0.5));
    rt.renderAt(thumbAt);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Thumbnail failed"))), "image/png"));
  } finally {
    rt.dispose();
    rt.renderer.forceContextLoss();
  }
}

/** Library state for the whole app + automatic thumbnails for assets that have none. */
export function LibraryProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [assets, setAssets] = useState<LibraryAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const busy = useRef(new Set<string>());
  const [codeVersion, setCodeVersion] = useState(0);
  const [codeErrors, setCodeErrors] = useState<Record<string, string>>({});

  const reloadCode = useCallback(async () => {
    try {
      const r = await loadCodeAssets();
      if (r.changed) setCodeVersion((v) => v + 1);
      setCodeErrors(r.errors);
    } catch { /* the library may be offline; built-ins still work */ }
  }, []);

  const refresh = useCallback(async () => {
    try {
      await reloadCode();
      setAssets(await api.library());
      setError(undefined);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [reloadCode]);
  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(t);
  }, [refresh]);

  const upsert = (a: LibraryAsset) => setAssets((l) => (l.some((x) => x.id === a.id) ? l.map((x) => (x.id === a.id ? a : x)) : [a, ...l]));

  const regenerateThumbnail = useCallback(async (id: string) => {
    const a = assets.find((x) => x.id === id);
    if (!a || busy.current.has(id)) return;
    busy.current.add(id);
    try {
      const blob = await renderThumbnail(a.base, a.params);
      await api.libraryThumbnail(id, blob);
      const phash = dhashFromSource(await createImageBitmap(blob));
      await api.libraryPhash(id, phash).catch(() => undefined);
      setThumbs((t) => ({ ...t, [id]: String(Date.now()) }));
      setAssets((l) => l.map((x) => (x.id === id ? { ...x, thumbnail: true, phash } : x)));
    } catch {
      /* keep the icon fallback */
    } finally {
      busy.current.delete(id);
    }
  }, [assets]);

  // Visual fingerprints for the similarity check: one missing hash at a time, from the existing thumbnail.
  useEffect(() => {
    const next = assets.find((a) => a.thumbnail && !a.phash && !busy.current.has(`h:${a.id}`));
    if (!next) return;
    const t = window.setTimeout(() => {
      busy.current.add(`h:${next.id}`);
      void dhashFromUrl(api.thumbnailUrl(next.id, "0"))
        .then((phash) => api.libraryPhash(next.id, phash).then(() => setAssets((l) => l.map((x) => (x.id === next.id ? { ...x, phash } : x)))))
        .catch(() => undefined);
    }, 400);
    return () => window.clearTimeout(t);
  }, [assets]);

  // One missing thumbnail at a time, in the background.
  useEffect(() => {
    const next = assets.find((a) => !a.thumbnail && !busy.current.has(a.id));
    if (!next) return;
    const t = window.setTimeout(() => void regenerateThumbnail(next.id), 150);
    return () => window.clearTimeout(t);
  }, [assets, regenerateThumbnail]);

  const wrap = useCallback(async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | null> => {
    try {
      const r = await fn();
      if (ok) toast.show(ok, "success");
      return r;
    } catch (e) {
      toast.show((e as Error).message, "error");
      return null;
    }
  }, [toast]);

  const value = useMemo<LibraryStore>(() => ({
    assets, loading, error, refresh,
    get: (id) => assets.find((a) => a.id === id),
    create: async (a) => {
      const r = await wrap(() => api.libraryCreate(a), `"${a.name}" sent to Asset Review`);
      if (r) upsert(r);
      return r;
    },
    update: async (id, patch) => {
      const r = await wrap(() => api.libraryUpdate(id, patch));
      if (r) { upsert(r); if (patch.params) void api.libraryThumbnail(id, await renderThumbnail(r.base, r.params)).then(() => setThumbs((t) => ({ ...t, [id]: String(Date.now()) }))); }
      return r;
    },
    review: async (id, rv) => {
      const label = rv.action === "approve" ? "Approved" : rv.action === "reject" ? "Rejected" : "Sent back for changes";
      const r = await wrap(() => api.libraryReview(id, rv), label);
      if (r) upsert(r);
      return r;
    },
    batch: async (ids, action, reason) => {
      const r = await wrap(() => api.libraryBatchReview(ids, action, reason), `${ids.length} asset${ids.length === 1 ? "" : "s"} ${action === "approve" ? "approved" : "rejected"}`);
      if (r) r.forEach(upsert);
    },
    thumbKey: (id) => thumbs[id] ?? "0",
    codeVersion, codeErrors, reloadCode,
    regenerateThumbnail,
  }), [assets, loading, error, refresh, wrap, thumbs, regenerateThumbnail, codeVersion, codeErrors, reloadCode]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
