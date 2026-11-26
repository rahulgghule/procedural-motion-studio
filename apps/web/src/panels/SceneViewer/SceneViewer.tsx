import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Camera, ChevronLeft, ChevronRight, Expand, Move3d, Palette, Pause, Play, Rotate3d, Scale3d, ScanLine, SkipBack, SkipForward } from "lucide-react";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { createDocRuntime, type DocRuntime } from "@pms/engine";
import { frameSize, sampleVec3, type Aspect, type TransformProp, type Vec3 } from "@pms/shared";
import { useEditor, type GizmoMode } from "../../editor/EditorContext";
import { useLibrary } from "../../library/LibraryContext";
import { timecode } from "../../lib/timecode";
import { setCamera, setCameraLens, setTransform } from "../../project/ops";
import { useProject } from "../../project/ProjectContext";
import { useContextMenu } from "../../ui/ContextMenu";
import { VIEWPORT_BG_DEFAULT, VIEWPORT_BG_KEY, usePref } from "../../ui/prefs";

const ASPECT_RATIO: Record<Aspect, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };
const MODE_PROP: Record<GizmoMode, TransformProp> = { translate: "position", rotate: "rotation", scale: "scale" };
export const ASSET_MIME = "application/x-pms-asset";
const r3 = (v: THREE.Vector3): Vec3 => [v.x, v.y, v.z];

/**
 * Viewport: always shows the scene camera (what the video shows), with the same runtime as export.
 * Edit mode: click selects (2D screen layers first), gizmos move/rotate/scale (3D gizmo for world
 * layers, flat 2D gizmo for screen layers). With the Camera selected: drag = orbit, Shift+drag = pan,
 * wheel = zoom. Camera preview (0) hides every helper; the full-screen button plays it full screen.
 */
export function SceneViewer() {
  const ed = useEditor();
  const store = useProject();
  const library = useLibrary();
  const openMenu = useContextMenu();
  const scene = ed.currentScene;
  const out = ed.project?.project.output;
  const aspect = out?.aspect ?? "16:9";
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rtRef = useRef<DocRuntime | null>(null);
  const tc3Ref = useRef<TransformControls | null>(null);
  const tc2Ref = useRef<TransformControls | null>(null);
  const localRef = useRef(ed.localTime);
  localRef.current = ed.localTime;
  const ctxRef = useRef({ ed, store });
  ctxRef.current = { ed, store };
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [safe, setSafe] = useState(true);
  const [dropHint, setDropHint] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const draggingGizmo = useRef(false);
  const preview = ed.viewMode === "camera";
  // Display-only background override (saved per user): the scene's own background or a flat colour.
  const [bgPref, setBgPref] = usePref(VIEWPORT_BG_KEY, VIEWPORT_BG_DEFAULT);
  const shown = useMemo(() => (scene && bgPref.mode === "flat"
    ? { ...scene, background: { asset: "solid", params: { color: bgPref.color }, locked: true } }
    : scene), [scene, bgPref.mode, bgPref.color]);
  const cameraSelected = ed.selection.kind === "camera" && !!scene && ed.selection.sceneId === scene.id;

  // Fit the frame to the stage.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = () => {
      const r = ASPECT_RATIO[aspect];
      const pad = document.fullscreenElement === el ? 0 : 40;
      const sw = Math.max(16, el.clientWidth - pad);
      const sh = Math.max(16, el.clientHeight - pad);
      const w = Math.min(sw, sh * r);
      setBox({ w: Math.floor(w), h: Math.floor(w / r) });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, [aspect]);

  // Runtime + gizmos are created once per viewport; documents are swapped with setDoc.
  const hasScene = !!scene;
  useEffect(() => {
    const canvas = canvasRef.current;
    const first = ctxRef.current.ed.currentScene;
    if (!canvas || !first) return;
    const rt = createDocRuntime({ canvas, width: 640, height: 360, quality: "preview" }, first);
    const make = (cam: THREE.Camera, host: THREE.Scene, screen: boolean) => {
      const tc = new TransformControls(cam, canvas);
      tc.size = screen ? 0.9 : 1.2;
      host.add(tc.getHelper());
      // Redraw only: re-evaluating here would reset the object before objectChange reads it.
      tc.addEventListener("change", () => rt.draw());
      tc.addEventListener("dragging-changed", (e) => { draggingGizmo.current = Boolean(e.value); });
      tc.addEventListener("objectChange", () => {
        const { ed: e2, store: s2 } = ctxRef.current;
        const sel = e2.selection;
        const obj = tc.object;
        if (sel.kind !== "object" || !obj) return;
        const prop = MODE_PROP[tc.mode as GizmoMode];
        let v: Vec3 = prop === "position" ? r3(obj.position) : prop === "rotation" ? [obj.rotation.x, obj.rotation.y, obj.rotation.z] : r3(obj.scale);
        if (screen) v = prop === "position" ? [Math.round(v[0]), Math.round(v[1]), 0] : prop === "rotation" ? [0, 0, v[2]] : [v[0], v[1], 1];
        s2.apply((st) => setTransform(st, sel.sceneId, sel.objectId, prop, v, localRef.current), `gizmo:${sel.objectId}:${prop}`);
      });
      return tc;
    };
    const tc3 = make(rt.camera, rt.scene, false);
    const tc2 = make(rt.overlayCamera, rt.overlay, true);
    rtRef.current = rt;
    tc3Ref.current = tc3;
    tc2Ref.current = tc2;
    return () => {
      for (const tc of [tc3, tc2]) { tc.detach(); tc.dispose(); }
      rt.dispose();
      rtRef.current = null;
      tc3Ref.current = tc2Ref.current = null;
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
    if (!rt || !shown) return;
    rt.setDoc(shown);
    // A gizmo may still hold an object that this scene no longer has.
    for (const tc of [tc3Ref.current, tc2Ref.current]) if (tc?.object && !tc.object.parent) tc.detach();
    rt.renderAt(ed.localTime);
  }, [shown, ed.localTime, library.codeVersion]);

  // Attach the right gizmo (3D or 2D) to the selected layer; none in camera preview or when locked.
  const sel = ed.selection;
  const selObj = sel.kind === "object" && scene && sel.sceneId === scene.id ? scene.objects.find((o) => o.id === sel.objectId) : undefined;
  const selKey = selObj && !selObj.locked && !preview ? `${selObj.id}:${selObj.space}` : null;
  useEffect(() => {
    const tc3 = tc3Ref.current;
    const tc2 = tc2Ref.current;
    const rt = rtRef.current;
    if (!tc3 || !tc2 || !rt) return;
    const [id, space] = selKey ? selKey.split(":") : [];
    const root = id ? rt.objectRoot(id) : undefined;
    const use = space === "screen" ? tc2 : tc3;
    const other = use === tc2 ? tc3 : tc2;
    other.detach();
    if (root) use.attach(root); else use.detach();
    for (const tc of [tc3, tc2]) tc.setMode(ed.gizmo);
    // 2D gizmo: X/Y only for move and scale, Z only for rotate.
    tc2.showX = tc2.showY = ed.gizmo !== "rotate";
    tc2.showZ = ed.gizmo === "rotate";
    rt.renderAt(localRef.current);
  }, [selKey, ed.gizmo, scene]);

  // Full screen = camera preview on the whole screen; leaving full screen returns to edit mode.
  useEffect(() => {
    const onChange = () => {
      const on = document.fullscreenElement === stageRef.current && !!stageRef.current;
      setFullscreen(on);
      if (!on && ctxRef.current.ed.viewMode === "camera" && fsEntered.current) ctxRef.current.ed.setViewMode("edit");
      if (!on) fsEntered.current = false;
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const fsEntered = useRef(false);
  const goFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    fsEntered.current = true;
    ed.setViewMode("camera");
    void el.requestFullscreen().catch(() => { fsEntered.current = false; });
  };

  // Camera navigation (Camera selected, edit mode): drag = orbit around Look at, Shift+drag = pan, wheel = zoom.
  const nav = useRef<{ x: number; y: number; pos: Vec3; target: Vec3; pan: boolean; moved: boolean } | null>(null);
  const camPose = () => {
    const sc = ctxRef.current.ed.currentScene!;
    const t = localRef.current;
    return { pos: sampleVec3(sc.camera.tracks.position, t, sc.camera.position), target: sampleVec3(sc.camera.tracks.target, t, sc.camera.target), sc, t };
  };
  const navMove = (e: React.PointerEvent) => {
    const n = nav.current;
    const rt = rtRef.current;
    if (!n || !rt || !scene) return;
    const dx = e.clientX - n.x;
    const dy = e.clientY - n.y;
    if (!n.moved && Math.hypot(dx, dy) < 3) return;
    n.moved = true;
    const pos = new THREE.Vector3(...n.pos);
    const target = new THREE.Vector3(...n.target);
    const t = localRef.current;
    const id = scene.id;
    if (n.pan) {
      const dist = pos.distanceTo(target);
      const h = canvasRef.current?.clientHeight || 1;
      const k = (2 * dist * Math.tan((scene.camera.fov * Math.PI) / 360)) / h;
      const right = new THREE.Vector3().setFromMatrixColumn(rt.camera.matrixWorld, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(rt.camera.matrixWorld, 1);
      const d = right.multiplyScalar(-dx * k).add(up.multiplyScalar(dy * k));
      store.apply((st) => setCamera(setCamera(st, id, "position", r3(pos.clone().add(d)), t), id, "target", r3(target.clone().add(d)), t), `nav:${id}`);
    } else {
      const s = new THREE.Spherical().setFromVector3(pos.clone().sub(target));
      s.theta -= dx * 0.006;
      s.phi = Math.min(Math.PI - 0.05, Math.max(0.05, s.phi - dy * 0.006));
      store.apply((st) => setCamera(st, id, "position", r3(new THREE.Vector3().setFromSpherical(s).add(target)), t), `nav:${id}`);
    }
  };
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !cameraSelected || preview) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { sc } = camPose();
      store.apply((st) => setCameraLens(st, sc.id, { fov: sc.camera.fov * (1 + Math.sign(e.deltaY) * 0.06) }), `zoom:${sc.id}`);
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => c.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraSelected, preview, hasScene, store.apply]);

  const toNdc = (e: React.PointerEvent | React.MouseEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 };
  };
  const down = useRef<{ x: number; y: number } | null>(null);
  const gizmoHot = () => Boolean(tc3Ref.current?.axis || tc2Ref.current?.axis);

  const step = 1 / ed.fps;
  const { width, height } = out ? frameSize(out.resolution, out.aspect) : { width: 1920, height: 1080 };
  const sceneIndex = ed.currentSlot ? ed.currentSlot.index + 1 : 0;
  const addable = library.assets.filter((a) => a.status === "approved" && (a.category === "object" || a.category === "2d")).slice(0, 10);

  return (
    <div className="viewer">
      <div
        className={`viewer-stage ${dropHint ? "drop" : ""} ${preview ? "camera-view" : ""} ${fullscreen ? "is-fullscreen" : ""}`}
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
          <div className={`viewer-frame ${cameraSelected && !preview ? "nav" : ""}`} style={{ width: box.w, height: box.h }}>
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => {
                down.current = { x: e.clientX, y: e.clientY };
                if (cameraSelected && !preview && e.button === 0) {
                  const p = camPose();
                  nav.current = { x: e.clientX, y: e.clientY, pos: p.pos, target: p.target, pan: e.shiftKey, moved: false };
                  (e.target as HTMLElement).setPointerCapture(e.pointerId);
                }
              }}
              onPointerMove={navMove}
              onPointerUp={(e) => {
                const d = down.current;
                const navigated = nav.current?.moved;
                down.current = null;
                nav.current = null;
                if (preview || navigated || !d || draggingGizmo.current || e.button !== 0) return;
                if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
                if (gizmoHot()) return; // clicked a gizmo
                const p = toNdc(e);
                const hit = rtRef.current?.pick(p.x, p.y);
                ed.select(hit ? { kind: "object", sceneId: scene.id, objectId: hit.id } : { kind: "scene", sceneId: scene.id });
              }}
              onContextMenu={(e) => {
                if (preview) return;
                const p = toNdc(e);
                const hit = rtRef.current?.pick(p.x, p.y);
                if (hit) {
                  ed.select({ kind: "object", sceneId: scene.id, objectId: hit.id });
                  openMenu(e, [
                    { label: "Duplicate", shortcut: "Shift+D", onClick: () => ed.actions.duplicateSelection() },
                    { label: "Save to library", onClick: () => void ed.actions.saveToLibrary() },
                    { label: "Delete", shortcut: "X", danger: true, onClick: () => ed.actions.deleteSelection() },
                  ]);
                } else {
                  openMenu(e, [
                    { label: "Select camera", onClick: () => ed.select({ kind: "camera", sceneId: scene.id }) },
                    { section: "Add to scene" },
                    ...addable.map((a) => ({ label: `${a.name}${a.category === "2d" ? "  (2D)" : ""}`, onClick: () => ed.actions.addAsset(a.id) })),
                  ]);
                }
              }}
            />
            {safe && !preview && (<><div className="safe-area" /><div className="safe-area title" /></>)}
          </div>
        ) : (
          <div className="empty-state"><div className="empty-title">No scene</div><div className="muted">Add a scene from the Scene panel.</div></div>
        )}
        {scene && !preview && <div className="viewer-badge mono">{sceneIndex} · {scene.name} · {width}×{height}</div>}
        {scene && preview && !fullscreen && <div className="viewer-badge camera mono"><Camera size={11} /> Camera preview · 0 or Esc to edit</div>}
        {scene && cameraSelected && !preview && <div className="viewer-hint">Camera: drag = orbit · Shift+drag = pan · wheel = zoom</div>}
        {scene && !preview && (
          <div className="gizmo-bar" role="radiogroup" aria-label="Gizmo mode">
            {([["translate", Move3d, "Move (G)"], ["rotate", Rotate3d, "Rotate (R)"], ["scale", Scale3d, "Scale (S)"]] as const).map(([m, I, t]) => (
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
          <button className={`icon-btn ${preview ? "on" : ""}`} title="Camera preview (0)" onClick={() => ed.setViewMode(preview ? "edit" : "camera")}><Camera size={15} strokeWidth={1.75} /></button>
          <button className={`icon-btn ${bgPref.mode === "flat" ? "on" : ""}`} title={bgPref.mode === "flat" ? "Flat background on (display only). Click to show the scene background" : "Show a flat background colour (display only, not exported)"}
            onClick={() => setBgPref({ mode: bgPref.mode === "flat" ? "scene" : "flat" })}><Palette size={15} strokeWidth={1.75} /></button>
          {bgPref.mode === "flat" && (
            <label className="swatch small" title="Flat background colour" style={{ background: bgPref.color }}>
              <input type="color" value={bgPref.color} onChange={(e) => setBgPref({ color: e.target.value })} />
            </label>
          )}
          <button className={`icon-btn ${safe ? "on" : ""}`} title="Safe areas" onClick={() => setSafe((s) => !s)}><ScanLine size={15} strokeWidth={1.75} /></button>
          <button className="icon-btn" title="Full-screen preview" onClick={goFullscreen}><Expand size={15} strokeWidth={1.75} /></button>
        </div>
      </div>
    </div>
  );
}
