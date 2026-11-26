import { useMemo, useState } from "react";
import { Box, Circle, CircleDot, Earth, Globe, Image, Orbit, Plus, Search, Sparkles, Square, Torus } from "lucide-react";
import { ASSETS, type AssetCategory } from "@pms/shared";
import { useEditor } from "../../editor/EditorContext";
import { ASSET_MIME } from "../SceneViewer/SceneViewer";

const ICON: Record<string, typeof Box> = {
  earth: Earth, planet: Globe, sphere: Circle, box: Box, torus: Torus, ring: Orbit, starfield: Sparkles, nebula: Image, solid: Square, dust: CircleDot,
};
const CATS: { id: AssetCategory | "all"; label: string }[] = [
  { id: "all", label: "All" }, { id: "object", label: "Objects" }, { id: "background", label: "Backgrounds" }, { id: "particles", label: "Particles" },
];

/**
 * Built-in assets (v0.2). Click = preview, + = add to the current scene, drag
 * objects into the viewport. The full library with thumbnails and Asset Review arrives in v0.3.
 */
export function AssetsPanel() {
  const ed = useEditor();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<AssetCategory | "all">("all");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return ASSETS.filter((a) => (cat === "all" || a.category === cat) &&
      (!s || a.name.toLowerCase().includes(s) || a.tags.some((t) => t.includes(s))));
  }, [q, cat]);

  return (
    <div className="panel-scroll">
      <div className="search-box">
        <Search size={13} />
        <input placeholder="Search assets…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      </div>
      <div className="chip-row">
        {CATS.map((c) => <button key={c.id} className={`chip-btn ${cat === c.id ? "on" : ""}`} onClick={() => setCat(c.id)}>{c.label}</button>)}
      </div>
      <div className="asset-grid">
        {list.map((a) => {
          const I = ICON[a.id] ?? Box;
          return (
            <div key={a.id} className={`asset-card ${ed.previewAsset === a.id ? "on" : ""}`} title={a.description}
              draggable={a.category === "object"}
              onDragStart={(e) => { e.dataTransfer.setData(ASSET_MIME, a.id); e.dataTransfer.effectAllowed = "copy"; }}
              onClick={() => ed.setPreviewAsset(a.id)}
              onDoubleClick={() => ed.actions.addAsset(a.id)}>
              <div className="asset-thumb"><I size={22} strokeWidth={1.4} /></div>
              <div className="asset-name">{a.name}</div>
              <div className="asset-cat">{a.category}</div>
              <button className="icon-btn asset-add" title={a.category === "object" ? "Add to scene" : `Use in scene`}
                onClick={(e) => { e.stopPropagation(); ed.actions.addAsset(a.id); }}><Plus size={13} /></button>
            </div>
          );
        })}
        {list.length === 0 && <div className="empty-hint">No assets match "{q}".</div>}
      </div>
      <div className="empty-hint">Double-click or + to add. Drag objects into the viewport. Thumbnails, folders and Asset Review arrive in v0.3.</div>
    </div>
  );
}
