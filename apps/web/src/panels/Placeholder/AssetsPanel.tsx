import { Library, Search } from "lucide-react";

/** Asset library placeholder until v0.3 (search, thumbnails, drag and drop). */
export function AssetsPanel() {
  return (
    <div className="panel-scroll">
      <div className="search-box"><Search size={13} /><span>Search assets…</span></div>
      <div className="skeleton-grid">
        {Array.from({ length: 9 }, (_, i) => <div key={i} className="skeleton-thumb" />)}
      </div>
      <div className="empty-state">
        <Library size={22} strokeWidth={1.5} />
        <div className="empty-title">Asset library</div>
        <div className="muted">Thumbnails, search, folders and drag and drop arrive in v0.3.</div>
      </div>
    </div>
  );
}
