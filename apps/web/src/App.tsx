import { useEffect, useState } from "react";
import type { HealthStatus } from "@pms/shared";
import { api } from "./api/client";
import { DockArea } from "./dock/DockArea";
import { countPanels } from "./dock/layoutTree";
import { useLayout } from "./dock/useLayout";
import { EditorProvider, useEditor } from "./editor/EditorContext";
import { LibraryProvider, useLibrary } from "./library/LibraryContext";
import { ShortcutsPage } from "./layout/ShortcutsPage";
import { AssetReviewPage } from "./workspaces/AssetReviewPage";
import { Splash } from "./layout/Splash";
import { StatusBar } from "./layout/StatusBar";
import { TopBar, WORKSPACES, type WorkspaceId } from "./layout/TopBar";
import { ProjectProvider, useProject } from "./project/ProjectContext";
import { ContextMenuProvider } from "./ui/ContextMenu";
import { DialogProvider } from "./ui/Dialog";
import { ToastProvider } from "./ui/Toast";
import { useTheme } from "./ui/theme";
import { ComingSoon } from "./workspaces/ComingSoon";

export function App() {
  const [health, setHealth] = useState<HealthStatus>();
  const [healthError, setHealthError] = useState<string>();
  const [splash, setSplash] = useState(true);
  useTheme(); // applies the saved dark/light theme

  // Splash: wait for the server health check (min 900 ms so it doesn't flash).
  useEffect(() => {
    const started = Date.now();
    let tries = 0;
    let cancelled = false;
    const poll = async () => {
      try {
        const h = await api.health();
        if (cancelled) return;
        setHealth(h);
        setHealthError(undefined);
        window.setTimeout(() => setSplash(false), Math.max(0, 900 - (Date.now() - started)));
      } catch {
        tries++;
        if (tries > 6) setHealthError("Server is not running. Start it with: pnpm dev");
        window.setTimeout(poll, 1000);
      }
    };
    void poll();
    return () => { cancelled = true; };
  }, []);

  // No browser right-click menu anywhere (the app has its own).
  useEffect(() => {
    const noMenu = (e: MouseEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag !== "INPUT" && tag !== "TEXTAREA") e.preventDefault();
    };
    window.addEventListener("contextmenu", noMenu);
    return () => window.removeEventListener("contextmenu", noMenu);
  }, []);

  return (
    <ToastProvider>
      <DialogProvider>
        <ContextMenuProvider>
          <Splash health={health} visible={splash} error={healthError} />
          <ProjectProvider>
            <LibraryProvider>
              <EditorProvider health={health}>
                <Shell health={health} />
              </EditorProvider>
            </LibraryProvider>
          </ProjectProvider>
        </ContextMenuProvider>
      </DialogProvider>
    </ToastProvider>
  );
}

function Shell({ health }: { health?: HealthStatus }) {
  const ed = useEditor();
  const store = useProject();
  const layout = useLayout();
  const [workspace, setWorkspace] = useState<WorkspaceId>("edit");
  const job = ed.exp.job;
  const pct = job ? Math.round((job.frame / job.totalFrames) * 100) : 0;
  const jobText = ed.exp.busy ? `Exporting… ${pct}%` : job?.status === "done" ? "Export finished" : job?.status === "error" ? "Export failed" : "Ready";
  const saveText = store.saving ? "Saving…" : store.dirty ? "Unsaved changes" : store.state ? "All changes saved" : "";
  const ws = WORKSPACES.find((w) => w.id === workspace);
  const library = useLibrary();
  const reviewCount = library.assets.filter((a) => a.status === "review").length;
  const activeId = ed.activePanel?.id;
  const toggleMax = layout.toggleMaximize;

  // Ctrl+Space: maximize / restore the active panel (Blender style).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.code !== "Space" || workspace !== "edit") return;
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      if (activeId) toggleMax(activeId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeId, toggleMax, workspace]);

  return (
    <div className="app">
      <TopBar workspace={workspace} onWorkspace={setWorkspace} layout={layout} reviewCount={reviewCount}
        onExport={() => { setWorkspace("edit"); void ed.actions.exportVideo(); }} exportBusy={ed.exp.busy} exportPct={pct} />
      {workspace === "edit" ? <DockArea api={layout} /> : workspace === "assets" ? <AssetReviewPage /> : <ComingSoon name={ws?.label ?? ""} version={ws?.arrives} />}
      {ed.shortcutsOpen && <ShortcutsPage onClose={() => ed.setShortcutsOpen(false)} />}
      <StatusBar health={health} jobText={jobText} saveText={saveText} dirty={store.dirty}
        panels={workspace === "edit" ? countPanels(layout.layout) : undefined} />
    </div>
  );
}
