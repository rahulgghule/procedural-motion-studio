import { useEffect, useRef, useState } from "react";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { ChevronDown, ChevronsDownUp, Columns2, Maximize2, Minimize2, Rows2, X } from "lucide-react";
import { useEditor } from "../editor/EditorContext";
import { MAX_PANELS, PANEL_TYPES, type PanelNode, type PanelType, type SplitDir } from "./layoutTree";
import { PANELS } from "./panelRegistry";
import type { LayoutApi } from "./useLayout";

/** Below this size a panel switches to compact mode: icon + X in the header, "too small" body. */
const TINY_W = 220;
const TINY_H = 120;

/** One dock area: header (type dropdown + split/collapse/close) and the panel body. */
export function PanelFrame(props: {
  panel: PanelNode;
  /** Direction of the parent split (decides how a collapsed panel is drawn). */
  orient?: SplitDir;
  total: number;
  collapsible: boolean;
  api: LayoutApi;
  maximized?: boolean;
}) {
  const { panel, api } = props;
  const ed = useEditor();
  const active = ed.activePanel?.id === panel.id;
  const def = PANELS[panel.type];
  const Icon = def.icon;
  const full = props.total >= MAX_PANELS;
  const canClose = props.total > 1;
  const ref = useRef<HTMLElement>(null);
  const [tiny, setTiny] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const r = e!.contentRect;
      setTiny(r.width < TINY_W || r.height < TINY_H);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [panel.collapsed]);

  if (panel.collapsed) {
    return (
      <button
        className={`area collapsed ${props.orient === "row" ? "vertical" : "horizontal"}`}
        onClick={() => api.toggleCollapse(panel.id)}
        title={`Expand ${def.label}`}
      >
        <Icon size={14} strokeWidth={1.75} />
        <span className="area-collapsed-label">{def.label}</span>
      </button>
    );
  }

  const closeBtn = (
    <button className="icon-btn danger close-btn" disabled={!canClose} title={canClose ? "Remove panel" : "The last panel can't be removed"}
      onClick={() => api.close(panel.id)}><X size={14} strokeWidth={1.75} /></button>
  );

  const maxBtn = (
    <button className={`icon-btn ${props.maximized ? "on" : ""}`} title={props.maximized ? "Restore (Ctrl+Space)" : "Maximize (Ctrl+Space)"}
      onClick={() => api.toggleMaximize(panel.id)}>
      {props.maximized ? <Minimize2 size={14} strokeWidth={1.75} /> : <Maximize2 size={14} strokeWidth={1.75} />}
    </button>
  );

  return (
    <section className={`area ${tiny ? "tiny" : ""} ${active ? "active" : ""}`} ref={ref}
      onPointerDownCapture={() => { if (!active) ed.setActivePanel({ id: panel.id, type: panel.type }); }}>
      <header className="area-header" onDoubleClick={(e) => e.target === e.currentTarget && api.toggleMaximize(panel.id)}>
        <label className="area-type" title={`${def.label}: change panel type`}>
          <Icon size={14} strokeWidth={1.75} className="area-type-icon" />
          <select value={panel.type} onChange={(e) => api.setType(panel.id, e.target.value as PanelType)}>
            {PANEL_TYPES.map((t) => <option key={t} value={t}>{PANELS[t].label}</option>)}
          </select>
          <ChevronDown size={12} className="area-type-caret" />
        </label>
        <div className="spacer" />
        {props.maximized ? maxBtn : (
          <>
            <div className="area-actions">
              <button className="icon-btn split-btn" disabled={full} title={full ? `Maximum ${MAX_PANELS} panels` : "Split right (duplicate)"}
                onClick={() => api.split(panel.id, "row")}><Columns2 size={14} strokeWidth={1.75} /></button>
              <button className="icon-btn split-btn" disabled={full} title={full ? `Maximum ${MAX_PANELS} panels` : "Split down (duplicate)"}
                onClick={() => api.split(panel.id, "column")}><Rows2 size={14} strokeWidth={1.75} /></button>
              <button className="icon-btn collapse-btn" disabled={!props.collapsible} title={props.collapsible ? "Collapse" : "Can't collapse the only open panel here"}
                onClick={() => api.toggleCollapse(panel.id)}><ChevronsDownUp size={14} strokeWidth={1.75} /></button>
              {maxBtn}
            </div>
            {closeBtn}
          </>
        )}
      </header>
      <div className="area-body">
        {tiny ? (
          <div className="too-small">
            <span>Too small</span>
            {canClose && <button className="btn small-btn" onClick={() => api.close(panel.id)}><X size={12} /> Remove</button>}
          </div>
        ) : (
          <ErrorBoundary key={panel.type} label={def.label}><def.Component /></ErrorBoundary>
        )}
      </div>
    </section>
  );
}
