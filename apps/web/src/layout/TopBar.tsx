import { Maximize, Redo2, Sparkles, Undo2, Upload } from "lucide-react";
import type { LayoutApi } from "../dock/useLayout";
import { useProject } from "../project/ProjectContext";
import { BrandLogo } from "../ui/Icon";
import { LayoutMenu } from "./LayoutMenu";
import { MenuBar } from "./MenuBar";
import { ProjectMenu } from "./ProjectMenu";

export type WorkspaceId = "plan" | "edit" | "assets" | "review" | "render";
export const WORKSPACES: { id: WorkspaceId; label: string; arrives?: string }[] = [
  { id: "plan", label: "Plan", arrives: "v0.6" },
  { id: "edit", label: "Edit" },
  { id: "assets", label: "Assets" },
  { id: "review", label: "Review", arrives: "v0.7" },
  { id: "render", label: "Render", arrives: "v0.6" },
];

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

/**
 * Top bar. Left = logo, menu bar, project. Centre = workspace tabs.
 * Right = undo/redo, layouts, AI status, full screen | Export.
 */
export function TopBar(props: {
  workspace: WorkspaceId;
  onWorkspace: (w: WorkspaceId) => void;
  layout: LayoutApi;
  reviewCount?: number;
  onExport: () => void;
  exportBusy: boolean;
  exportPct: number;
}) {
  const store = useProject();
  return (
    <header className="topbar">
      <div className="tb-left">
        <BrandLogo className="tb-logo" />
        <MenuBar layout={props.layout} />
        <span className="tb-divider" />
        <ProjectMenu />
      </div>

      <nav className="tb-tabs" aria-label="Workspaces">
        {WORKSPACES.map((w) => (
          <button key={w.id} className={`tb-tab ${props.workspace === w.id ? "active" : ""}`} onClick={() => props.onWorkspace(w.id)}
            title={w.arrives ? `${w.label} workspace (arrives in ${w.arrives})` : `${w.label} workspace`}>
            {w.label}
            {w.id === "assets" && !!props.reviewCount && <span className="tb-badge" title={`${props.reviewCount} waiting for review`}>{props.reviewCount}</span>}
          </button>
        ))}
      </nav>

      <div className="tb-right">
        <button className="tb-icon" title="Undo (Ctrl+Z)" disabled={!store.canUndo} onClick={store.undo}><Undo2 size={16} strokeWidth={1.75} /></button>
        <button className="tb-icon" title="Redo (Ctrl+Y)" disabled={!store.canRedo} onClick={store.redo}><Redo2 size={16} strokeWidth={1.75} /></button>
        <span className="tb-divider" />
        {props.workspace === "edit" && <LayoutMenu api={props.layout} />}
        <button className="tb-icon" title="AI models: not connected (arrives in v0.4)">
          <Sparkles size={16} strokeWidth={1.75} />
          <span className="tb-status-dot off" />
        </button>
        <button className="tb-icon" title="Full screen (F11)" onClick={toggleFullscreen}><Maximize size={16} strokeWidth={1.75} /></button>
        <span className="tb-divider" />
        <button className="btn primary tb-export" onClick={props.onExport} disabled={props.exportBusy} title="Export video (Ctrl+E)">
          <Upload size={14} strokeWidth={2} />
          {props.exportBusy ? `Exporting ${props.exportPct}%` : "Export"}
        </button>
      </div>
    </header>
  );
}
