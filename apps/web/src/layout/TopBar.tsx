import { APP_VERSION } from "@pms/shared";
import { Icon, Logo } from "../ui/Icon";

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

export function TopBar(props: {
  workspace: WorkspaceId;
  onWorkspace: (w: WorkspaceId) => void;
  onExport: () => void;
  exportBusy: boolean;
}) {
  return (
    <header className="topbar">
      <div className="brand">
        <Logo />
        Motion Studio
      </div>
      {WORKSPACES.map((w) => (
        <button key={w.id} className={`tab ${props.workspace === w.id ? "active" : ""}`} onClick={() => props.onWorkspace(w.id)}>
          {w.label}
        </button>
      ))}
      <div className="spacer" />
      <span className="badge" title="AI models connect in v0.4">AI: not connected</span>
      <span className="badge mono">v{APP_VERSION}</span>
      <button className="btn ghost icon" title="Full screen (F11)" onClick={toggleFullscreen}>
        <Icon name="fullscreen" />
      </button>
      <button className="btn primary" onClick={props.onExport} disabled={props.exportBusy}>
        {props.exportBusy ? "Exporting…" : "Export"}
      </button>
    </header>
  );
}
