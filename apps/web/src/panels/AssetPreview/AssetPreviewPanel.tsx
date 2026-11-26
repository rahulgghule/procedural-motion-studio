import { useEffect, useRef } from "react";
import { Plus } from "lucide-react";
import { createDocRuntime, type DocRuntime } from "@pms/engine";
import { ASSETS, SCENE_TEMPLATES, defaultParams, getAssetDef, makeObject, type SceneDoc } from "@pms/shared";
import { useEditor } from "../../editor/EditorContext";

/** A small stand-alone scene that shows one asset on its own. */
function previewDoc(assetId: string): SceneDoc {
  const def = getAssetDef(assetId);
  const base = SCENE_TEMPLATES.blank!.build("Preview");
  base.background = { asset: "solid", params: { color: "#0b0c10" } };
  base.camera = { position: [0, 0.4, 3.6], target: [0, 0, 0], fov: 35, tracks: {} };
  if (def?.category === "object") {
    const scale = assetId === "ring" ? 0.45 : 1;
    base.objects = [makeObject(assetId, def.name, {
      id: "preview", transform: { position: [0, 0, 0], rotation: [assetId === "ring" ? 1.2 : 0, 0, 0], scale: [scale, scale, scale] },
      tracks: assetId === "earth" || assetId === "planet" ? {} : { rotation: [
        { t: 0, v: [assetId === "ring" ? 1.2 : 0.3, 0, 0], ease: "linear" }, { t: 12, v: [assetId === "ring" ? 1.2 : 0.3, Math.PI * 2, 0], ease: "linear" },
      ] },
    })];
  } else if (def?.category === "background") {
    base.background = { asset: assetId, params: defaultParams(assetId) };
    base.camera.tracks = { target: [{ t: 0, v: [0, 0, 0], ease: "linear" }, { t: 12, v: [2, 0.4, 0], ease: "linear" }] };
  } else if (def?.category === "particles") {
    base.particles = { enabled: true, asset: assetId, params: defaultParams(assetId) };
  }
  return base;
}

/** Asset Preview monitor: plays the selected library asset on its own. */
export function AssetPreviewPanel() {
  const ed = useEditor();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rtRef = useRef<DocRuntime | null>(null);
  const def = getAssetDef(ed.previewAsset);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const rt = createDocRuntime({ canvas, width: 320, height: 180, quality: "preview" }, previewDoc(ed.previewAsset));
    rtRef.current = rt;
    const ro = new ResizeObserver(() => {
      const w = Math.max(16, stage.clientWidth);
      const h = Math.max(16, stage.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      rt.resize(Math.round(w * dpr), Math.round(h * dpr));
    });
    ro.observe(stage);
    let raf = 0;
    const t0 = performance.now();
    const loop = () => { rt.renderAt(((performance.now() - t0) / 1000) % 12); raf = requestAnimationFrame(loop); };
    loop();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); rt.dispose(); rtRef.current = null; };
  }, []);

  useEffect(() => { rtRef.current?.setDoc(previewDoc(ed.previewAsset)); }, [ed.previewAsset]);

  return (
    <div className="viewer">
      <div className="preview-bar">
        <select className="input" value={ed.previewAsset} onChange={(e) => ed.setPreviewAsset(e.target.value)}>
          {ASSETS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <button className="btn" onClick={() => ed.actions.addAsset(ed.previewAsset)}><Plus size={13} /> Add to scene</button>
      </div>
      <div className="viewer-stage" ref={stageRef}><canvas ref={canvasRef} className="fill-canvas" /></div>
      <div className="preview-info">
        <span className="asset-name">{def?.name}</span>
        <span className="muted small">{def?.category} · v{def?.version}</span>
        <span className="muted small preview-desc">{def?.description}</span>
      </div>
    </div>
  );
}
