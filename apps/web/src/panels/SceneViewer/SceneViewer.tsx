import { useEffect, useRef, useState } from "react";
import { createRuntime, getScene, type Runtime } from "@pms/engine";
import type { Aspect } from "@pms/shared";
import { timecode } from "../../lib/timecode";
import { Icon } from "../../ui/Icon";

const ASPECT_RATIO: Record<Aspect, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };

/** "ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU (0x…) Direct3D11 …)" -> "NVIDIA GeForce RTX 4060 Laptop GPU" */
function shortGpu(s: string): string {
  const m = /ANGLE \([^,]+,\s*(.+?)\s*\(0x/.exec(s);
  return m?.[1] ?? s;
}

/**
 * Scene Viewer monitor. Uses the same deterministic runtime as export:
 * whatever time is shown here is exactly what that frame exports as.
 */
export function SceneViewer(props: {
  sceneId: string;
  time: number;
  duration: number;
  fps: number;
  seed: number;
  aspect: Aspect;
  playing: boolean;
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<Runtime | null>(null);
  const timeRef = useRef(props.time);
  timeRef.current = props.time;
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [safe, setSafe] = useState(true);
  const [gpu, setGpu] = useState("");

  // Fit the frame inside the stage keeping the output aspect ratio.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = ASPECT_RATIO[props.aspect];
      const pad = 16;
      const sw = el.clientWidth - pad * 2;
      const sh = el.clientHeight - pad * 2;
      const w = Math.max(16, Math.min(sw, sh * r));
      setBox({ w: Math.floor(w), h: Math.floor(w / r) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [props.aspect]);

  // (Re)build the runtime when the scene or seed changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rt = createRuntime(getScene(props.sceneId), {
      canvas,
      width: Math.max(16, Math.round(box.w * dpr)) || 1280,
      height: Math.max(16, Math.round(box.h * dpr)) || 720,
      seed: props.seed,
      quality: "preview",
    });
    runtimeRef.current = rt;
    setGpu(rt.gpuInfo());
    rt.renderAt(timeRef.current);
    return () => {
      rt.dispose();
      runtimeRef.current = null;
    };
    // box is intentionally not a dependency: size changes use resize() below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.sceneId, props.seed]);

  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt || !box.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    rt.resize(Math.round(box.w * dpr), Math.round(box.h * dpr));
    rt.renderAt(timeRef.current);
  }, [box]);

  useEffect(() => {
    runtimeRef.current?.renderAt(props.time);
  }, [props.time]);

  const frameStep = 1 / props.fps;
  return (
    <section className="panel" style={{ gridColumn: 1, gridRow: 1 }}>
      <div className="panel-header">
        Scene viewer
        <span className="meta">Earth demo · seed {props.seed}</span>
        <button className={`btn ghost icon`} title="Safe areas" onClick={() => setSafe((s) => !s)}
          style={{ color: safe ? "var(--accent)" : undefined }}>
          <Icon name="safe" size={14} />
        </button>
      </div>
      <div className="viewer-stage" ref={stageRef}>
        <div className="viewer-frame" style={{ width: box.w, height: box.h }}>
          <canvas ref={canvasRef} />
          {safe && (<><div className="safe-area" /><div className="safe-area title" /></>)}
          <div className="viewer-overlay mono">{props.aspect} · preview</div>
        </div>
      </div>
      <div className="transport">
        <button className="btn ghost icon" title="Go to start (Home)" onClick={() => props.onSeek(0)}><Icon name="start" /></button>
        <button className="btn ghost icon" title="Previous frame (←)" onClick={() => props.onSeek(Math.max(0, props.time - frameStep))}>‹</button>
        <button className="btn ghost icon" title="Play / pause (Space)" onClick={props.onTogglePlay} style={{ color: "var(--accent)" }}>
          <Icon name={props.playing ? "pause" : "play"} />
        </button>
        <button className="btn ghost icon" title="Next frame (→)" onClick={() => props.onSeek(Math.min(props.duration, props.time + frameStep))}>›</button>
        <button className="btn ghost icon" title="Go to end (End)" onClick={() => props.onSeek(props.duration)}><Icon name="end" /></button>
        <span className="tc mono">{timecode(props.time, props.fps)}</span>
        <span className="hint" title={gpu} style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {shortGpu(gpu)}
        </span>
      </div>
    </section>
  );
}
