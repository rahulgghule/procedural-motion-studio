import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, ScanLine, SkipBack, SkipForward } from "lucide-react";
import { createRuntime, getScene, type Runtime } from "@pms/engine";
import { frameSize, type Aspect } from "@pms/shared";
import { useEditor } from "../../editor/EditorContext";
import { timecode } from "../../lib/timecode";

const ASPECT_RATIO: Record<Aspect, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };

/** "ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU (0x…) Direct3D11 …)" -> "NVIDIA GeForce RTX 4060 Laptop GPU" */
function shortGpu(s: string): string {
  const m = /ANGLE \([^,]+,\s*(.+?)\s*\(0x/.exec(s);
  return m?.[1] ?? s;
}

/**
 * Viewport panel. Uses the same deterministic runtime as export: the frame
 * shown at a time is exactly what that frame exports as. Each instance owns
 * its own WebGL canvas, so several viewports can be open at once.
 */
export function SceneViewer() {
  const ed = useEditor();
  const { time, settings } = ed;
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<Runtime | null>(null);
  const timeRef = useRef(time);
  timeRef.current = time;
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [safe, setSafe] = useState(true);
  const [gpu, setGpu] = useState("");

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = () => {
      const r = ASPECT_RATIO[settings.aspect];
      const pad = 20;
      const sw = Math.max(16, el.clientWidth - pad * 2);
      const sh = Math.max(16, el.clientHeight - pad * 2);
      const w = Math.min(sw, sh * r);
      setBox({ w: Math.floor(w), h: Math.floor(w / r) });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, [settings.aspect]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rt = createRuntime(getScene(ed.sceneId), { canvas, width: 640, height: 360, seed: settings.seed, quality: "preview" });
    runtimeRef.current = rt;
    setGpu(rt.gpuInfo());
    rt.renderAt(timeRef.current);
    return () => {
      rt.dispose();
      runtimeRef.current = null;
    };
  }, [ed.sceneId, settings.seed]);

  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt || !box.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    rt.resize(Math.round(box.w * dpr), Math.round(box.h * dpr));
    rt.renderAt(timeRef.current);
  }, [box, settings.seed]);

  useEffect(() => {
    runtimeRef.current?.renderAt(time);
  }, [time]);

  const step = 1 / settings.fps;
  const { width, height } = frameSize(settings.resolution, settings.aspect);
  return (
    <div className="viewer">
      <div className="viewer-stage" ref={stageRef}>
        <div className="viewer-frame" style={{ width: box.w, height: box.h }}>
          <canvas ref={canvasRef} />
          {safe && (<><div className="safe-area" /><div className="safe-area title" /></>)}
        </div>
        <div className="viewer-badge mono">{settings.aspect} · {width}×{height} · preview</div>
      </div>
      <div className="transport">
        <div className="transport-side" title={`Rendering on ${shortGpu(gpu) || "GPU"}`}>
          <span className="frame-count mono">
            <span className="muted">Frame</span> {Math.floor(time * settings.fps + 1e-6)}
            <span className="muted"> / {Math.round(settings.duration * settings.fps)}</span>
          </span>
        </div>
        <div className="transport-controls">
          <button className="icon-btn" title="Go to start (Home)" onClick={() => ed.seek(0)}><SkipBack size={15} strokeWidth={1.75} /></button>
          <button className="icon-btn" title="Previous frame (←)" onClick={() => ed.seek(Math.max(0, time - step))}><ChevronLeft size={16} strokeWidth={1.75} /></button>
          <button className="play-btn" title="Play / pause (Space)" onClick={ed.togglePlay}>
            {ed.playing ? <Pause size={15} strokeWidth={2} /> : <Play size={15} strokeWidth={2} />}
          </button>
          <button className="icon-btn" title="Next frame (→)" onClick={() => ed.seek(Math.min(settings.duration, time + step))}><ChevronRight size={16} strokeWidth={1.75} /></button>
          <button className="icon-btn" title="Go to end (End)" onClick={() => ed.seek(settings.duration)}><SkipForward size={15} strokeWidth={1.75} /></button>
        </div>
        <div className="transport-side right">
          <span className="timecode mono">{timecode(time, settings.fps)}</span>
          <button className={`icon-btn ${safe ? "on" : ""}`} title="Safe areas" onClick={() => setSafe((s) => !s)}>
            <ScanLine size={15} strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </div>
  );
}
