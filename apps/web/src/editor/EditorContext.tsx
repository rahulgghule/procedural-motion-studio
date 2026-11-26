import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getScene } from "@pms/engine";
import type { HealthStatus } from "@pms/shared";
import type { ExportSettings } from "../panels/ExportPanel/ExportPanel";
import { useExport } from "../panels/ExportPanel/useExport";

/**
 * Shared editor state. Every panel instance (including duplicates, e.g. two
 * timelines) reads the same time, settings and export job from here.
 */
export interface EditorState {
  sceneId: string;
  sceneName: string;
  time: number;
  playing: boolean;
  settings: ExportSettings;
  health?: HealthStatus;
  exp: ReturnType<typeof useExport>;
  seek: (t: number) => void;
  togglePlay: () => void;
  setSettings: (s: ExportSettings) => void;
  startExport: () => void;
}

const Ctx = createContext<EditorState | null>(null);

export function useEditor(): EditorState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useEditor outside EditorProvider");
  return v;
}

export function EditorProvider({ sceneId, health, children }: { sceneId: string; health?: HealthStatus; children: ReactNode }) {
  const scene = getScene(sceneId);
  const [settings, setSettings] = useState<ExportSettings>({
    resolution: "1080p", aspect: "16:9", fps: 30, duration: scene.duration, seed: 42, encoder: "auto", quality: "standard",
  });
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const exp = useExport();

  // Real-time preview loop. The scene itself only ever sees `time`.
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

  useEffect(() => {
    if (time > settings.duration) setTime(settings.duration);
  }, [settings.duration, time]);

  const seek = useCallback((t: number) => {
    setPlaying(false);
    setTime(Math.max(0, t));
  }, []);
  const togglePlay = useCallback(() => setPlaying((p) => !p), []);
  const startExport = useCallback(() => void exp.start({ sceneId, ...settings }), [exp, sceneId, settings]);

  // Desktop-style shortcuts (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const step = 1 / settings.fps;
      if (e.code === "Space") { e.preventDefault(); togglePlay(); }
      else if (e.key === "Home") seek(0);
      else if (e.key === "End") seek(settings.duration);
      else if (e.key === "ArrowLeft") seek(Math.max(0, time - step));
      else if (e.key === "ArrowRight") seek(Math.min(settings.duration, time + step));
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") e.preventDefault(); // project save: v0.2
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [seek, togglePlay, settings.duration, settings.fps, time]);

  const value = useMemo<EditorState>(
    () => ({ sceneId, sceneName: scene.name, time, playing, settings, health, exp, seek, togglePlay, setSettings, startExport }),
    [sceneId, scene.name, time, playing, settings, health, exp, seek, togglePlay, startExport],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
