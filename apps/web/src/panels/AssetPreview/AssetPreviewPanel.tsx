import { useEffect, useRef } from "react";
import { Layers, Plus } from "lucide-react";
import { createDocRuntime, type DocRuntime } from "@pms/engine";
import { getAssetDef, type Params, type SceneDoc } from "@pms/shared";
import { useEditor, type Selection } from "../../editor/EditorContext";
import { useLibrary } from "../../library/LibraryContext";
import { previewDoc } from "../../library/previewDoc";
import { BgControl } from "../../ui/BgControl";
import { PREVIEW_BG_DEFAULT, PREVIEW_BG_KEY, usePref } from "../../ui/prefs";

/**
 * Plays one code asset on its own: a library asset (by id) or a base code asset with params
 * (e.g. a layer selected in the scene). Live parameter changes show immediately. The background
 * is the user's preview choice: the current scene's background or a flat colour.
 */
export function AssetPreview({ assetId, params: override, className }: { assetId: string; params?: Record<string, number | string | boolean>; className?: string }) {
  const library = useLibrary();
  const ed = useEditor();
  const [bgPref] = usePref(PREVIEW_BG_KEY, PREVIEW_BG_DEFAULT);
  const sceneBg = ed.currentScene?.background;
  const bg: SceneDoc["background"] | null = bgPref.mode === "flat" ? { asset: "solid", params: { color: bgPref.color }, locked: true } : sceneBg ?? null;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rtRef = useRef<DocRuntime | null>(null);
  const loopRef = useRef(12);
  const lib = library.get(assetId);
  const base = lib?.base ?? assetId;
  const params = { ...(lib?.params ?? {}), ...(override ?? {}) };
  const key = JSON.stringify([base, params, bg]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const first = previewDoc(base, params, false, bg);
    loopRef.current = first.loop;
    const rt = createDocRuntime({ canvas, width: 320, height: 180, quality: "preview" }, first.doc);
    rtRef.current = rt;
    const ro = new ResizeObserver(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      rt.resize(Math.round(Math.max(16, stage.clientWidth) * dpr), Math.round(Math.max(16, stage.clientHeight) * dpr));
    });
    ro.observe(stage);
    let raf = 0;
    const t0 = performance.now();
    const loop = () => { rt.renderAt(((performance.now() - t0) / 1000) % loopRef.current); raf = requestAnimationFrame(loop); };
    loop();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); rt.dispose(); rtRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const p = previewDoc(base, params, false, bg);
    loopRef.current = p.loop;
    rtRef.current?.setDoc(p.doc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <div className={`viewer-stage ${className ?? ""}`} ref={stageRef}><canvas ref={canvasRef} className="fill-canvas" /></div>;
}

/** What the preview shows for the current selection: a layer/background/particles/camera move from a scene, or null. */
export function sceneSubject(sel: Selection, scenes: Record<string, SceneDoc> | undefined): { base: string; params: Params; name: string; scene: string } | null {
  if (!scenes || !("sceneId" in sel)) return null;
  const sc = scenes[sel.sceneId];
  if (!sc) return null;
  if (sel.kind === "object") {
    const o = sc.objects.find((x) => x.id === sel.objectId);
    return o ? { base: o.asset, params: o.params, name: o.name, scene: sc.name } : null;
  }
  if (sel.kind === "layer" && sel.layer === "background") return { base: sc.background.asset, params: sc.background.params, name: "Background", scene: sc.name };
  if (sel.kind === "layer" && sel.layer === "particles" && sc.particles.enabled) return { base: sc.particles.asset, params: sc.particles.params, name: "Particles", scene: sc.name };
  if (sel.kind === "camera" && sc.camera.motion) return { base: sc.camera.motion.asset, params: sc.camera.motion.params, name: "Camera move", scene: sc.name };
  return null;
}

/** Asset preview panel: follows the selection in the Asset library and in the Scene panel / viewport. */
export function AssetPreviewPanel() {
  const ed = useEditor();
  const library = useLibrary();
  const [bgPref, setBgPref] = usePref(PREVIEW_BG_KEY, PREVIEW_BG_DEFAULT);
  const subject = sceneSubject(ed.selection, ed.project?.scenes);
  const id = ed.selection.kind === "asset" ? ed.selection.assetId : ed.previewAsset;
  const lib = library.get(id);
  const def = getAssetDef(subject ? subject.base : lib?.base ?? id);
  const draft = ed.assetDraft?.assetId === id ? ed.assetDraft.params : undefined;
  return (
    <div className="viewer">
      <div className="preview-bar">
        {subject ? (
          <span className="preview-subject" title="Selected in the scene">
            <Layers size={13} /> <span className="muted">{subject.scene} ›</span> {subject.name}
            <span className="muted small"> · {def?.name ?? subject.base}</span>
          </span>
        ) : (
          <>
            <select className="input" value={id} onChange={(e) => { ed.setPreviewAsset(e.target.value); ed.select({ kind: "asset", assetId: e.target.value }); }}>
              {library.assets.filter((a) => a.status !== "rejected").map((a) => <option key={a.id} value={a.id}>{a.name}{a.status === "review" ? " (in review)" : ""}</option>)}
            </select>
            <button className="btn" onClick={() => ed.actions.addAsset(id, draft)}><Plus size={13} /> Add to scene</button>
          </>
        )}
        <BgControl value={bgPref} onChange={setBgPref} />
      </div>
      {subject ? <AssetPreview assetId={subject.base} params={subject.params} /> : <AssetPreview assetId={id} params={draft} />}
      <div className="preview-info">
        <span className="asset-name">{subject ? subject.name : lib?.name ?? def?.name}</span>
        <span className="muted small">{subject ? `In ${subject.scene}` : `${lib?.category ?? def?.category} · v${lib?.version ?? def?.version}`}</span>
        <span className="muted small preview-desc">{subject ? def?.description : lib?.description ?? def?.description}</span>
      </div>
    </div>
  );
}
