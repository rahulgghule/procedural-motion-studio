import { useState } from "react";
import { ChevronDown, LayoutGrid, LayoutTemplate, RotateCcw, Save, Trash2 } from "lucide-react";
import { LAYOUT_PRESETS } from "../dock/presets";
import type { LayoutApi } from "../dock/useLayout";
import { Popover } from "../ui/Popover";

/** Top-bar "Layouts" menu: presets, saved layouts (apply/delete), save current, reset to default. */
export function LayoutMenu({ api }: { api: LayoutApi }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  return (
    <Popover
      title="Workspace layouts"
      buttonClassName="tb-btn"
      width={280}
      button={<><LayoutTemplate size={15} strokeWidth={1.75} /><span>Layouts</span><ChevronDown size={13} className="caret" /></>}
    >
      {(close) => (
        <>
          <div className="menu-label">Presets</div>
          {Object.entries(LAYOUT_PRESETS).map(([key, p]) => (
            <button key={key} className="menu-item" onClick={() => { api.applyPreset(key); close(); }}>
              <LayoutGrid size={14} strokeWidth={1.75} />
              <span className="menu-text">{p.label}<small>{p.hint}</small></span>
            </button>
          ))}

          <div className="menu-sep" />
          <div className="menu-label">Saved layouts</div>
          {api.saved.length === 0 && <div className="menu-empty">No saved layouts yet</div>}
          {api.saved.map((s) => (
            <div key={s.id} className="menu-item-row">
              <button className="menu-item" onClick={() => { api.applySaved(s.id); close(); }}>
                <LayoutTemplate size={14} strokeWidth={1.75} />
                <span className="menu-text">{s.name}</span>
              </button>
              <button className="icon-btn danger" title={`Delete "${s.name}"`} onClick={() => api.deleteSaved(s.id)}>
                <Trash2 size={13} strokeWidth={1.75} />
              </button>
            </div>
          ))}

          <form
            className="menu-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) { setError("Enter a name first"); return; }
              api.saveCurrent(name);
              setName("");
              setError("");
            }}
          >
            <input className="input" placeholder="Name this layout" value={name} maxLength={40}
              onChange={(e) => { setName(e.target.value); setError(""); }} />
            <button className="btn" type="submit" title="Save the current layout"><Save size={13} strokeWidth={1.75} /> Save</button>
          </form>
          {error && <div className="menu-error">{error}</div>}

          <div className="menu-sep" />
          <button className="menu-item" onClick={() => { api.resetDefault(); close(); }}>
            <RotateCcw size={14} strokeWidth={1.75} />
            <span className="menu-text">Reset to default</span>
          </button>
        </>
      )}
    </Popover>
  );
}
