import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  getAssetDef, locate, sceneLayout, totalDuration, uid,
  type AudioTrack, type HealthStatus, type Params, type ProjectState, type SceneDoc, type SceneSlot,
} from "@pms/shared";
import { api } from "../api/client";
import type { PanelType } from "../dock/layoutTree";
import { useLibrary } from "../library/LibraryContext";
import { useExport } from "../panels/ExportPanel/useExport";
import {
  addObject, addScene, deleteClip, deleteKey, deleteObject, deleteScene, duplicateObject, duplicateScene, insertAllKeys,
  setBackground, setCameraMotion, setOutput, setParticlesPreset, updateScene, type AssetPreset, type KeyOwner,
} from "../project/ops";
import { useProject } from "../project/ProjectContext";
import { useDialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { useAudioPreview } from "./audioPreview";

export type LayerKind = "lighting" | "background" | "particles";
export type Selection =
  | { kind: "none" }
  | { kind: "scene"; sceneId: string }
  | { kind: "object"; sceneId: string; objectId: string }
  | { kind: "camera"; sceneId: string }
  | { kind: "layer"; sceneId: string; layer: LayerKind }
  | { kind: "audio"; clipId: string }
  | { kind: "key"; sceneId: string; owner: KeyOwner; index: number }
  | { kind: "asset"; assetId: string };

export type GizmoMode = "translate" | "rotate" | "scale";
export type ViewMode = "edit" | "camera";
export interface ExportRange { mode: "all" | "one" | "range"; from: number; to: number }
export interface ExportOpts {
  encoder: "auto" | "nvenc" | "cpu"; quality: "draft" | "standard" | "high"; range: ExportRange;
  /** v0.6 */
  codec: "h264" | "h265"; rateControl: "preset" | "crf" | "bitrate"; crf: number; bitrateMbps: number; audioBitrate: 96 | 128 | 192 | 256 | 320; audioRate: 44100 | 48000;
}

export interface EditorActions {
  addScene: (template: string) => void;
  duplicateScene: (id: string) => void;
  deleteScene: (id: string) => Promise<void>;
  renameScene: (id: string) => Promise<void>;
  /** Add a library asset (or built-in code asset id) to the current scene. */
  addAsset: (id: string, params?: Params) => void;
  deleteSelection: () => void;
  duplicateSelection: () => void;
  insertKeys: () => void;
  saveToLibrary: () => Promise<void>;
  importAudio: (track: AudioTrack) => void;
  newProject: () => Promise<void>;
  chooseExportFolder: () => Promise<string | null>;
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
  /** Scene on screen at the playhead (the active scene), and the time inside it. */
  currentSlot: SceneSlot | null;
  currentScene: SceneDoc | null;
  localTime: number;
  selection: Selection;
  select: (s: Selection) => void;
  gizmo: GizmoMode;
  setGizmo: (g: GizmoMode) => void;
  viewMode: ViewMode;
  setViewMode: (v: ViewMode) => void;
  /** Panel the user last clicked: decides which context shortcuts apply. */
  activePanel: { id: string; type: PanelType } | null;
  setActivePanel: (p: { id: string; type: PanelType } | null) => void;
  /** Parameter values being tried on a library asset (Inspector → Asset preview). */
  assetDraft: { assetId: string; params: Params } | null;
  setAssetDraft: (d: { assetId: string; params: Params } | null) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (b: boolean) => void;
  exportOpts: ExportOpts;
  setExportOpts: (o: ExportOpts) => void;
  exp: ReturnType<typeof useExport>;
  health?: HealthStatus;
  previewAsset: string;
  setPreviewAsset: (id: string) => void;
  actions: EditorActions;
}

const Ctx = createContext<EditorState | null>(null);
/** Scene indices (0-based, inclusive) to export, or null for the whole video. Clamped to the project. */
export function exportWindow(r: ExportRange, sceneCount: number): { from: number; to: number } | null {
  if (r.mode === "all" || sceneCount <= 0) return null;
  const c = (i: number) => Math.max(0, Math.min(sceneCount - 1, Math.floor(i)));
  const from = c(r.from);
  const to = r.mode === "one" ? from : c(r.to);
  return { from: Math.min(from, to), to: Math.max(from, to) };
}

export function useEditor(): EditorState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useEditor outside EditorProvider");
  return v;
}

export function EditorProvider({ health, children }: { health?: HealthStatus; children: ReactNode }) {
  const store = useProject();
  const library = useLibrary();
  const dialog = useDialog();
  const toast = useToast();
  const state = store.state;
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selection, select] = useState<Selection>({ kind: "none" });
  const [gizmo, setGizmo] = useState<GizmoMode>("translate");
  const [viewMode, setViewMode] = useState<ViewMode>("edit");
  const [activePanel, setActivePanel] = useState<{ id: string; type: PanelType } | null>(null);
  const [assetDraft, setAssetDraft] = useState<{ assetId: string; params: Params } | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [exportOpts, setExportOpts] = useState<ExportOpts>({ encoder: "auto", quality: "standard", range: { mode: "all", from: 0, to: 0 }, codec: "h264", rateControl: "preset", crf: 20, bitrateMbps: 12, audioBitrate: 192, audioRate: 48000 });
  const [previewAsset, setPreviewAsset] = useState("earth");
  const exp = useExport();

  const layout = useMemo(() => (state ? sceneLayout(state) : []), [state]);
  const total = totalDuration(layout);
  const loc = locate(layout, time);
  const currentScene = loc && state ? state.scenes[loc.slot.id] ?? null : null;
  const fps = state?.project.output.fps ?? 30;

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
  const latest = useRef({ state, selection, time, loc, currentScene, exportOpts, library });
  latest.current = { state, selection, time, loc, currentScene, exportOpts, library };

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
    const self: EditorActions = {
      addScene: (template) => {
        const cur = latest.current;
        const id = uid("scene");
        store.apply((s) => addScene(s, template, cur.loc?.slot.id, id).state);
        select({ kind: "scene", sceneId: id });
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
      addAsset: (id, params) => {
        const cur = latest.current;
        if (!cur.loc) return;
        const lib = cur.library.get(id);
        const base = lib?.base ?? id;
        const def = getAssetDef(base);
        if (!def) return;
        const preset: AssetPreset = {
          params: { ...(lib?.params ?? {}), ...(params ?? {}) },
          ...(lib ? { library: { id: lib.id, version: lib.version }, name: lib.name } : {}),
        };
        const sceneId = cur.loc.slot.id;
        if (def.category === "object") {
          const oid = uid("obj");
          store.apply((s) => addObject(s, sceneId, base, oid, preset).state);
          select({ kind: "object", sceneId, objectId: oid });
        } else if (def.category === "background") {
          store.apply((s) => setBackground(s, sceneId, base, preset));
          select({ kind: "layer", sceneId, layer: "background" });
        } else if (def.category === "particles") {
          store.apply((s) => setParticlesPreset(s, sceneId, base, preset));
          select({ kind: "layer", sceneId, layer: "particles" });
        } else {
          store.apply((s) => setCameraMotion(s, sceneId, base, preset));
          select({ kind: "camera", sceneId });
        }
        toast.show(`${lib?.name ?? def.name} added to ${cur.state?.scenes[sceneId]?.name}`, "success");
      },
      deleteSelection: () => {
        const sel = latest.current.selection;
        if (sel.kind === "object") { store.apply((s) => deleteObject(s, sel.sceneId, sel.objectId)); select({ kind: "none" }); }
        else if (sel.kind === "audio") { store.apply((s) => deleteClip(s, sel.clipId)); select({ kind: "none" }); }
        else if (sel.kind === "key") { store.apply((s) => deleteKey(s, sel.sceneId, sel.owner, sel.index)); select({ kind: "none" }); }
        else if (sel.kind === "scene") void self.deleteScene(sel.sceneId);
      },
      duplicateSelection: () => {
        const sel = latest.current.selection;
        if (sel.kind === "object") {
          const id = uid("obj");
          store.apply((s) => duplicateObject(s, sel.sceneId, sel.objectId, id).state);
          select({ kind: "object", sceneId: sel.sceneId, objectId: id });
        } else if (sel.kind === "scene") self.duplicateScene(sel.sceneId);
      },
      insertKeys: () => {
        const cur = latest.current;
        const sel = cur.selection;
        if (sel.kind !== "object" || cur.loc?.slot.id !== sel.sceneId) { toast.show("Select a layer in the current scene first", "info"); return; }
        store.apply((s) => insertAllKeys(s, sel.sceneId, sel.objectId, cur.loc!.local));
      },
      saveToLibrary: async () => {
        const cur = latest.current;
        const sel = cur.selection;
        const sc = "sceneId" in sel ? cur.state?.scenes[sel.sceneId] : undefined;
        if (!sc) return;
        let base = "";
        let params: Params = {};
        let suggested = "";
        if (sel.kind === "object") {
          const o = sc.objects.find((x) => x.id === sel.objectId);
          if (!o) return;
          base = o.asset; params = o.params; suggested = o.name;
        } else if (sel.kind === "camera" && sc.camera.motion) {
          base = sc.camera.motion.asset; params = sc.camera.motion.params; suggested = `${getAssetDef(base)?.name} (${sc.name})`;
        } else if (sel.kind === "layer" && sel.layer === "background") {
          base = sc.background.asset; params = sc.background.params; suggested = `${getAssetDef(base)?.name} (${sc.name})`;
        } else return;
        const name = await dialog.prompt({ title: "Save to library", label: "Asset name (it goes to Asset Review first)", initial: suggested, confirmText: "Send to review" });
        if (name) await cur.library.create({ name, base, params, source: "promoted" });
      },
      importAudio: importInput,
      newProject: async () => {
        const name = await dialog.prompt({ title: "New project", label: "Project name", placeholder: "Solar system explainer", confirmText: "Create" });
        if (name) await store.create(name);
      },
      chooseExportFolder: async () => {
        const cur = latest.current;
        try {
          const r = await api.pickFolder(cur.state?.project.output.exportDir);
          if (r.path) store.apply((s) => setOutput(s, { exportDir: r.path! }));
          return r.path;
        } catch (e) {
          toast.show((e as Error).message, "error");
          return null;
        }
      },
      exportVideo: async () => {
        const cur = latest.current;
        if (!cur.state) return;
        if (!cur.state.project.output.exportDir) {
          toast.show("Choose where to save exported videos", "info");
          if (!(await self.chooseExportFolder())) { toast.show("Export cancelled: no export location chosen", "info"); return; }
          await new Promise((r) => setTimeout(r, 30)); // let the store pick up the new location
        }
        if (!(await store.save())) return; // the server renders what is saved on disk
        const st = latest.current.state!;
        const o = st.project.output;
        const { encoder, quality, range, codec, rateControl, crf, bitrateMbps, audioBitrate, audioRate } = latest.current.exportOpts;
        const w = exportWindow(range, st.project.scenes.length);
        void exp.start({ projectId: st.project.id, resolution: o.resolution, aspect: o.aspect, fps: o.fps, encoder, quality, codec, rateControl,
          ...(rateControl === "crf" ? { crf } : {}), ...(rateControl === "bitrate" ? { bitrateMbps } : {}), audioBitrate, audioRate, ...(w ? { scenes: w } : {}) });
      },
      showShortcuts: () => setShortcutsOpen(true),
    };
    return self;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.apply, store.importAudio, store.create, store.save, dialog, toast, exp.start, seek]);

  // ---------- keyboard shortcuts: global, then the active panel's (see shortcuts.ts) ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if (document.querySelector(".dialog-backdrop")) return;
      if (shortcutsOpen) { if (e.key === "Escape") setShortcutsOpen(false); return; }
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const step = 1 / fps;
      const handled = () => e.preventDefault();
      // Global
      if (ctrl && k === "z" && !e.shiftKey) { handled(); store.undo(); return; }
      if (ctrl && (k === "y" || (k === "z" && e.shiftKey))) { handled(); store.redo(); return; }
      if (ctrl && k === "s") { handled(); void store.save().then((ok) => ok && toast.show("Saved", "success")); return; }
      if (ctrl && k === "d") { handled(); actions.duplicateSelection(); return; }
      if (ctrl && k === "e") { handled(); void actions.exportVideo(); return; }
      if (ctrl) return;
      if (e.code === "Space") { handled(); togglePlay(); return; }
      if (e.key === "Home") { seek(0); return; }
      if (e.key === "End") { seek(total); return; }
      if (e.key === "ArrowLeft") { handled(); seek(Math.max(0, time - step)); return; }
      if (e.key === "ArrowRight") { handled(); seek(Math.min(total, time + step)); return; }
      if (e.key === "Escape") { if (viewMode === "camera") setViewMode("edit"); else select({ kind: "none" }); return; }
      if (e.key === "Delete" || e.key === "Backspace") { handled(); actions.deleteSelection(); return; }
      // Viewport (when active)
      if (activePanel?.type === "viewport") {
        if (k === "g") setGizmo("translate");
        else if (k === "r") setGizmo("rotate");
        else if (k === "s") setGizmo("scale");
        else if (e.key === "0") setViewMode(viewMode === "camera" ? "edit" : "camera");
        else if (k === "x") actions.deleteSelection();
        else if (k === "d" && e.shiftKey) actions.duplicateSelection();
        return;
      }
      // Timeline (when active)
      if (activePanel?.type === "timeline") {
        if (k === "k") setPlaying(false);
        else if (k === "l") setPlaying(true);
        else if (k === "j") seek(Math.max(0, time - 1));
        else if (k === "i") actions.insertKeys();
        else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          handled();
          const i = loc?.slot.index ?? 0;
          const target = layout[e.key === "ArrowUp" ? Math.max(0, i - 1) : Math.min(layout.length - 1, i + 1)];
          if (target) { seek(target.start); select({ kind: "scene", sceneId: target.id }); }
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions, activePanel, fps, layout, loc?.slot.index, seek, shortcutsOpen, store, time, togglePlay, toast, total, viewMode]);

  const value = useMemo<EditorState>(() => ({
    project: state, time, playing, seek, togglePlay, fps, layout, total,
    currentSlot: loc?.slot ?? null, currentScene, localTime: loc?.local ?? 0,
    selection, select, gizmo, setGizmo, viewMode, setViewMode, activePanel, setActivePanel, assetDraft, setAssetDraft,
    shortcutsOpen, setShortcutsOpen, exportOpts, setExportOpts, exp, health, previewAsset, setPreviewAsset, actions,
  }), [state, time, playing, seek, togglePlay, fps, layout, total, loc?.slot, loc?.local, currentScene, selection, gizmo, viewMode,
    activePanel, assetDraft, shortcutsOpen, exportOpts, exp, health, previewAsset, actions]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
