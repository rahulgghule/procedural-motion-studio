import { useEffect, useState } from "react";
import type { HealthStatus } from "@pms/shared";
import { api } from "./api/client";
import { DockArea } from "./dock/DockArea";
import { countPanels } from "./dock/layoutTree";
import { useLayout } from "./dock/useLayout";
import { EditorProvider, useEditor } from "./editor/EditorContext";
import { Splash } from "./layout/Splash";
import { StatusBar } from "./layout/StatusBar";
import { TopBar, WORKSPACES, type WorkspaceId } from "./layout/TopBar";
import { ComingSoon } from "./workspaces/ComingSoon";

const SCENE_ID = "earth-demo";

export function App() {
  const [health, setHealth] = useState<HealthStatus>();
  const [healthError, setHealthError] = useState<string>();
  const [splash, setSplash] = useState(true);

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

  // No browser right-click menu (custom context menus arrive in v0.2).
  useEffect(() => {
    const noMenu = (e: MouseEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag !== "INPUT" && tag !== "TEXTAREA") e.preventDefault();
    };
    window.addEventListener("contextmenu", noMenu);
    return () => window.removeEventListener("contextmenu", noMenu);
  }, []);

  return (
    <>
      <Splash health={health} visible={splash} error={healthError} />
      <EditorProvider sceneId={SCENE_ID} health={health}>
        <Shell health={health} />
      </EditorProvider>
    </>
  );
}

function Shell({ health }: { health?: HealthStatus }) {
  const ed = useEditor();
  const layout = useLayout();
  const [workspace, setWorkspace] = useState<WorkspaceId>("edit");
  const job = ed.exp.job;
  const pct = job ? Math.round((job.frame / job.totalFrames) * 100) : 0;
  const jobText = ed.exp.busy ? `Exporting… ${pct}%` : job?.status === "done" ? "Export finished" : job?.status === "error" ? "Export failed" : "Ready";
  const ws = WORKSPACES.find((w) => w.id === workspace);

  return (
    <div className="app">
      <TopBar workspace={workspace} onWorkspace={setWorkspace} layout={layout}
        onExport={() => { setWorkspace("edit"); ed.startExport(); }} exportBusy={ed.exp.busy} exportPct={pct} />
      {workspace === "edit" ? <DockArea api={layout} /> : <ComingSoon name={ws?.label ?? ""} version={ws?.arrives} />}
      <StatusBar health={health} jobText={jobText} panels={workspace === "edit" ? countPanels(layout.layout) : undefined} />
    </div>
  );
}
