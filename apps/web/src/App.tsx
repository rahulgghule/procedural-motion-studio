import { useEffect, useState } from "react";
import type { HealthStatus } from "@pms/shared";
import { api } from "./api/client";
import { DockArea } from "./dock/DockArea";
import { countPanels } from "./dock/layoutTree";
import { useLayout } from "./dock/useLayout";
import { EditorProvider, useEditor } from "./editor/EditorContext";
import { LibraryProvider, useLibrary } from "./library/LibraryContext";
import { ShortcutsPage } from "./layout/ShortcutsPage";
import { AiProvider, useAi } from "./ai/AiContext";
import { SettingsPage } from "./workspaces/SettingsPage";
import { PlanPage } from "./workspaces/PlanPage";
import { ChatProvider } from "./ai/ChatContext";
import { RenderPage } from "./workspaces/RenderPage";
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
import { exportEta } from "./lib/eta";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { FeedbackHost } from "./ui/Feedback";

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
              <AiProvider>
                <EditorProvider health={health}>
                  <ChatProvider>
                    <Shell health={health} />
                  </ChatProvider>
                </EditorProvider>
              </AiProvider>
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
  const eta = ed.exp.busy ? exportEta(job) : null;
  const jobText = ed.exp.busy ? `Exporting… ${pct}%${eta ? ` · ${eta}` : ""}` : job?.status === "done" ? "Export finished" : job?.status === "error" ? "Export failed" : "Ready";
  const [settingsSection, setSettingsSection] = useState("models");
  const saveText = store.saving ? "Saving…" : store.dirty ? "Unsaved changes" : store.state ? "All changes saved" : "";
  const ws = WORKSPACES.find((w) => w.id === workspace);
  const library = useLibrary();
  const reviewCount = library.assets.filter((a) => a.status === "review").length;
  const activeId = ed.activePanel?.id;
  const toggleMax = layout.toggleMaximize;
  const ai = useAi();
  const openSettings = ai.openSettings;
  // Settings is a workspace tab. Anything that asks for Settings (Ctrl+, the File menu, the usage chip, the
  // stop-and-ask dialog) switches to that tab and section.
  const requested = ai.settingsOpen;
  const clearRequest = ai.closeSettings;
  useEffect(() => {
    if (!requested) return;
    setSettingsSection(requested);
    setWorkspace("settings");
    clearRequest();
  }, [requested, clearRequest]);

  // Ctrl+, opens Settings (as in most desktop apps).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === ",") { e.preventDefault(); openSettings(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSettings]);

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
      <TopBar workspace={workspace} onWorkspace={setWorkspace} layout={layout} reviewCount={reviewCount} />
      {workspace === "edit" ? <DockArea api={layout} />
        : workspace === "plan" ? <ErrorBoundary label="Plan"><PlanPage onOpenEditor={() => setWorkspace("edit")} /></ErrorBoundary>
        : workspace === "render" ? <ErrorBoundary label="Render"><RenderPage /></ErrorBoundary>
        : workspace === "assets" ? <ErrorBoundary label="Asset Review"><AssetReviewPage /></ErrorBoundary>
        : workspace === "settings" ? <ErrorBoundary label="Settings"><SettingsPage section={settingsSection} onSection={setSettingsSection} /></ErrorBoundary>
        : <ComingSoon name={ws?.label ?? ""} version={ws?.arrives} />}
      {ed.shortcutsOpen && <ShortcutsPage onClose={() => ed.setShortcutsOpen(false)} />}
      <FeedbackHost workspace={workspace} />
      <StatusBar health={health} jobText={jobText} saveText={saveText} dirty={store.dirty}
        panels={workspace === "edit" ? countPanels(layout.layout) : undefined} />
    </div>
  );
}
