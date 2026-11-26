import { useMemo, useState } from "react";
import { Box, Camera, Circle, CircleDot, Earth, Globe, Image, Minus, Orbit, Plus, Search, Sparkles, Square, Star, Torus, Type } from "lucide-react";
import type { LibraryAsset } from "@pms/shared";
import { api } from "../../api/client";
import { useEditor } from "../../editor/EditorContext";
import { useLibrary } from "../../library/LibraryContext";
import { ASSET_MIME } from "../SceneViewer/SceneViewer";

const ICON: Record<string, typeof Box> = {
  earth: Earth, planet: Globe, sphere: Circle, box: Box, torus: Torus, ring: Orbit, starfield: Sparkles, nebula: Image, solid: Square,
  dust: CircleDot, text: Type, rect: Square, circle: Circle, line: Minus,
};
const CATS: { id: string; label: string }[] = [
  { id: "object", label: "3D" }, { id: "2d", label: "2D" }, { id: "background", label: "Backgrounds" },
  { id: "particles", label: "Particles" }, { id: "camera", label: "Cameras" },
];

/** Category dropdown options with counts: All, the built-in categories, then any custom categories in use. */
export function categoryOptions(assets: LibraryAsset[]): { id: string; label: string }[] {
  const count = (id: string) => assets.filter((a) => a.category === id).length;
  const custom = [...new Set(assets.map((a) => a.category))].filter((c) => c && !CATS.some((x) => x.id === c)).sort();
  return [
    { id: "all", label: `All (${assets.length})` },
    ...CATS.map((c) => ({ id: c.id, label: `${c.label} (${count(c.id)})` })),
    ...custom.map((c) => ({ id: c, label: `${c[0]!.toUpperCase()}${c.slice(1)} (${count(c)})` })),
  ];
}

export function CategorySelect({ assets, value, onChange }: { assets: LibraryAsset[]; value: string; onChange: (v: string) => void }) {
  const opts = categoryOptions(assets);
  return (
    <select className="input cat-select" value={opts.some((o) => o.id === value) ? value : "all"} title="Category" onChange={(e) => onChange(e.target.value)}>
      {opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </select>
  );
}

export function AssetThumb({ a, size = 22 }: { a: LibraryAsset; size?: number }) {
  const library = useLibrary();
  const I = a.category === "camera" ? Camera : ICON[a.base] ?? Box;
  return (
    <div className="asset-thumb">
      {a.thumbnail ? <img src={api.thumbnailUrl(a.id, library.thumbKey(a.id))} alt="" draggable={false} /> : <I size={size} strokeWidth={1.4} />}
      {a.category === "camera" && a.thumbnail && <span className="thumb-badge"><Camera size={10} /></span>}
    </div>
  );
}

/** Approved library assets. Click = inspect, double-click or + = add to the active scene, drag into the viewport. */
export function AssetsPanel() {
  const ed = useEditor();
  const library = useLibrary();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return library.assets.filter((a) => a.status === "approved" && (cat === "all" || a.category === cat) &&
      (!s || a.name.toLowerCase().includes(s) || a.description.toLowerCase().includes(s) || a.tags.some((t) => t.toLowerCase().includes(s))));
  }, [library.assets, q, cat]);
  const inReview = library.assets.filter((a) => a.status === "review").length;
  const approved = useMemo(() => library.assets.filter((a) => a.status === "approved"), [library.assets]);

  if (library.error) return <div className="panel-scroll"><div className="notice danger">{library.error}</div></div>;
  return (
    <div className="panel-scroll">
      <div className="lib-filter">
        <CategorySelect assets={approved} value={cat} onChange={setCat} />
        <div className="search-box">
          <Search size={13} />
          <input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        </div>
      </div>
      {inReview > 0 && <div className="empty-hint">{inReview} asset{inReview === 1 ? "" : "s"} waiting in Asset Review (Assets tab).</div>}
      <div className="asset-grid">
        {list.map((a) => (
          <div key={a.id} className={`asset-card ${ed.selection.kind === "asset" && ed.selection.assetId === a.id ? "on" : ""}`} title={a.description}
            draggable onDragStart={(e) => { e.dataTransfer.setData(ASSET_MIME, a.id); e.dataTransfer.effectAllowed = "copy"; }}
            onClick={() => { ed.select({ kind: "asset", assetId: a.id }); ed.setPreviewAsset(a.id); }}
            onDoubleClick={() => ed.actions.addAsset(a.id)}>
            <AssetThumb a={a} />
            <div className="asset-name">{a.name}</div>
            <div className="asset-cat">
              {a.category === "object" ? "3D" : a.category === "2d" ? "2D" : a.category}
              {a.rating ? <span className="rating-mini"><Star size={9} /> {a.rating}</span> : null}
            </div>
            <button className="icon-btn asset-add" title="Add to the active scene" onClick={(e) => { e.stopPropagation(); ed.actions.addAsset(a.id); }}><Plus size={13} /></button>
          </div>
        ))}
        {list.length === 0 && !library.loading && <div className="empty-hint">No approved assets match.</div>}
      </div>
    </div>
  );
}
