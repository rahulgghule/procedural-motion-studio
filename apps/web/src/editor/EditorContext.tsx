import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  getAssetDef, locate, sceneLayout, totalDuration, uid,
  type AudioTrack, type HealthStatus, type ProjectState, type SceneDoc, type SceneSlot,
} from "@pms/shared";
import { useExport } from "../panels/ExportPanel/useExport";
import {
  addObject, addScene, deleteClip, deleteKey, deleteObject, deleteScene, duplicateObject, duplicateScene,
  setBackground, setParticles, updateScene, type KeyOwner,
} from "../project/ops";
import { useProject } from "../project/ProjectContext";
import { useDialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { useAudioPreview } from "./audioPreview";

export type Selection =
  | { kind: "none" }
  | { kind: "scene"; sceneId: string }
  | { kind: "object"; sceneId: string; objectId: string }
  | { kind: "camera"; sceneId: string }
  | { kind: "audio"; clipId: string }
  | { kind: "key"; sceneId: string; owner: KeyOwner; index: number };

export type GizmoMode = "translate" | "rotate" | "scale";
export interface ExportOpts { encoder: "auto" | "nvenc" | "cpu"; quality: "draft" | "standard" | "high" }

export interface EditorActions {
  addScene: (template: string) => void;
  duplicateScene: (id: string) => void;
  deleteScene: (id: string) => Promise<void>;
  renameScene: (id: string) => Promise<void>;
  addAsset: (assetId: string) => void;
  deleteSelection: () => void;
  duplicateSelection: () => void;
  importAudio: (track: AudioTrack) => void;
  newProject: () => Promise<void>;
  exportVideo: () => Promise<void>;
  showShortcuts: () => void;
}

export interface EditorState {
  project: ProjectState | null;
  time: number;
  playing: boolean;
  seek: (t: number) => void;
  togglePlay: () => void;
  fps: number;
  layout: SceneSlot[];
  total: number;
  /** Scene on screen at the playhead, and the time inside it. */
  currentSlot: SceneSlot | null;
  currentScene: SceneDoc | null;
  localTime: number;
  selection: Selection;
  select: (s: Selection) => void;
  gizmo: GizmoMode;
  setGizmo: (g: GizmoMode) => void;
  exportOpts: ExportOpts;
  setExportOpts: (o: ExportOpts) => void;
  exp: ReturnType<typeof useExport>;
  health?: HealthStatus;
  previewAsset: string;
  setPreviewAsset: (id: string) => void;
  actions: EditorActions;
}

const Ctx = createContext<EditorState | null>(null);
export function useEditor(): EditorState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useEditor outside EditorProvider");
  return v;
}

export const SHORTCUTS: [string, string][] = [
  ["Space", "Play / pause"], ["J / K / L", "Back 1 s / pause / play"], ["← / →", "Previous / next frame"], ["Home / End", "Start / end"],
  ["W / E / R", "Move / rotate / scale gizmo"], ["Click", "Select object in viewport"], ["Esc", "Deselect"],
  ["Delete", "Delete selection"], ["Ctrl+D", "Duplicate selection"], ["Ctrl+Z", "Undo"], ["Ctrl+Y / Ctrl+Shift+Z", "Redo"],
  ["Ctrl+S", "Save now (autosave is on)"], ["Ctrl+E", "Export video"], ["F11", "Full screen"],
];

export function EditorProvider({ health, children }: { health?: HealthStatus; children: ReactNode }) {
  const store = useProject();
  const dialog = useDialog();
  const toast = useToast();
  const state = store.state;
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selection, select] = useState<Selection>({ kind: "none" });
  const [gizmo, setGizmo] = useState<GizmoMode>("translate");
  const [exportOpts, setExportOpts] = useState<ExportOpts>({ encoder: "auto", quality: "standard" });
  const [previewAsset, setPreviewAsset] = useState("earth");
  const exp = useExport();

  const layout = useMemo(() => (state ? sceneLayout(state) : []), [state]);
  const total = totalDuration(layout);
  const loc = locate(layout, time);
  const currentScene = loc && state ? state.scenes[loc.slot.id] ?? null : null;
  const fps = state?.project.output.fps ?? 30;

  // New project → reset playhead and selection.
  const projectId = state?.project.id;
  useEffect(() => { setTime(0); setPlaying(false); select({ kind: "none" }); }, [projectId]);
  useEffect(() => { if (time > total) setTime(total); }, [time, total]);

  // Playback: stops at the end of the timeline.
  const last = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    last.current = performance.now();
    const tick = (now: number) => {
      const dt = (now - last.current) / 1000;
      last.current = now;
      setTime((t) => {
        if (t + dt >= total) { setPlaying(false); return total; }
        return t + dt;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);
  useAudioPreview(state, time, playing);

  const seek = useCallback((t: number) => { setPlaying(false); setTime(Math.max(0, t)); }, []);
  const togglePlay = useCallback(() => {
    setPlaying((p) => {
      if (!p) setTime((t) => (t >= total - 1e-3 ? 0 : t));
      return !p;
    });
  }, [total]);

  // ---------- actions (shared by menus, shortcuts and right-click menus) ----------
  const latest = useRef({ state, selection, time, loc, currentScene, exportOpts });
  latest.current = { state, selection, time, loc, currentScene, exportOpts };

  const actions = useMemo<EditorActions>(() => {
    const importInput = (track: AudioTrack) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,audio/*";
      input.onchange = async () => {
        const f = input.files?.[0];
        if (!f) return;
        const id = await store.importAudio(f, track, latest.current.time);
        if (id) select({ kind: "audio", clipId: id });
      };
      input.click();
    };
    return {
      addScene: (template) => {
        const cur = latest.current;
        const id = uid("scene");
        store.apply((s) => addScene(s, template, cur.loc?.slot.id, id).state);
        select({ kind: "scene", sceneId: id });
        // Jump to the new scene once the layout updates.
        setTimeout(() => {
          const s = latest.current.state;
          if (s) { const slot = sceneLayout(s).find((x) => x.id === id); if (slot) seek(slot.start); }
        }, 0);
      },
      duplicateScene: (id) => {
        const nid = uid("scene");
        store.apply((s) => duplicateScene(s, id, nid).state);
        select({ kind: "scene", sceneId: nid });
      },
      deleteScene: async (id) => {
        const s = latest.current.state;
        if (!s || s.project.scenes.length <= 1) { toast.show("A project needs at least one scene", "info"); return; }
        const ok = await dialog.confirm({ title: "Delete scene", message: `Delete "${s.scenes[id]?.name}"? You can undo with Ctrl+Z.`, confirmText: "Delete", danger: true });
        if (ok) { store.apply((st) => deleteScene(st, id)); select({ kind: "none" }); }
      },
      renameScene: async (id) => {
        const s = latest.current.state;
        const name = await dialog.prompt({ title: "Rename scene", label: "Scene name", initial: s?.scenes[id]?.name, confirmText: "Rename" });
        if (name) store.apply((st) => updateScene(st, id, (sc) => { sc.name = name.slice(0, 80); }));
      },
      addAsset: (assetId) => {
        const cur = latest.current;
        const def = getAssetDef(assetId);
        if (!cur.loc || !def) return;
        const sceneId = cur.loc.slot.id;
        if (def.category === "object") {
          const id = uid("obj");
          store.apply((s) => addObject(s, sceneId, assetId, id).state);
          select({ kind: "object", sceneId, objectId: id });
        } else if (def.category === "background") {
          store.apply((s) => setBackground(s, sceneId, assetId));
          select({ kind: "scene", sceneId });
        } else {
          store.apply((s) => setParticles(s, sceneId, true, assetId));
          select({ kind: "scene", sceneId });
        }
        toast.show(`${def.name} added to ${cur.state?.scenes[sceneId]?.name}`, "success");
      },
      deleteSelection: () => {
        const sel = latest.current.selection;
        if (sel.kind === "object") { store.apply((s) => deleteObject(s, sel.sceneId, sel.objectId)); select({ kind: "none" }); }
        else if (sel.kind === "audio") { store.apply((s) => deleteClip(s, sel.clipId)); select({ kind: "none" }); }
        else if (sel.kind === "key") { store.apply((s) => deleteKey(s, sel.sceneId, sel.owner, sel.index)); select({ kind: "none" }); }
        else if (sel.kind === "scene") void actions.deleteScene(sel.sceneId);
      },
      duplicateSelection: () => {
        const sel = latest.current.selection;
        if (sel.kind === "object") {
          const id = uid("obj");
          store.apply((s) => duplicateObject(s, sel.sceneId, sel.objectId, id).state);
          select({ kind: "object", sceneId: sel.sceneId, objectId: id });
        } else if (sel.kind === "scene") actions.duplicateScene(sel.sceneId);
      },
      importAudio: importInput,
      newProject: async () => {
        const name = await dialog.prompt({ title: "New project", label: "Project name", placeholder: "Solar system explainer", confirmText: "Create" });
        if (name) await store.create(name);
      },
      exportVideo: async () => {
        const cur = latest.current;
        if (!cur.state) return;
        if (!(await store.save())) return; // the server renders what is saved on disk
        const o = cur.state.project.output;
        void exp.start({ projectId: cur.state.project.id, resolution: o.resolution, aspect: o.aspect, fps: o.fps, ...cur.exportOpts });
      },
      showShortcuts: () => dialog.info({
        title: "Keyboard shortcuts",
        body: <table className="shortcut-table"><tbody>{SHORTCUTS.map(([k, v]) => <tr key={k}><td><kbd className="menu-kbd">{k}</kbd></td><td>{v}</td></tr>)}</tbody></table>,
      }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.apply, store.importAudio, store.create, store.save, dialog, toast, exp.start, seek]);

  // ---------- keyboard shortcuts (ignored while typing) ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if (document.querySelector(".dialog-backdrop")) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const step = 1 / fps;
      const handled = () => e.preventDefault();
      if (ctrl && k === "z" && !e.shiftKey) { handled(); store.undo(); }
      else if (ctrl && (k === "y" || (k === "z" && e.shiftKey))) { handled(); store.redo(); }
      else if (ctrl && k === "s") { handled(); void store.save().then((ok) => ok && toast.show("Saved", "success")); }
      else if (ctrl && k === "d") { handled(); actions.duplicateSelection(); }
      else if (ctrl && k === "e") { handled(); void actions.exportVideo(); }
      else if (ctrl) return;
      else if (e.code === "Space") { handled(); togglePlay(); }
      else if (k === "k") setPlaying(false);
      else if (k === "l") setPlaying(true);
      else if (k === "j") seek(Math.max(0, time - 1));
      else if (e.key === "Home") seek(0);
      else if (e.key === "End") seek(total);
      else if (e.key === "ArrowLeft") { handled(); seek(Math.max(0, time - step)); }
      else if (e.key === "ArrowRight") { handled(); seek(Math.min(total, time + step)); }
      else if (k === "w") setGizmo("translate");
      else if (k === "e") setGizmo("rotate");
      else if (k === "r") setGizmo("scale");
      else if (e.key === "Escape") select({ kind: "none" });
      else if (e.key === "Delete" || e.key === "Backspace") { handled(); actions.deleteSelection(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions, fps, seek, store, time, togglePlay, toast, total]);

  const value = useMemo<EditorState>(() => ({
    project: state, time, playing, seek, togglePlay, fps, layout, total,
    currentSlot: loc?.slot ?? null, currentScene, localTime: loc?.local ?? 0,
    selection, select, gizmo, setGizmo, exportOpts, setExportOpts, exp, health, previewAsset, setPreviewAsset, actions,
  }), [state, time, playing, seek, togglePlay, fps, layout, total, loc?.slot, loc?.local, currentScene, selection, gizmo, exportOpts, exp, health, previewAsset, actions]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
