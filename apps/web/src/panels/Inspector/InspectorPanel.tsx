import { useState } from "react";
import { Camera, Copy, Eye, EyeOff, History, Lock, Music, Plus, Trash2 } from "lucide-react";
import {
  ASSETS, EASES, KEY_EPS, getAssetDef, keyIndexAt, sampleVec3,
  type Key, type SceneDoc, type TransformProp, type Vec3,
} from "@pms/shared";
import { api } from "../../api/client";
import { useEditor } from "../../editor/EditorContext";
import { formatDuration } from "../../lib/timecode";
import {
  deleteClip, getTrack, moveKey, setCamera, setKeyEase, setParticles, setTransform, toggleCameraKey, toggleKey,
  updateClip, updateObject, updateScene, setBackground,
} from "../../project/ops";
import { useProject } from "../../project/ProjectContext";
import { useDialog } from "../../ui/Dialog";
import { Popover } from "../../ui/Popover";
import { MenuList } from "../../ui/MenuList";
import { ScrubInput } from "../../ui/ScrubInput";
import { KeyButton, ParamsEditor, Row, TextField, Toggle, Vec3Row } from "./fields";

const keyState = (keys: Key<Vec3>[] | undefined, t: number): "none" | "animated" | "key" =>
  !keys?.length ? "none" : keyIndexAt(keys, t) >= 0 ? "key" : "animated";

/** Inspector: shows whatever is selected (object, scene, audio clip, keyframe). */
export function InspectorPanel() {
  const ed = useEditor();
  const s = ed.project;
  if (!s) return <div className="panel-scroll"><div className="empty-hint">Loading project…</div></div>;
  const sel = ed.selection;
  if (sel.kind === "object" && s.scenes[sel.sceneId]?.objects.some((o) => o.id === sel.objectId)) {
    return <ObjectInspector sceneId={sel.sceneId} objectId={sel.objectId} />;
  }
  if (sel.kind === "audio" && s.project.audio.some((c) => c.id === sel.clipId)) return <AudioInspector clipId={sel.clipId} />;
  if (sel.kind === "key" && s.scenes[sel.sceneId]) return <KeyInspector />;
  const sceneId = (sel.kind === "scene" || sel.kind === "camera") && s.scenes[sel.sceneId] ? sel.sceneId : ed.currentSlot?.id;
  return sceneId ? <SceneInspector sceneId={sceneId} /> : <div className="panel-scroll" />;
}

function ObjectInspector({ sceneId, objectId }: { sceneId: string; objectId: string }) {
  const ed = useEditor();
  const store = useProject();
  const scene = ed.project!.scenes[sceneId]!;
  const o = scene.objects.find((x) => x.id === objectId)!;
  const def = getAssetDef(o.asset);
  const inScene = ed.currentSlot?.id === sceneId;
  const t = inScene ? ed.localTime : 0;
  const tr = (p: TransformProp) => sampleVec3(o.tracks[p], t, o.transform[p]);
  const setT = (p: TransformProp, v: Vec3) => store.apply((st) => setTransform(st, sceneId, objectId, p, v, t), `t:${objectId}:${p}`);
  const key = (p: TransformProp) => store.apply((st) => toggleKey(st, sceneId, objectId, p, t));

  return (
    <div className="panel-scroll">
      <div className="insp-head">
        <TextField value={o.name} onCommit={(n) => store.apply((st) => updateObject(st, sceneId, objectId, (x) => { x.name = n; }))} />
        <button className="icon-btn" title="Duplicate (Ctrl+D)" onClick={ed.actions.duplicateSelection}><Copy size={14} /></button>
        <button className="icon-btn danger" title="Delete (Del)" onClick={ed.actions.deleteSelection}><Trash2 size={14} /></button>
      </div>
      <div className="insp-sub muted">{def?.name ?? o.asset} · in {scene.name}{!inScene && " (move the playhead into this scene to key it)"}</div>

      <div className="group">
        <div className="group-title">Transform</div>
        <Vec3Row label="Position" value={tr("position")} onChange={(v) => setT("position", v)} keyState={keyState(o.tracks.position, t)} onKey={() => key("position")} />
        <Vec3Row label="Rotation" degrees value={tr("rotation")} onChange={(v) => setT("rotation", v)} keyState={keyState(o.tracks.rotation, t)} onKey={() => key("rotation")} />
        <Vec3Row label="Scale" value={tr("scale")} onChange={(v) => setT("scale", v)} keyState={keyState(o.tracks.scale, t)} onKey={() => key("scale")} />
        <div className="empty-hint">◆ adds a keyframe at the playhead. Once animated, any change makes a key (auto-key).</div>
      </div>

      {def && def.params.length > 0 && (
        <div className="group">
          <div className="group-title">Parameters</div>
          <ParamsEditor defs={def.params} values={o.params}
            onChange={(k, v) => store.apply((st) => updateObject(st, sceneId, objectId, (x) => { x.params[k] = v; }), `p:${objectId}:${k}`)} />
        </div>
      )}

      <div className="group">
        <div className="group-title">Options</div>
        <Row label="Visible"><Toggle checked={o.visible} onChange={(b) => store.apply((st) => updateObject(st, sceneId, objectId, (x) => { x.visible = b; }))} /></Row>
        <Row label="Lock"><Toggle checked={o.locked} onChange={(b) => store.apply((st) => updateObject(st, sceneId, objectId, (x) => { x.locked = b; }))} /></Row>
        <div className="empty-hint">Locked objects keep your manual edits: AI agents (v0.5) won't change them.</div>
      </div>
    </div>
  );
}

function SceneInspector({ sceneId }: { sceneId: string }) {
  const ed = useEditor();
  const store = useProject();
  const dialog = useDialog();
  const sc = ed.project!.scenes[sceneId]!;
  const inScene = ed.currentSlot?.id === sceneId;
  const t = inScene ? ed.localTime : 0;
  const up = (fn: (x: SceneDoc) => void, key?: string) => store.apply((st) => updateScene(st, sceneId, fn), key);
  const bgDef = getAssetDef(sc.background.asset);
  const ptDef = getAssetDef(sc.particles.asset);
  const [history, setHistory] = useState<{ file: string; savedAt: string }[] | null>(null);

  return (
    <div className="panel-scroll">
      <div className="insp-head">
        <TextField value={sc.name} onCommit={(n) => up((x) => { x.name = n; })} />
        <button className="icon-btn" title="Duplicate scene" onClick={() => ed.actions.duplicateScene(sceneId)}><Copy size={14} /></button>
        <button className="icon-btn danger" title="Delete scene" onClick={() => void ed.actions.deleteScene(sceneId)}><Trash2 size={14} /></button>
      </div>
      <div className="insp-sub muted">Scene {(ed.layout.find((l) => l.id === sceneId)?.index ?? 0) + 1} of {ed.layout.length}</div>

      <div className="group">
        <div className="group-title">Scene</div>
        <Row label="Duration"><ScrubInput value={sc.duration} min={0.5} max={600} step={0.05} precision={2} suffix="s" onChange={(v) => up((x) => { x.duration = Math.round(v * 100) / 100; }, `dur:${sceneId}`)} /></Row>
        <Row label="Seed"><ScrubInput value={sc.seed} min={0} max={99999} step={1} precision={0} onChange={(v) => up((x) => { x.seed = Math.round(v); }, `seed:${sceneId}`)} /></Row>
      </div>

      <div className="group">
        <div className="group-title">Objects <span className="count">{sc.objects.length}</span></div>
        {sc.objects.map((o) => (
          <div key={o.id} className="outliner-row" onClick={() => ed.select({ kind: "object", sceneId, objectId: o.id })}>
            <span className="outliner-name">{o.name}</span>
            <span className="muted small">{getAssetDef(o.asset)?.name}</span>
            {o.locked && <Lock size={12} className="muted" />}
            <button className="icon-btn" title={o.visible ? "Hide" : "Show"}
              onClick={(e) => { e.stopPropagation(); store.apply((st) => updateObject(st, sceneId, o.id, (x) => { x.visible = !x.visible; })); }}>
              {o.visible ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
          </div>
        ))}
        <Popover buttonClassName="btn add-btn" width={220} align="start" button={<><Plus size={13} /> Add object</>}>
          {(close) => <MenuList close={close} items={ASSETS.filter((a) => a.category === "object").map((a) => ({ label: a.name, hint: a.description, onClick: () => ed.actions.addAsset(a.id) }))} />}
        </Popover>
      </div>

      <div className="group">
        <div className="group-title">Background</div>
        <Row label="Type">
          <select className="input" value={sc.background.asset} onChange={(e) => store.apply((st) => setBackground(st, sceneId, e.target.value))}>
            {ASSETS.filter((a) => a.category === "background").map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Row>
        {bgDef && <ParamsEditor defs={bgDef.params} values={sc.background.params} onChange={(k, v) => up((x) => { x.background.params[k] = v; }, `bg:${sceneId}:${k}`)} />}
      </div>

      <div className="group">
        <div className="group-title">Lighting</div>
        <Row label="Sun angle"><ScrubInput value={sc.lighting.sunAzimuth} step={1} precision={0} suffix="°" onChange={(v) => up((x) => { x.lighting.sunAzimuth = v; }, `l:az:${sceneId}`)} /></Row>
        <Row label="Sun height"><ScrubInput value={sc.lighting.sunElevation} min={-90} max={90} step={1} precision={0} suffix="°" onChange={(v) => up((x) => { x.lighting.sunElevation = v; }, `l:el:${sceneId}`)} /></Row>
        <Row label="Intensity"><ScrubInput value={sc.lighting.sunIntensity} min={0} max={10} step={0.02} onChange={(v) => up((x) => { x.lighting.sunIntensity = v; }, `l:in:${sceneId}`)} /></Row>
        <Row label="Ambient"><ScrubInput value={sc.lighting.ambient} min={0} max={3} step={0.01} onChange={(v) => up((x) => { x.lighting.ambient = v; }, `l:am:${sceneId}`)} /></Row>
        <Row label="Color"><div className="color-field"><input type="color" value={sc.lighting.color} onChange={(e) => up((x) => { x.lighting.color = e.target.value; }, `l:c:${sceneId}`)} /><span className="mono">{sc.lighting.color}</span></div></Row>
      </div>

      <div className="group">
        <div className="group-title"><Camera size={12} /> Camera</div>
        <Vec3Row label="Position" value={sampleVec3(sc.camera.tracks.position, t, sc.camera.position)}
          onChange={(v) => store.apply((st) => setCamera(st, sceneId, "position", v, t), `cam:p:${sceneId}`)}
          keyState={keyState(sc.camera.tracks.position, t)} onKey={() => store.apply((st) => toggleCameraKey(st, sceneId, "position", t))} />
        <Vec3Row label="Look at" value={sampleVec3(sc.camera.tracks.target, t, sc.camera.target)}
          onChange={(v) => store.apply((st) => setCamera(st, sceneId, "target", v, t), `cam:t:${sceneId}`)}
          keyState={keyState(sc.camera.tracks.target, t)} onKey={() => store.apply((st) => toggleCameraKey(st, sceneId, "target", t))} />
        <Row label="Field of view"><ScrubInput value={sc.camera.fov} min={5} max={120} step={0.5} precision={1} suffix="°" onChange={(v) => up((x) => { x.camera.fov = v; }, `cam:f:${sceneId}`)} /></Row>
      </div>

      <div className="group">
        <div className="group-title">Particles</div>
        <Row label="Enabled"><Toggle checked={sc.particles.enabled} onChange={(b) => store.apply((st) => setParticles(st, sceneId, b, sc.particles.asset))} /></Row>
        {sc.particles.enabled && ptDef && <ParamsEditor defs={ptDef.params} values={sc.particles.params} onChange={(k, v) => up((x) => { x.particles.params[k] = v; }, `pt:${sceneId}:${k}`)} />}
      </div>

      <div className="group">
        <div className="group-title"><History size={12} /> History</div>
        {history === null ? (
          <button className="btn" onClick={() => void api.sceneHistory(ed.project!.project.id, sceneId).then(setHistory).catch(() => setHistory([]))}>Show saved versions</button>
        ) : history.length === 0 ? (
          <div className="empty-hint">No saved versions yet. Versions are kept each time the scene is saved.</div>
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
  const ownerName = sel.owner.kind === "camera" ? "Camera" : scene.objects.find((o) => o.id === (sel.owner as { objectId: string }).objectId)?.name ?? "Object";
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
        <div className="empty-hint">Easing shapes the motion from this key to the next one. Edit the value by moving the object (auto-key).</div>
      </div>
    </div>
  );
}
