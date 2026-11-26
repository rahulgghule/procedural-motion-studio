import { ChevronDown, Maximize, Sparkles, Upload } from "lucide-react";
import type { LayoutApi } from "../dock/useLayout";
import { Logo } from "../ui/Icon";
import { LayoutMenu } from "./LayoutMenu";

export type WorkspaceId = "plan" | "edit" | "assets" | "review" | "render";
export const WORKSPACES: { id: WorkspaceId; label: string; arrives?: string }[] = [
  { id: "plan", label: "Plan", arrives: "v0.6" },
  { id: "edit", label: "Edit" },
  { id: "assets", label: "Assets", arrives: "v0.3" },
  { id: "review", label: "Review", arrives: "v0.7" },
  { id: "render", label: "Render", arrives: "v0.6" },
];

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

/**
 * Top bar: three groups. Left = identity (logo, app, project). Centre = workspace
 * tabs (underline). Right = tools (layouts, AI status, full screen) | primary action (Export).
 * The version lives in the status bar only.
 */
export function TopBar(props: {
  workspace: WorkspaceId;
  onWorkspace: (w: WorkspaceId) => void;
  layout: LayoutApi;
  onExport: () => void;
  exportBusy: boolean;
  exportPct: number;
}) {
  return (
    <header className="topbar">
      <div className="tb-left">
        <Logo size={20} />
        <span className="tb-app">Motion Studio</span>
        <span className="tb-divider" />
        <button className="tb-project" title="Projects arrive in v0.2">
          Untitled project <ChevronDown size={13} />
        </button>
      </div>

      <nav className="tb-tabs" aria-label="Workspaces">
        {WORKSPACES.map((w) => (
          <button key={w.id} className={`tb-tab ${props.workspace === w.id ? "active" : ""}`} onClick={() => props.onWorkspace(w.id)}
            title={w.arrives ? `${w.label} workspace (arrives in ${w.arrives})` : `${w.label} workspace`}>
            {w.label}
          </button>
        ))}
      </nav>

      <div className="tb-right">
        {props.workspace === "edit" && <LayoutMenu api={props.layout} />}
        <span className="tb-divider" />
        <button className="tb-icon" title="AI models: not connected (arrives in v0.4)">
          <Sparkles size={16} strokeWidth={1.75} />
          <span className="tb-status-dot off" />
        </button>
        <button className="tb-icon" title="Full screen (F11)" onClick={toggleFullscreen}>
          <Maximize size={16} strokeWidth={1.75} />
        </button>
        <span className="tb-divider" />
        <button className="btn primary tb-export" onClick={props.onExport} disabled={props.exportBusy}>
          <Upload size={14} strokeWidth={2} />
          {props.exportBusy ? `Exporting ${props.exportPct}%` : "Export"}
        </button>
      </div>
    </header>
  );
}
