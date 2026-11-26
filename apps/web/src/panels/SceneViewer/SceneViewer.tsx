import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Move3d, Pause, Play, Rotate3d, Scale3d, ScanLine, SkipBack, SkipForward } from "lucide-react";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { createDocRuntime, type DocRuntime } from "@pms/engine";
import { frameSize, type Aspect, type TransformProp, type Vec3 } from "@pms/shared";
import { useEditor, type GizmoMode } from "../../editor/EditorContext";
import { timecode } from "../../lib/timecode";
import { setTransform } from "../../project/ops";
import { useProject } from "../../project/ProjectContext";
import { useContextMenu } from "../../ui/ContextMenu";

const ASPECT_RATIO: Record<Aspect, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };
const MODE_PROP: Record<GizmoMode, TransformProp> = { translate: "position", rotate: "rotation", scale: "scale" };
export const ASSET_MIME = "application/x-pms-asset";

/**
 * Viewport: renders the scene under the playhead with the same runtime as
 * export. Click selects an object; the gizmo moves/rotates/scales it (auto-key
 * when the property is animated). Assets can be dropped in from the library.
 */
export function SceneViewer() {
  const ed = useEditor();
  const store = useProject();
  const openMenu = useContextMenu();
  const scene = ed.currentScene;
  const out = ed.project?.project.output;
  const aspect = out?.aspect ?? "16:9";
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rtRef = useRef<DocRuntime | null>(null);
  const tcRef = useRef<TransformControls | null>(null);
  const localRef = useRef(ed.localTime);
  localRef.current = ed.localTime;
  const ctxRef = useRef({ ed, store });
  ctxRef.current = { ed, store };
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [safe, setSafe] = useState(true);
  const [dropHint, setDropHint] = useState(false);
  const draggingGizmo = useRef(false);

  // Fit the frame to the stage.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = () => {
      const r = ASPECT_RATIO[aspect];
      const sw = Math.max(16, el.clientWidth - 40);
      const sh = Math.max(16, el.clientHeight - 40);
      const w = Math.min(sw, sh * r);
      setBox({ w: Math.floor(w), h: Math.floor(w / r) });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, [aspect]);

  // Runtime + gizmo are created once per viewport; documents are swapped with setDoc.
  const hasScene = !!scene;
  useEffect(() => {
    const canvas = canvasRef.current;
    const first = ctxRef.current.ed.currentScene;
    if (!canvas || !first) return;
    const rt = createDocRuntime({ canvas, width: 640, height: 360, quality: "preview" }, first);
    const tc = new TransformControls(rt.camera, canvas);
    tc.size = 1.2;
    rt.scene.add(tc.getHelper());
    // Redraw only: re-evaluating here would reset the object before objectChange reads it.
    tc.addEventListener("change", () => rt.draw());
    tc.addEventListener("dragging-changed", (e) => { draggingGizmo.current = Boolean(e.value); });
    tc.addEventListener("objectChange", () => {
      const { ed: e2, store: s2 } = ctxRef.current;
      const sel = e2.selection;
      const obj = tc.object;
      if (sel.kind !== "object" || !obj || !e2.currentScene) return;
      const prop = MODE_PROP[tc.mode as GizmoMode];
      const v: Vec3 = prop === "position" ? [obj.position.x, obj.position.y, obj.position.z]
        : prop === "rotation" ? [obj.rotation.x, obj.rotation.y, obj.rotation.z] : [obj.scale.x, obj.scale.y, obj.scale.z];
      s2.apply((st) => setTransform(st, sel.sceneId, sel.objectId, prop, v, localRef.current), `gizmo:${sel.objectId}:${prop}`);
    });
    rtRef.current = rt;
    tcRef.current = tc;    return () => {
      tc.detach();
      tc.dispose();
      rt.dispose();
      rtRef.current = null;
      tcRef.current = null;
    };
  }, [hasScene]);

  useEffect(() => {
    const rt = rtRef.current;
    if (!rt || !box.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    rt.resize(Math.round(box.w * dpr), Math.round(box.h * dpr));
    rt.renderAt(localRef.current);
  }, [box, hasScene]);

  // Push the current scene document and redraw.
  useEffect(() => {
    const rt = rtRef.current;
    if (!rt || !scene) return;
    rt.setDoc(scene);
    // The gizmo may still hold an object that this scene no longer has.
    const tc = tcRef.current;
    if (tc?.object && !tc.object.parent) tc.detach();
    rt.renderAt(ed.localTime);
  }, [scene, ed.localTime]);

  // Attach the gizmo to the selected object (if it is in this scene).
  const sel = ed.selection;
  const selectedId = sel.kind === "object" && scene && sel.sceneId === scene.id ? sel.objectId : null;
  useEffect(() => {
    const tc = tcRef.current;
    const rt = rtRef.current;
    if (!tc || !rt) return;
    const root = selectedId ? rt.objectRoot(selectedId) : undefined;
    if (root) tc.attach(root);
    else tc.detach();
    tc.setMode(ed.gizmo);
    rt.renderAt(localRef.current);
  }, [selectedId, ed.gizmo, scene]);

  const toNdc = (e: React.PointerEvent | React.MouseEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 };
  };
  const down = useRef<{ x: number; y: number } | null>(null);

  const step = 1 / ed.fps;
  const { width, height } = out ? frameSize(out.resolution, out.aspect) : { width: 1920, height: 1080 };
  const sceneIndex = ed.currentSlot ? ed.currentSlot.index + 1 : 0;

  return (
    <div className="viewer">
      <div
        className={`viewer-stage ${dropHint ? "drop" : ""}`}
        ref={stageRef}
        onDragOver={(e) => { if (e.dataTransfer.types.includes(ASSET_MIME)) { e.preventDefault(); setDropHint(true); } }}
        onDragLeave={() => setDropHint(false)}
        onDrop={(e) => {
          setDropHint(false);
          const id = e.dataTransfer.getData(ASSET_MIME);
          if (id) { e.preventDefault(); ed.actions.addAsset(id); }
        }}
      >
        {scene ? (
          <div className="viewer-frame" style={{ width: box.w, height: box.h }}>
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => { down.current = { x: e.clientX, y: e.clientY }; }}
              onPointerUp={(e) => {
                const d = down.current;
                down.current = null;
                if (!d || draggingGizmo.current || e.button !== 0) return;
                if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
                if (tcRef.current?.axis) return; // clicked the gizmo
                const p = toNdc(e);
                const id = rtRef.current?.pick(p.x, p.y);
                ed.select(id ? { kind: "object", sceneId: scene.id, objectId: id } : { kind: "scene", sceneId: scene.id });
              }}
              onContextMenu={(e) => {
                const p = toNdc(e);
                const id = rtRef.current?.pick(p.x, p.y);
                if (id) {
                  ed.select({ kind: "object", sceneId: scene.id, objectId: id });
                  openMenu(e, [
                    { label: "Duplicate", shortcut: "Ctrl+D", onClick: () => ed.actions.duplicateSelection() },
                    { label: "Delete", shortcut: "Del", danger: true, onClick: () => ed.actions.deleteSelection() },
                  ]);
                } else {
                  openMenu(e, [
                    { section: "Add to scene" },
                    { label: "Sphere", onClick: () => ed.actions.addAsset("sphere") },
                    { label: "Rocky planet", onClick: () => ed.actions.addAsset("planet") },
                    { label: "Earth", onClick: () => ed.actions.addAsset("earth") },
                    { label: "Orbit ring", onClick: () => ed.actions.addAsset("ring") },
                  ]);
                }
              }}
            />
            {safe && (<><div className="safe-area" /><div className="safe-area title" /></>)}
          </div>
        ) : (
          <div className="empty-state"><div className="empty-title">No scene</div><div className="muted">Add a scene from the timeline.</div></div>
        )}
        {scene && <div className="viewer-badge mono">{sceneIndex} · {scene.name} · {width}×{height}</div>}
        {scene && (
          <div className="gizmo-bar" role="radiogroup" aria-label="Gizmo mode">
            {([["translate", Move3d, "Move (W)"], ["rotate", Rotate3d, "Rotate (E)"], ["scale", Scale3d, "Scale (R)"]] as const).map(([m, I, t]) => (
              <button key={m} className={`icon-btn ${ed.gizmo === m ? "on" : ""}`} title={t} aria-checked={ed.gizmo === m} role="radio" onClick={() => ed.setGizmo(m)}>
                <I size={15} strokeWidth={1.75} />
              </button>
            ))}
          </div>
        )}
        {dropHint && <div className="drop-hint">Drop to add to {scene?.name ?? "scene"}</div>}
      </div>
      <div className="transport">
        <div className="transport-side">
          <span className="frame-count mono">
            <span className="muted">Frame</span> {Math.floor(ed.time * ed.fps + 1e-6)}
            <span className="muted"> / {Math.round(ed.total * ed.fps)}</span>
          </span>
        </div>
        <div className="transport-controls">
          <button className="icon-btn" title="Go to start (Home)" onClick={() => ed.seek(0)}><SkipBack size={15} strokeWidth={1.75} /></button>
          <button className="icon-btn" title="Previous frame (←)" onClick={() => ed.seek(Math.max(0, ed.time - step))}><ChevronLeft size={16} strokeWidth={1.75} /></button>
          <button className="play-btn" title="Play / pause (Space)" onClick={ed.togglePlay}>
            {ed.playing ? <Pause size={15} strokeWidth={2} /> : <Play size={15} strokeWidth={2} />}
          </button>
          <button className="icon-btn" title="Next frame (→)" onClick={() => ed.seek(Math.min(ed.total, ed.time + step))}><ChevronRight size={16} strokeWidth={1.75} /></button>
          <button className="icon-btn" title="Go to end (End)" onClick={() => ed.seek(ed.total)}><SkipForward size={15} strokeWidth={1.75} /></button>
        </div>
        <div className="transport-side right">
          <span className="timecode mono">{timecode(ed.time, ed.fps)}</span>
          <button className={`icon-btn ${safe ? "on" : ""}`} title="Safe areas" onClick={() => setSafe((s) => !s)}><ScanLine size={15} strokeWidth={1.75} /></button>
        </div>
      </div>
    </div>
  );
}
