import { useEffect, useState } from "react";
import { Camera, Copy, History, Image, Library, Music, Plus, RotateCcw, Sparkles, Sun, Trash2 } from "lucide-react";
import {
  ASSETS, EASES, KEY_EPS, defaultParams, getAssetDef, keyIndexAt, sampleVec3,
  type Key, type Params, type SceneDoc, type TransformProp, type Vec3,
} from "@pms/shared";
import { api } from "../../api/client";
import { useEditor, type LayerKind } from "../../editor/EditorContext";
import { useLibrary } from "../../library/LibraryContext";
import { formatDuration } from "../../lib/timecode";
import {
  deleteClip, getTrack, moveKey, setBackground, setBackgroundLocked, setCamera, setCameraLens, setCameraMotion, setKeyEase,
  setMotionParams, setObjectSpace, setParticles, setTransform, toggleCameraKey, toggleKey, updateClip, updateObject, updateScene,
} from "../../project/ops";
import { useProject } from "../../project/ProjectContext";
import { useDialog } from "../../ui/Dialog";
import { ScrubInput } from "../../ui/ScrubInput";
import { Segmented } from "../../ui/Segmented";
import { KeyButton, ParamsEditor, Row, TextField, Toggle, Vec3Row } from "./fields";
import { CodePanel } from "../Code/CodePanel";
import { usePref } from "../../ui/prefs";

const keyState = (keys: Key<Vec3>[] | undefined, t: number): "none" | "animated" | "key" =>
  !keys?.length ? "none" : keyIndexAt(keys, t) >= 0 ? "key" : "animated";

/** Inspector panel with two tabs: Inspect (properties) and Source code (the selection as code). */
export function InspectorPanel() {
  const [tab, setTab] = usePref("extral.inspectorTab", { value: "inspect" as "inspect" | "code" });
  return (
    <div className="insp-wrap">
      <div className="insp-tabs" role="tablist">
        <button role="tab" aria-selected={tab.value === "inspect"} className={tab.value === "inspect" ? "on" : ""} onClick={() => setTab({ value: "inspect" })}>Inspect</button>
        <button role="tab" aria-selected={tab.value === "code"} className={tab.value === "code" ? "on" : ""} onClick={() => setTab({ value: "code" })}>Source code</button>
      </div>
      {tab.value === "code" ? <CodePanel /> : <InspectorBody />}
    </div>
  );
}

/** Inspect tab: shows whatever is selected (layer, camera, scene, library asset, audio clip, keyframe). */
function InspectorBody() {
  const ed = useEditor();
  const s = ed.project;
  if (!s) return <div className="panel-scroll"><div className="empty-hint">Loading project…</div></div>;
  const sel = ed.selection;
  if (sel.kind === "asset") return <AssetInspector assetId={sel.assetId} />;
  if (sel.kind === "object" && s.scenes[sel.sceneId]?.objects.some((o) => o.id === sel.objectId)) {
    return <ObjectInspector sceneId={sel.sceneId} objectId={sel.objectId} />;
  }
  if (sel.kind === "camera" && s.scenes[sel.sceneId]) return <CameraInspector sceneId={sel.sceneId} />;
  if (sel.kind === "layer" && s.scenes[sel.sceneId]) return <LayerInspector sceneId={sel.sceneId} layer={sel.layer} />;
  if (sel.kind === "audio" && s.project.audio.some((c) => c.id === sel.clipId)) return <AudioInspector clipId={sel.clipId} />;
  if (sel.kind === "key" && s.scenes[sel.sceneId]) return <KeyInspector />;
  const sceneId = sel.kind === "scene" && s.scenes[sel.sceneId] ? sel.sceneId : ed.currentSlot?.id;
  return sceneId ? <SceneInspector sceneId={sceneId} /> : <div className="panel-scroll" />;
}

/** Time inside a scene for keyframing (0 if the playhead is in another scene). */
function useSceneTime(sceneId: string) {
  const ed = useEditor();
  const inScene = ed.currentSlot?.id === sceneId;
  return { t: inScene ? ed.localTime : 0, inScene };
}

function ObjectInspector({ sceneId, objectId }: { sceneId: string; objectId: string }) {
  const ed = useEditor();
  const store = useProject();
  const scene = ed.project!.scenes[sceneId]!;
  const o = scene.objects.find((x) => x.id === objectId)!;
  const def = getAssetDef(o.asset);
  const { t, inScene } = useSceneTime(sceneId);
  const tr = (p: TransformProp) => sampleVec3(o.tracks[p], t, o.transform[p]);
  const setT = (p: TransformProp, v: Vec3) => store.apply((st) => setTransform(st, sceneId, objectId, p, v, t), `t:${objectId}:${p}`);
  const key = (p: TransformProp) => store.apply((st) => toggleKey(st, sceneId, objectId, p, t));
  const screen = o.space === "screen";

  return (
    <div className="panel-scroll">
      <div className="insp-head">
        <TextField value={o.name} onCommit={(n) => store.apply((st) => updateObject(st, sceneId, objectId, (x) => { x.name = n; }))} />
        <button className="icon-btn" title="Save to library (goes to Asset Review)" onClick={() => void ed.actions.saveToLibrary()}><Library size={14} /></button>
        <button className="icon-btn" title="Duplicate (Ctrl+D)" onClick={ed.actions.duplicateSelection}><Copy size={14} /></button>
        <button className="icon-btn danger" title="Delete (Del)" onClick={ed.actions.deleteSelection}><Trash2 size={14} /></button>
      </div>
      <div className="insp-sub muted">{def?.name ?? o.asset}{o.library ? ` · library v${o.library.version}` : ""} · {scene.name}{!inScene && " (move the playhead into this scene to key it)"}</div>

      <div className="group">
        <div className="group-title">Layer</div>
        <Row label="Space">
          <Segmented value={o.space} onChange={(v) => store.apply((st) => setObjectSpace(st, sceneId, objectId, v))}
            options={[{ value: "world", label: "3D World" }, { value: "screen", label: "2D Screen" }]} />
        </Row>
        <div className="empty-hint">{screen ? "2D Screen: locked to the camera frame, never distorted by camera moves. Units are pixels of a 1080-px-tall frame (0,0 = centre)." : "3D World: placed in the scene; moves in perspective when the camera moves."}</div>
        <Row label="Visible"><Toggle checked={o.visible} onChange={(b) => store.apply((st) => updateObject(st, sceneId, objectId, (x) => { x.visible = b; }))} /></Row>
        <Row label="Lock"><Toggle checked={o.locked} onChange={(b) => store.apply((st) => updateObject(st, sceneId, objectId, (x) => { x.locked = b; }))} /></Row>
      </div>

      <div className="group">
        <div className="group-title">Transform</div>
        {screen ? (
          <>
            <Vec3Row label="Position" axes={[0, 1]} step={1} precision={0} value={tr("position")} onChange={(v) => setT("position", v)} keyState={keyState(o.tracks.position, t)} onKey={() => key("position")} />
            <Vec3Row label="Angle" axes={[2]} degrees value={tr("rotation")} onChange={(v) => setT("rotation", v)} keyState={keyState(o.tracks.rotation, t)} onKey={() => key("rotation")} />
            <Vec3Row label="Scale" axes={[0, 1]} value={tr("scale")} onChange={(v) => setT("scale", v)} keyState={keyState(o.tracks.scale, t)} onKey={() => key("scale")} />
          </>
        ) : (
          <>
            <Vec3Row label="Position" value={tr("position")} onChange={(v) => setT("position", v)} keyState={keyState(o.tracks.position, t)} onKey={() => key("position")} />
            <Vec3Row label="Rotation" degrees value={tr("rotation")} onChange={(v) => setT("rotation", v)} keyState={keyState(o.tracks.rotation, t)} onKey={() => key("rotation")} />
            <Vec3Row label="Scale" value={tr("scale")} onChange={(v) => setT("scale", v)} keyState={keyState(o.tracks.scale, t)} onKey={() => key("scale")} />
          </>
        )}
        <div className="empty-hint">◆ keys the value at the playhead (I keys all three). Once animated, changes create keys automatically.</div>
      </div>

      {def && def.params.length > 0 && (
        <div className="group">
          <div className="group-title">Parameters (code)</div>
          <ParamsEditor defs={def.params} values={o.params}
            onChange={(k, v) => store.apply((st) => updateObject(st, sceneId, objectId, (x) => { x.params[k] = v; }), `p:${objectId}:${k}`)} />
        </div>
      )}
    </div>
  );
}

function CameraInspector({ sceneId }: { sceneId: string }) {
  const ed = useEditor();
  const store = useProject();
  const library = useLibrary();
  const sc = ed.project!.scenes[sceneId]!;
  const c = sc.camera;
  const { t } = useSceneTime(sceneId);
  const motionDef = c.motion ? getAssetDef(c.motion.asset) : undefined;
  const motions = library.assets.filter((a) => a.status === "approved" && a.category === "camera");
  return (
    <div className="panel-scroll">
      <div className="insp-head"><span className="insp-title"><Camera size={14} /> Camera</span></div>
      <div className="insp-sub muted">{sc.name} · in the Viewport: drag = orbit, Shift+drag = pan, wheel = zoom</div>
      <div className="group">
        <div className="group-title">Pose</div>
        <Vec3Row label="Position" value={sampleVec3(c.tracks.position, t, c.position)}
          onChange={(v) => store.apply((st) => setCamera(st, sceneId, "position", v, t), `cam:p:${sceneId}`)}
          keyState={keyState(c.tracks.position, t)} onKey={() => store.apply((st) => toggleCameraKey(st, sceneId, "position", t))} />
        <Vec3Row label="Look at" value={sampleVec3(c.tracks.target, t, c.target)}
          onChange={(v) => store.apply((st) => setCamera(st, sceneId, "target", v, t), `cam:t:${sceneId}`)}
          keyState={keyState(c.tracks.target, t)} onKey={() => store.apply((st) => toggleCameraKey(st, sceneId, "target", t))} />
        <Row label="Zoom (FOV)"><ScrubInput value={c.fov} min={5} max={120} step={0.5} precision={1} suffix="°" onChange={(v) => store.apply((st) => setCameraLens(st, sceneId, { fov: v }), `cam:f:${sceneId}`)} /></Row>
        <Row label="Roll"><ScrubInput value={c.roll} min={-180} max={180} step={0.5} precision={1} suffix="°" onChange={(v) => store.apply((st) => setCameraLens(st, sceneId, { roll: v }), `cam:r:${sceneId}`)} /></Row>
      </div>
      <div className="group">
        <div className="group-title">Camera movement (code)</div>
        <Row label="Movement">
          <select className="input" value={c.motion?.library?.id ?? c.motion?.asset ?? ""} onChange={(e) => {
            const v = e.target.value;
            if (!v) { store.apply((st) => setCameraMotion(st, sceneId, null)); return; }
            const lib = library.get(v);
            store.apply((st) => setCameraMotion(st, sceneId, lib?.base ?? v, lib ? { params: lib.params, library: { id: lib.id, version: lib.version } } : undefined));
          }}>
            <option value="">None (still camera)</option>
            {motions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Row>
        {c.motion && motionDef && (
          <>
            <ParamsEditor defs={motionDef.params} values={c.motion.params} onChange={(k, v) => store.apply((st) => setMotionParams(st, sceneId, { [k]: v }), `mo:${sceneId}:${k}`)} />
            <button className="btn add-btn" onClick={() => void ed.actions.saveToLibrary()}><Library size={13} /> Save movement to library</button>
          </>
        )}
        <div className="empty-hint">The movement runs on top of the pose above. Its start and length are also a clip on the timeline's Camera row.</div>
      </div>
    </div>
  );
}

function LayerInspector({ sceneId, layer }: { sceneId: string; layer: LayerKind }) {
  const ed = useEditor();
  const store = useProject();
  const library = useLibrary();
  const sc = ed.project!.scenes[sceneId]!;
  const up = (fn: (x: SceneDoc) => void, key?: string) => store.apply((st) => updateScene(st, sceneId, fn), key);
  if (layer === "lighting") {
    return (
      <div className="panel-scroll">
        <div className="insp-head"><span className="insp-title"><Sun size={14} /> Lighting</span></div>
        <div className="insp-sub muted">{sc.name} · lights 3D layers (2D layers are unlit)</div>
        <div className="group">
          <div className="group-title">Sun</div>
          <Row label="Direction"><ScrubInput value={sc.lighting.sunAzimuth} step={1} precision={0} suffix="°" onChange={(v) => up((x) => { x.lighting.sunAzimuth = v; }, `l:az:${sceneId}`)} /></Row>
          <Row label="Height"><ScrubInput value={sc.lighting.sunElevation} min={-90} max={90} step={1} precision={0} suffix="°" onChange={(v) => up((x) => { x.lighting.sunElevation = v; }, `l:el:${sceneId}`)} /></Row>
          <Row label="Intensity"><ScrubInput value={sc.lighting.sunIntensity} min={0} max={10} step={0.02} onChange={(v) => up((x) => { x.lighting.sunIntensity = v; }, `l:in:${sceneId}`)} /></Row>
          <Row label="Ambient"><ScrubInput value={sc.lighting.ambient} min={0} max={3} step={0.01} onChange={(v) => up((x) => { x.lighting.ambient = v; }, `l:am:${sceneId}`)} /></Row>
          <Row label="Color"><div className="color-field"><input type="color" value={sc.lighting.color} onChange={(e) => up((x) => { x.lighting.color = e.target.value; }, `l:c:${sceneId}`)} /><span className="mono">{sc.lighting.color}</span></div></Row>
        </div>
      </div>
    );
  }
  if (layer === "background") {
    const def = getAssetDef(sc.background.asset);
    const options = library.assets.filter((a) => a.status === "approved" && a.category === "background");
    return (
      <div className="panel-scroll">
        <div className="insp-head"><span className="insp-title"><Image size={14} /> Background</span>
          <button className="icon-btn" title="Save to library" onClick={() => void ed.actions.saveToLibrary()}><Library size={14} /></button>
        </div>
        <div className="insp-sub muted">{sc.name}</div>
        <div className="group">
          <div className="group-title">Background</div>
          <Row label="Type">
            <select className="input" value={sc.background.library?.id ?? sc.background.asset} onChange={(e) => {
              const lib = library.get(e.target.value);
              store.apply((st) => setBackground(st, sceneId, lib?.base ?? e.target.value, lib ? { params: lib.params, library: { id: lib.id, version: lib.version } } : { params: defaultParams(e.target.value) }));
            }}>
              {options.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Row>
          <Row label="Lock to camera"><Toggle checked={sc.background.locked} onChange={(b) => store.apply((st) => setBackgroundLocked(st, sceneId, b))} /></Row>
          <div className="empty-hint">{sc.background.locked ? "Stays still on screen when the camera moves (like a 2D backdrop)." : "Part of the 3D world: shifts when the camera rotates (like a real sky)."}</div>
          {def && <ParamsEditor defs={def.params} values={sc.background.params} onChange={(k, v) => up((x) => { x.background.params[k] = v; }, `bg:${sceneId}:${k}`)} />}
        </div>
      </div>
    );
  }
  const def = getAssetDef(sc.particles.asset);
  return (
    <div className="panel-scroll">
      <div className="insp-head"><span className="insp-title"><Sparkles size={14} /> Particles</span></div>
      <div className="insp-sub muted">{sc.name}</div>
      <div className="group">
        <div className="group-title">Particles</div>
        <Row label="Enabled"><Toggle checked={sc.particles.enabled} onChange={(b) => store.apply((st) => setParticles(st, sceneId, b, sc.particles.asset))} /></Row>
        {sc.particles.enabled && def && <ParamsEditor defs={def.params} values={sc.particles.params} onChange={(k, v) => up((x) => { x.particles.params[k] = v; }, `pt:${sceneId}:${k}`)} />}
      </div>
    </div>
  );
}

function SceneInspector({ sceneId }: { sceneId: string }) {
  const ed = useEditor();
  const store = useProject();
  const dialog = useDialog();
  const sc = ed.project!.scenes[sceneId]!;
  const up = (fn: (x: SceneDoc) => void, key?: string) => store.apply((st) => updateScene(st, sceneId, fn), key);
  const [history, setHistory] = useState<{ file: string; savedAt: string }[] | null>(null);
  useEffect(() => setHistory(null), [sceneId]);
  const n2d = sc.objects.filter((o) => o.space === "screen").length;
  return (
    <div className="panel-scroll">
      <div className="insp-head">
        <TextField value={sc.name} onCommit={(n) => up((x) => { x.name = n; })} />
        <button className="icon-btn" title="Duplicate scene" onClick={() => ed.actions.duplicateScene(sceneId)}><Copy size={14} /></button>
        <button className="icon-btn danger" title="Delete scene" onClick={() => void ed.actions.deleteScene(sceneId)}><Trash2 size={14} /></button>
      </div>
      <div className="insp-sub muted">Scene {(ed.layout.find((l) => l.id === sceneId)?.index ?? 0) + 1} of {ed.layout.length} · {sc.objects.length - n2d} 3D + {n2d} 2D layers (see the Scene panel)</div>
      <div className="group">
        <div className="group-title">Scene</div>
        <Row label="Duration"><ScrubInput value={sc.duration} min={0.5} max={600} step={0.05} precision={2} suffix="s" onChange={(v) => up((x) => { x.duration = Math.round(v * 100) / 100; }, `dur:${sceneId}`)} /></Row>
        <Row label="Seed"><ScrubInput value={sc.seed} min={0} max={99999} step={1} precision={0} onChange={(v) => up((x) => { x.seed = Math.round(v); }, `seed:${sceneId}`)} /></Row>
        <div className="empty-hint">The seed drives all procedural randomness (stars, terrain, dust). Same seed = same picture.</div>
      </div>
      <div className="group">
        <div className="group-title"><History size={12} /> Saved versions</div>
        {history === null ? (
          <button className="btn" onClick={() => void api.sceneHistory(ed.project!.project.id, sceneId).then(setHistory).catch(() => setHistory([]))}>Show saved versions</button>
        ) : history.length === 0 ? (
          <div className="empty-hint">No saved versions yet. A version is kept each time the scene changes and is saved.</div>
        ) : (
          history.slice(0, 12).map((h) => (
            <div key={h.file} className="outliner-row">
              <span className="outliner-name mono small">{new Date(h.savedAt).toLocaleString()}</span>
              <button className="btn small-btn" onClick={async () => {
                if (await dialog.confirm({ title: "Restore scene", message: `Replace "${sc.name}" with the version from ${new Date(h.savedAt).toLocaleString()}? You can undo with Ctrl+Z.`, confirmText: "Restore" })) {
                  await store.restoreSnapshot(sceneId, h.file);
                }
              }}>Restore</button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** A library asset (not yet in a scene): try parameters (live in Asset preview), then add it. */
function AssetInspector({ assetId }: { assetId: string }) {
  const ed = useEditor();
  const library = useLibrary();
  const a = library.get(assetId);
  const def = getAssetDef(a?.base ?? assetId);
  const draft: Params = ed.assetDraft?.assetId === assetId ? ed.assetDraft.params : a?.params ?? {};
  if (!a || !def) return <div className="panel-scroll"><div className="empty-hint">Asset not found.</div></div>;
  const changed = JSON.stringify(draft) !== JSON.stringify(a.params);
  return (
    <div className="panel-scroll">
      <div className="insp-head"><span className="insp-title">{a.name}</span>
        <button className="btn primary small-btn" onClick={() => ed.actions.addAsset(a.id, draft)}><Plus size={12} /> Add to scene</button>
      </div>
      <div className="insp-sub muted">{a.category === "object" ? "3D" : a.category === "2d" ? "2D" : a.category} · v{a.version} · {a.status}{a.rating ? ` · rated ${a.rating}/10` : ""}</div>
      <p className="asset-desc">{a.description}</p>
      {a.tags.length > 0 && <div className="chip-row">{a.tags.map((t) => <span key={t} className="tag">{t}</span>)}</div>}
      <div className="group">
        <div className="group-title">Parameters (code) {changed && <button className="icon-btn" title="Reset to the saved values" onClick={() => ed.setAssetDraft(null)}><RotateCcw size={12} /></button>}</div>
        <ParamsEditor defs={def.params} values={draft} onChange={(k, v) => ed.setAssetDraft({ assetId, params: { ...draft, [k]: v } })} />
        <div className="empty-hint">Try values here (the Asset preview panel updates live), then add it to the scene with these values. Edit the saved preset and metadata in the Assets tab (Asset Review).</div>
      </div>
      {def.category === "object" && <div className="empty-hint">Space: {def.space === "screen" ? "2D Screen (locked to the camera frame)" : "3D World"}.</div>}
    </div>
  );
}

function AudioInspector({ clipId }: { clipId: string }) {
  const ed = useEditor();
  const store = useProject();
  const c = ed.project!.project.audio.find((x) => x.id === clipId)!;
  const up = (patch: Parameters<typeof updateClip>[2], key?: string) => store.apply((st) => updateClip(st, clipId, patch), key);
  return (
    <div className="panel-scroll">
      <div className="insp-head">
        <TextField value={c.name} onCommit={(n) => up({ name: n })} />
        <button className="icon-btn danger" title="Delete clip (Del)" onClick={() => { store.apply((st) => deleteClip(st, clipId)); ed.select({ kind: "none" }); }}><Trash2 size={14} /></button>
      </div>
      <div className="insp-sub muted"><Music size={12} /> {c.file} · source {formatDuration(c.sourceDuration * 1000)}</div>
      <div className="group">
        <div className="group-title">Clip</div>
        <Row label="Track">
          <select className="input" value={c.track} onChange={(e) => up({ track: e.target.value as "voice" | "music" })}>
            <option value="voice">Voice</option><option value="music">Music</option>
          </select>
        </Row>
        <Row label="Start"><ScrubInput value={c.start} min={0} step={0.01} suffix="s" onChange={(v) => up({ start: v }, `a:s:${clipId}`)} /></Row>
        <Row label="Length"><span className="mono muted">{c.duration.toFixed(2)} s (trim on the timeline)</span></Row>
        <Row label="Trim in"><span className="mono muted">{c.offset.toFixed(2)} s</span></Row>
      </div>
      <div className="group">
        <div className="group-title">Level</div>
        <Row label="Volume"><ScrubInput value={c.volume * 100} min={0} max={200} step={1} precision={0} suffix="%" onChange={(v) => up({ volume: v / 100 }, `a:v:${clipId}`)} /></Row>
        <Row label="Fade in"><ScrubInput value={c.fadeIn} min={0} max={c.duration} step={0.05} suffix="s" onChange={(v) => up({ fadeIn: v }, `a:fi:${clipId}`)} /></Row>
        <Row label="Fade out"><ScrubInput value={c.fadeOut} min={0} max={c.duration} step={0.05} suffix="s" onChange={(v) => up({ fadeOut: v }, `a:fo:${clipId}`)} /></Row>
      </div>
    </div>
  );
}

function KeyInspector() {
  const ed = useEditor();
  const store = useProject();
  const sel = ed.selection;
  if (sel.kind !== "key") return null;
  const scene = ed.project!.scenes[sel.sceneId]!;
  const keys = getTrack(scene, sel.owner);
  const k = keys[sel.index];
  if (!k) return <div className="panel-scroll"><div className="empty-hint">Keyframe no longer exists.</div></div>;
  const ownerName = sel.owner.kind === "camera" ? "Camera" : scene.objects.find((o) => o.id === (sel.owner as { objectId: string }).objectId)?.name ?? "Layer";
  const deg = sel.owner.prop === "rotation";
  return (
    <div className="panel-scroll">
      <div className="insp-head"><span className="insp-title">Keyframe</span>
        <button className="icon-btn danger" title="Delete keyframe (Del)" onClick={ed.actions.deleteSelection}><Trash2 size={14} /></button>
      </div>
      <div className="insp-sub muted">{ownerName} · {sel.owner.prop} · {scene.name}</div>
      <div className="group">
        <div className="group-title">Key</div>
        <Row label="Time"><ScrubInput value={k.t} min={0} max={scene.duration} step={1 / ed.fps} suffix="s"
          onChange={(v) => {
            let idx = sel.index;
            store.apply((st) => { const r = moveKey(st, sel.sceneId, sel.owner, sel.index, v); idx = r.index; return r.state; }, `k:${sel.index}`);
            if (Math.abs(v - k.t) > KEY_EPS) ed.select({ ...sel, index: idx });
          }} /></Row>
        <Row label="Value"><span className="mono muted">{k.v.map((x) => (deg ? (x * 180) / Math.PI : x).toFixed(2)).join(", ")}{deg ? " °" : ""}</span></Row>
        <Row label="Easing">
          <select className="input" value={k.ease} onChange={(e) => store.apply((st) => setKeyEase(st, sel.sceneId, sel.owner, sel.index, e.target.value as Key<Vec3>["ease"]))}>
            {EASES.map((x) => <option key={x} value={x}>{({ linear: "Linear", easeIn: "Ease in", easeOut: "Ease out", easeInOut: "Ease in-out", step: "Hold (step)" })[x]}</option>)}
          </select>
        </Row>
      </div>
    </div>
  );
}

export const _assetsForTests = ASSETS;
