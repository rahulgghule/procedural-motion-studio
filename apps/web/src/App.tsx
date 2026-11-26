import { useCallback, useEffect, useRef, useState } from "react";
import { getScene } from "@pms/engine";
import type { HealthStatus } from "@pms/shared";
import { api } from "./api/client";
import { Splash } from "./layout/Splash";
import { StatusBar } from "./layout/StatusBar";
import { TopBar, WORKSPACES, type WorkspaceId } from "./layout/TopBar";
import { ExportPanel, type ExportSettings } from "./panels/ExportPanel/ExportPanel";
import { useExport } from "./panels/ExportPanel/useExport";
import { SceneViewer } from "./panels/SceneViewer/SceneViewer";
import { Timeline } from "./panels/Timeline/Timeline";
import { ComingSoon } from "./workspaces/ComingSoon";

const SCENE_ID = "earth-demo";

export function App() {
  const [health, setHealth] = useState<HealthStatus>();
  const [healthError, setHealthError] = useState<string>();
  const [splash, setSplash] = useState(true);
  const [workspace, setWorkspace] = useState<WorkspaceId>("edit");
  const [settings, setSettings] = useState<ExportSettings>({
    resolution: "1080p", aspect: "16:9", fps: 30, duration: getScene(SCENE_ID).duration,
    seed: 42, encoder: "auto", quality: "standard",
  });
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const exp = useExport();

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

  // Playback: real-time preview loop. The scene itself only ever sees `time`.
  const last = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    last.current = performance.now();
    const tick = (now: number) => {
      const dt = (now - last.current) / 1000;
      last.current = now;
      setTime((t) => (t + dt >= settings.duration ? 0 : t + dt));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, settings.duration]);

  useEffect(() => { if (time > settings.duration) setTime(settings.duration); }, [settings.duration, time]);

  const seek = useCallback((t: number) => { setPlaying(false); setTime(Math.max(0, t)); }, []);
  const startExport = useCallback(() => {
    setWorkspace("edit");
    void exp.start({ sceneId: SCENE_ID, ...settings });
  }, [exp, settings]);

  // Desktop-style shortcuts. Ignored while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const step = 1 / settings.fps;
      if (e.code === "Space") { e.preventDefault(); setPlaying((p) => !p); }
      else if (e.key === "Home") seek(0);
      else if (e.key === "End") seek(settings.duration);
      else if (e.key === "ArrowLeft") seek(Math.max(0, time - step));
      else if (e.key === "ArrowRight") seek(Math.min(settings.duration, time + step));
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") e.preventDefault(); // project save arrives in v0.2
    };
    const noMenu = (e: MouseEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag !== "INPUT" && tag !== "TEXTAREA") e.preventDefault(); // custom menus arrive in v0.2
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("contextmenu", noMenu);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("contextmenu", noMenu);
    };
  }, [seek, settings.duration, settings.fps, time]);

  const jobText = exp.busy
    ? `Exporting… ${exp.job ? Math.round((exp.job.frame / exp.job.totalFrames) * 100) : 0}%`
    : exp.job?.status === "done" ? "Export finished" : exp.job?.status === "error" ? "Export failed" : "Ready";

  const ws = WORKSPACES.find((w) => w.id === workspace);
  return (
    <>
      <Splash health={health} visible={splash} error={healthError} />
      <div className="app">
        <TopBar workspace={workspace} onWorkspace={setWorkspace} onExport={startExport} exportBusy={exp.busy} />
        {workspace === "edit" ? (
          <main className="edit-ws">
            <SceneViewer sceneId={SCENE_ID} time={time} duration={settings.duration} fps={settings.fps}
              seed={settings.seed} aspect={settings.aspect} playing={playing}
              onTogglePlay={() => setPlaying((p) => !p)} onSeek={seek} />
            <ExportPanel settings={settings} onChange={setSettings} onExport={startExport}
              job={exp.job} busy={exp.busy} error={exp.error} />
            <Timeline time={time} duration={settings.duration} fps={settings.fps} sceneName={getScene(SCENE_ID).name} onSeek={seek} />
          </main>
        ) : (
          <ComingSoon name={ws?.label ?? ""} version={ws?.arrives} />
        )}
        <StatusBar health={health} jobText={jobText} />
      </div>
    </>
  );
}
