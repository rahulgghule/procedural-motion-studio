import { useEffect, useMemo, useState } from "react";
import { Check, RefreshCw, Search, Star, X, MessageSquare } from "lucide-react";
import { getAssetDef, type LibraryAsset, type Params } from "@pms/shared";
import { useLibrary } from "../library/LibraryContext";
import { AssetPreview } from "../panels/AssetPreview/AssetPreviewPanel";
import { AssetThumb, CategorySelect } from "../panels/Library/AssetsPanel";
import { ParamsEditor, Row } from "../panels/Inspector/fields";
import { useDialog } from "../ui/Dialog";
import { Segmented } from "../ui/Segmented";
import { CodeCard, CreateWithAi, InstructAi, SimilarList } from "./ReviewAiTools";

type Tab = "review" | "approved" | "rejected";
const TABS: { value: Tab; label: string }[] = [
  { value: "review", label: "Queue" }, { value: "approved", label: "Library" }, { value: "rejected", label: "Rejected" },
];
const catLabel = (c: string) => (c === "object" ? "3D" : c === "2d" ? "2D" : c);

/**
 * Assets workspace = Asset Review. New assets (saved from a scene, later made by AI) wait here.
 * Approve (as new / version / variant), request changes, or reject with a reason. Every action is
 * logged as training data (asset_events) on the server.
 */
export function AssetReviewPage() {
  const library = useLibrary();
  const [tab, setTab] = useState<Tab>("review");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const dialog = useDialog();

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return library.assets.filter((a) => a.status === tab && (cat === "all" || a.category === cat) &&
      (!s || a.name.toLowerCase().includes(s) || a.tags.some((t) => t.includes(s)) || a.category.includes(s)));
  }, [library.assets, tab, q, cat]);
  const inTab = useMemo(() => library.assets.filter((a) => a.status === tab), [library.assets, tab]);
  const counts = { review: 0, approved: 0, rejected: 0 } as Record<Tab, number>;
  for (const a of library.assets) counts[a.status as Tab]++;
  const open = library.get(openId ?? "") ?? list[0];
  useEffect(() => setChecked(new Set()), [tab]);

  const batch = async (action: "approve" | "reject") => {
    const ids = [...checked];
    let reason: string | undefined;
    if (action === "reject") {
      const r = await dialog.prompt({ title: `Reject ${ids.length} asset${ids.length === 1 ? "" : "s"}`, label: "Why? (saved as training data)", confirmText: "Reject" });
      if (!r?.trim()) return;
      reason = r.trim();
    }
    await library.batch(ids, action, reason);
    setChecked(new Set());
  };

  if (library.error) return <div className="review-page"><div className="notice danger">{library.error}</div></div>;
  return (
    <div className="review-page">
      <aside className="review-list">
        <CreateWithAi onCreated={(n) => { setTab("review"); setQ(""); setCat("all"); setOpenId(n.id); }} />
        <Segmented value={tab} onChange={setTab} options={TABS.map((t) => ({ value: t.value, label: `${t.label} ${counts[t.value]}` }))} />
        <div className="lib-filter">
          <CategorySelect assets={inTab} value={cat} onChange={setCat} />
          <div className="search-box"><Search size={13} /><input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
        {checked.size > 0 && (
          <div className="batch-bar">
            <span>{checked.size} selected</span>
            {tab !== "approved" && <button className="btn small-btn" onClick={() => void batch("approve")}><Check size={12} /> Approve</button>}
            {tab !== "rejected" && <button className="btn small-btn danger" onClick={() => void batch("reject")}><X size={12} /> Reject</button>}
          </div>
        )}
        <div className="review-rows">
          {list.map((a) => (
            <div key={a.id} className={`review-row ${open?.id === a.id ? "on" : ""}`} onClick={() => setOpenId(a.id)}>
              <input type="checkbox" checked={checked.has(a.id)} onClick={(e) => e.stopPropagation()}
                onChange={(e) => setChecked((s) => { const n = new Set(s); if (e.target.checked) n.add(a.id); else n.delete(a.id); return n; })} />
              <AssetThumb a={a} />
              <div className="review-row-text">
                <div className="asset-name">{a.name}</div>
                <div className="muted small">{catLabel(a.category)} · v{a.version} · {a.source === "ai" ? "AI" : a.source}{a.rating ? ` · ★ ${a.rating}` : ""}{a.similar?.length ? ` · ${Math.round(a.similar[0]!.score * 100)}% like ${library.get(a.similar[0]!.id)?.name ?? "another"}` : ""}</div>
              </div>
            </div>
          ))}
          {list.length === 0 && <div className="empty-hint">{tab === "review" ? "Nothing waiting for review. Save a layer, background or camera move from a scene (Inspector → Save to library) and it appears here." : "Nothing here."}</div>}
        </div>
      </aside>
      {open ? <ReviewDetail key={open.id} a={open} onOpen={(id) => { setTab("review"); setOpenId(id); }} /> : <div className="review-detail"><div className="empty-hint">Select an asset.</div></div>}
    </div>
  );
}

function ReviewDetail({ a, onOpen }: { a: LibraryAsset; onOpen: (id: string) => void }) {
  const library = useLibrary();
  const dialog = useDialog();
  const def = getAssetDef(a.base);
  const [params, setParams] = useState<Params>(a.params);
  const [meta, setMeta] = useState({ name: a.name, description: a.description, category: a.category, subcategory: a.subcategory, tags: a.tags.join(", "), reviewNotes: a.reviewNotes });
  const [rating, setRating] = useState<number | null>(a.rating);
  const [as, setAs] = useState<"new" | "version" | "variant">("new");
  const [parentId, setParentId] = useState<string>(a.parentId ?? "");
  // Versions/variants: same built-in base, or (AI code assets) any approved asset of the same category.
  const parents = library.assets.filter((x) => x.id !== a.id && x.status === "approved" && (x.base === a.base || (!!a.hasCode && x.category === a.category)));
  const family = library.assets.filter((x) => x.id !== a.id && (x.parentId === a.id || (a.parentId && (x.id === a.parentId || x.parentId === a.parentId))));
  const tags = meta.tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
  const dirty = JSON.stringify(params) !== JSON.stringify(a.params) || meta.name !== a.name || meta.description !== a.description ||
    meta.category !== a.category || meta.subcategory !== a.subcategory || tags.join(",") !== a.tags.join(",") || meta.reviewNotes !== a.reviewNotes || rating !== a.rating;

  const save = () => library.update(a.id, { ...meta, name: meta.name.trim() || a.name, tags, params, rating });
  const act = async (action: "approve" | "reject" | "request_changes") => {
    let reason: string | undefined;
    if (action !== "approve") {
      const r = await dialog.prompt({ title: action === "reject" ? "Reject asset" : "Request changes",
        label: action === "reject" ? "Why is it rejected? (required, saved as training data)" : "What should change?", confirmText: action === "reject" ? "Reject" : "Send back" });
      if (r === null || (action === "reject" && !r.trim())) return;
      reason = r.trim();
    }
    if (dirty && !(await save())) return;
    await library.review(a.id, { action, rating, reason, as, parentId: as === "new" ? null : parentId || null });
  };

  return (
    <div className="review-detail">
      <div className="review-main">
        <AssetPreview assetId={a.id} params={params} className="review-preview" />
        <div className="review-params">
          <div className="group-title">Parameters (code) · {def?.name ?? a.base}</div>
          {def ? <ParamsEditor defs={def.params} values={params} onChange={(k, v) => setParams((p) => ({ ...p, [k]: v }))} /> : <div className="empty-hint">Unknown base asset "{a.base}".</div>}
        </div>
        {a.hasCode && <CodeCard a={a} />}
      </div>
      <div className="review-side">
        <div className="group">
          <div className="group-title">Details</div>
          <Row label="Name"><input className="input" value={meta.name} maxLength={80} onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></Row>
          <Row label="Description"><textarea className="input textarea" rows={3} maxLength={1000} value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></Row>
          <Row label="Category"><input className="input" value={meta.category} maxLength={40} onChange={(e) => setMeta({ ...meta, category: e.target.value })} /></Row>
          <Row label="Subcategory"><input className="input" value={meta.subcategory} maxLength={40} placeholder="e.g. planets, titles" onChange={(e) => setMeta({ ...meta, subcategory: e.target.value })} /></Row>
          <Row label="Tags"><input className="input" value={meta.tags} placeholder="comma, separated" onChange={(e) => setMeta({ ...meta, tags: e.target.value })} /></Row>
          <Row label="Rating">
            <div className="rating-row">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button key={n} className={`rating-btn ${rating !== null && n <= rating ? "on" : ""}`} onClick={() => setRating(rating === n ? null : n)} title={`${n}/10`}>{n}</button>
              ))}
            </div>
          </Row>
          <Row label="Notes"><textarea className="input textarea" rows={2} maxLength={2000} value={meta.reviewNotes} onChange={(e) => setMeta({ ...meta, reviewNotes: e.target.value })} /></Row>
          <div className="muted small">v{a.version} · {a.source} · base "{a.base}" · updated {new Date(a.updatedAt).toLocaleString()}</div>
          {a.status === "rejected" && a.rejectionReason && <div className="notice danger">Rejected: {a.rejectionReason}</div>}
          <div className="btn-row">
            <button className="btn" disabled={!dirty} onClick={() => void save()}>Save changes</button>
            <button className="btn" title="Render the thumbnail again" onClick={() => void library.regenerateThumbnail(a.id)}><RefreshCw size={12} /> Thumbnail</button>
          </div>
        </div>
        <div className="group">
          <div className="group-title">Decision</div>
          <Row label="Approve as">
            <Segmented value={as} onChange={setAs} options={[{ value: "new", label: "New" }, { value: "version", label: "Version" }, { value: "variant", label: "Variant" }]} />
          </Row>
          {as !== "new" && (
            <Row label={as === "version" ? "Version of" : "Variant of"}>
              <select className="input" value={parentId} onChange={(e) => setParentId(e.target.value)}>
                <option value="">Choose…</option>
                {parents.map((p) => <option key={p.id} value={p.id}>{p.name} (v{p.version})</option>)}
              </select>
            </Row>
          )}
          <div className="btn-row">
            <button className="btn primary" disabled={as !== "new" && !parentId} onClick={() => void act("approve")}><Check size={13} /> {a.status === "approved" ? "Re-approve" : "Approve"}</button>
            {a.status !== "rejected" && <button className="btn" onClick={() => void act("request_changes")}><MessageSquare size={13} /> Request changes</button>}
            {a.status !== "rejected" && <button className="btn danger" onClick={() => void act("reject")}><X size={13} /> Reject</button>}
          </div>
          <div className="empty-hint">Rating is one signal, not the only one: notes, reasons and edits are all kept as training data for future AI asset generation.</div>
        </div>
        <SimilarList a={a} onDecide={(d) => void library.review(a.id, { action: d.action, rating, reason: d.reason, as: d.as, parentId: d.parentId ?? null })} />
        {a.hasCode && <InstructAi a={a} onCreated={(n) => onOpen(n.id)} />}
        {family.length > 0 && (
          <div className="group">
            <div className="group-title">Versions and variants</div>
            {family.map((f) => <div key={f.id} className="muted small"><Star size={10} /> {f.name} · v{f.version} · {f.status}</div>)}
          </div>
        )}
      </div>
    </div>
  );
}
