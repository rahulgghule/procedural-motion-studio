import { useState } from "react";
import { Camera, Eye, EyeOff, GripVertical, Image, Lock, LockOpen, Plus, Sparkles, Sun } from "lucide-react";
import { SCENE_TEMPLATES, getAssetDef } from "@pms/shared";
import { useEditor, type Selection } from "../../editor/EditorContext";
import { useLibrary } from "../../library/LibraryContext";
import { moveObjectLayer, moveScene, setParticles, updateObject } from "../../project/ops";
import { useProject } from "../../project/ProjectContext";
import { useContextMenu } from "../../ui/ContextMenu";
import { MenuList } from "../../ui/MenuList";
import { Popover } from "../../ui/Popover";

const isSel = (a: Selection, b: Selection) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Scene panel: all scenes (click = make active, drag = reorder) and the layers of
 * the active scene (camera, lighting, background, particles, then objects; top of
 * the list = drawn in front). Selecting a layer shows it in the Inspector.
 */
export function ScenePanel() {
  const ed = useEditor();
  const store = useProject();
  const library = useLibrary();
  const openMenu = useContextMenu();
  const [drag, setDrag] = useState<{ kind: "scene" | "layer"; id: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const s = ed.project;
  const sc = ed.currentScene;
  if (!s) return <div className="panel-scroll" />;

  const objectAssets = library.assets.filter((a) => a.status === "approved" && getAssetDef(a.base)?.category === "object");
  const layerRow = (sel: Selection, icon: React.ReactNode, name: string, meta: string, extra?: React.ReactNode) => (
    <div className={`layer-row fixed ${isSel(ed.selection, sel) ? "selected" : ""}`} onClick={() => ed.select(sel)}>
      <span className="layer-icon">{icon}</span>
      <span className="layer-name">{name}</span>
      <span className="layer-meta">{meta}</span>
      {extra}
    </div>
  );

  return (
    <div className="panel-scroll scene-panel">
      <div className="group">
        <div className="group-title">Scenes <span className="count">{ed.layout.length}</span>
          <Popover buttonClassName="icon-btn" width={250} title="Add scene" button={<Plus size={13} />}>
            {(close) => <MenuList close={close} items={Object.entries(SCENE_TEMPLATES).map(([k, t]) => ({ label: t.label, hint: t.hint, onClick: () => ed.actions.addScene(k) }))} />}
          </Popover>
        </div>
        {ed.layout.map((slot) => (
          <div key={slot.id} draggable
            className={`layer-row ${ed.currentSlot?.id === slot.id ? "active-scene" : ""} ${over === slot.id && drag?.kind === "scene" ? "drop-over" : ""}`}
            onClick={() => { ed.seek(slot.start); ed.select({ kind: "scene", sceneId: slot.id }); }}
            onDoubleClick={() => void ed.actions.renameScene(slot.id)}
            onDragStart={() => setDrag({ kind: "scene", id: slot.id })}
            onDragOver={(e) => { if (drag?.kind === "scene") { e.preventDefault(); setOver(slot.id); } }}
            onDrop={() => { if (drag?.kind === "scene") store.apply((st) => moveScene(st, drag.id, slot.index)); setDrag(null); setOver(null); }}
            onDragEnd={() => { setDrag(null); setOver(null); }}
            onContextMenu={(e) => openMenu(e, [
              { label: "Rename…", onClick: () => void ed.actions.renameScene(slot.id) },
              { label: "Duplicate", onClick: () => ed.actions.duplicateScene(slot.id) },
              "sep",
              { label: "Delete scene", danger: true, disabled: ed.layout.length <= 1, onClick: () => void ed.actions.deleteScene(slot.id) },
            ])}
            title="Click to edit this scene · drag to reorder · double-click to rename">
            <GripVertical size={12} className="grip" />
            <span className="scene-index mono">{slot.index + 1}</span>
            <span className="layer-name">{s.scenes[slot.id]?.name}</span>
            <span className="layer-meta mono">{slot.duration.toFixed(1)}s</span>
          </div>
        ))}
      </div>

      {sc && (
        <div className="group">
          <div className="group-title">Layers · {sc.name} <span className="count">{sc.objects.length + 3}</span>
            <Popover buttonClassName="icon-btn" width={260} title="Add layer" button={<Plus size={13} />}>
              {(close) => <MenuList close={close} items={[
                { section: "3D (code)" },
                ...objectAssets.filter((a) => getAssetDef(a.base)?.space !== "screen").map((a) => ({ label: a.name, hint: a.description, onClick: () => ed.actions.addAsset(a.id) })),
                { section: "2D (screen)" },
                ...objectAssets.filter((a) => getAssetDef(a.base)?.space === "screen").map((a) => ({ label: a.name, hint: a.description, onClick: () => ed.actions.addAsset(a.id) })),
              ]} />}
            </Popover>
          </div>
          {[...sc.objects].reverse().map((o) => {
            const sel: Selection = { kind: "object", sceneId: sc.id, objectId: o.id };
            return (
              <div key={o.id} draggable
                className={`layer-row ${isSel(ed.selection, sel) ? "selected" : ""} ${over === o.id && drag?.kind === "layer" ? "drop-over" : ""} ${o.visible ? "" : "hidden-layer"}`}
                onClick={() => ed.select(sel)}
                onDragStart={() => setDrag({ kind: "layer", id: o.id })}
                onDragOver={(e) => { if (drag?.kind === "layer") { e.preventDefault(); setOver(o.id); } }}
                onDrop={() => {
                  if (drag?.kind === "layer") store.apply((st) => moveObjectLayer(st, sc.id, drag.id, sc.objects.findIndex((x) => x.id === o.id)));
                  setDrag(null); setOver(null);
                }}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                onContextMenu={(e) => { ed.select(sel); openMenu(e, [
                  { label: "Duplicate", shortcut: "Ctrl+D", onClick: () => ed.actions.duplicateSelection() },
                  { label: "Save to library…", onClick: () => void ed.actions.saveToLibrary() },
                  "sep",
                  { label: "Delete layer", shortcut: "Del", danger: true, onClick: () => ed.actions.deleteSelection() },
                ]); }}
                title="Click to select · drag to change the layer order (top = in front)">
                <GripVertical size={12} className="grip" />
                <span className={`space-badge ${o.space}`}>{o.space === "screen" ? "2D" : "3D"}</span>
                <span className="layer-name">{o.name}</span>
                <span className="layer-meta">{getAssetDef(o.asset)?.name}</span>
                <button className="icon-btn" title={o.locked ? "Unlock (AI may edit)" : "Lock (AI won't edit)"}
                  onClick={(e) => { e.stopPropagation(); store.apply((st) => updateObject(st, sc.id, o.id, (x) => { x.locked = !x.locked; })); }}>
                  {o.locked ? <Lock size={12} /> : <LockOpen size={12} className="faint" />}
                </button>
                <button className="icon-btn" title={o.visible ? "Hide" : "Show"}
                  onClick={(e) => { e.stopPropagation(); store.apply((st) => updateObject(st, sc.id, o.id, (x) => { x.visible = !x.visible; })); }}>
                  {o.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                </button>
              </div>
            );
          })}
          {sc.objects.length === 0 && <div className="empty-hint">No layers yet. Add one with + or drag from the Asset library.</div>}
          <div className="layer-sep" />
          {layerRow({ kind: "camera", sceneId: sc.id }, <Camera size={13} />, "Camera", sc.camera.motion ? getAssetDef(sc.camera.motion.asset)?.name ?? "" : "still")}
          {layerRow({ kind: "layer", sceneId: sc.id, layer: "lighting" }, <Sun size={13} />, "Lighting", `${Math.round(sc.lighting.sunAzimuth)}° sun`)}
          {layerRow({ kind: "layer", sceneId: sc.id, layer: "particles" }, <Sparkles size={13} />, "Particles", sc.particles.enabled ? getAssetDef(sc.particles.asset)?.name ?? "" : "off",
            <button className="icon-btn" title={sc.particles.enabled ? "Turn off" : "Turn on"}
              onClick={(e) => { e.stopPropagation(); store.apply((st) => setParticles(st, sc.id, !sc.particles.enabled, sc.particles.asset)); }}>
              {sc.particles.enabled ? <Eye size={12} /> : <EyeOff size={12} />}
            </button>)}
          {layerRow({ kind: "layer", sceneId: sc.id, layer: "background" }, <Image size={13} />, "Background", getAssetDef(sc.background.asset)?.name ?? "",
            sc.background.locked ? <span title="Locked to the camera"><Lock size={11} className="faint" /></span> : undefined)}
        </div>
      )}
    </div>
  );
}
