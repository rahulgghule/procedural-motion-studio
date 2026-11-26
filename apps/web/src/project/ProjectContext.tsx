import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { uid, type AudioTrack, type ProjectState, type ProjectSummary } from "@pms/shared";
import { api } from "../api/client";
import { useToast } from "../ui/Toast";
import { historyReducer, initialHistory } from "./history";
import { addClip, replaceScene } from "./ops";

const LAST_KEY = "pms.lastProject";
const AUTOSAVE_MS = 1500;

export interface ProjectStore {
  state: ProjectState | null;
  loading: boolean;
  /** Apply an edit (pure op). Same `key` within 800 ms = one undo step. */
  apply: (fn: (s: ProjectState) => ProjectState, key?: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  dirty: boolean;
  saving: boolean;
  lastSavedAt?: string;
  save: () => Promise<boolean>;
  projects: ProjectSummary[];
  refreshProjects: () => Promise<void>;
  open: (id: string) => Promise<void>;
  create: (name: string) => Promise<void>;
  importAudio: (file: File, track: AudioTrack, start: number) => Promise<string | null>;
  restoreSnapshot: (sceneId: string, file: string) => Promise<void>;
}

const Ctx = createContext<ProjectStore | null>(null);
export function useProject(): ProjectStore {
  const v = useContext(Ctx);
  if (!v) throw new Error("useProject outside ProjectProvider");
  return v;
}

/** Loads, edits (with undo), autosaves and switches projects. */
export function ProjectProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [h, dispatch] = useReducer(historyReducer, initialHistory);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string>();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const latest = useRef(h);
  latest.current = h;

  const refreshProjects = useCallback(async () => {
    try { setProjects(await api.listProjects()); } catch { /* server offline */ }
  }, []);

  const save = useCallback(async () => {
    const cur = latest.current;
    if (!cur.present) return false;
    if (cur.version === cur.savedVersion) return true;
    setSaving(true);
    try {
      const r = await api.saveProject(cur.present);
      dispatch({ type: "saved", version: cur.version });
      setLastSavedAt(r.updatedAt);
      return true;
    } catch (e) {
      toast.show(`Couldn't save: ${(e as Error).message}`, "error");
      return false;
    } finally {
      setSaving(false);
    }
  }, [toast]);

  const load = useCallback((s: ProjectState) => {
    dispatch({ type: "load", state: s });
    setLastSavedAt(s.project.updatedAt);
    try { localStorage.setItem(LAST_KEY, s.project.id); } catch { /* ignore */ }
  }, []);

  const open = useCallback(async (id: string) => {
    if (latest.current.present && latest.current.version !== latest.current.savedVersion) await save();
    setLoading(true);
    try {
      load(await api.getProject(id));
    } catch (e) {
      toast.show(`Couldn't open project: ${(e as Error).message}`, "error");
    } finally {
      setLoading(false);
    }
  }, [load, save, toast]);

  const create = useCallback(async (name: string) => {
    if (latest.current.present) await save();
    setLoading(true);
    try {
      load(await api.createProject(name));
      await refreshProjects();
      toast.show(`Project "${name}" created`, "success");
    } catch (e) {
      toast.show(`Couldn't create project: ${(e as Error).message}`, "error");
    } finally {
      setLoading(false);
    }
  }, [load, refreshProjects, save, toast]);

  // First start: open the last project, else the newest, else create one.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (let i = 0; i < 20 && !cancelled; i++) {
        try {
          const list = await api.listProjects();
          if (cancelled) return;
          setProjects(list);
          let last: string | null = null;
          try { last = localStorage.getItem(LAST_KEY); } catch { /* ignore */ }
          const pick = list.find((p) => p.id === last) ?? list[0];
          if (pick) load(await api.getProject(pick.id));
          else { load(await api.createProject("My first project")); setProjects(await api.listProjects()); }
          setLoading(false);
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 1000)); // server still starting
        }
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [load]);

  // Autosave shortly after the last edit.
  const dirty = !!h.present && h.version !== h.savedVersion;
  useEffect(() => {
    if (!dirty) return;
    const t = window.setTimeout(() => void save(), AUTOSAVE_MS);
    return () => window.clearTimeout(t);
  }, [dirty, h.version, save]);

  // Unsaved-changes guard + window title.
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (latest.current.version !== latest.current.savedVersion) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, []);
  useEffect(() => {
    document.title = h.present ? `${dirty ? "● " : ""}${h.present.project.name} — Motion Studio` : "Motion Studio";
  }, [dirty, h.present]);

  const apply = useCallback((fn: (s: ProjectState) => ProjectState, key?: string) => dispatch({ type: "apply", fn, key, now: Date.now() }), []);

  const importAudio = useCallback(async (file: File, track: AudioTrack, start: number) => {
    const s = latest.current.present;
    if (!s) return null;
    try {
      const up = await api.uploadAudio(s.project.id, file);
      const id = uid("clip");
      dispatch({ type: "apply", fn: (cur) => addClip(cur, up, track, start, id).state, now: Date.now() });
      toast.show(`Imported ${up.name} (${up.duration.toFixed(1)} s)`, "success");
      return id;
    } catch (e) {
      toast.show((e as Error).message, "error");
      return null;
    }
  }, [toast]);

  const restoreSnapshot = useCallback(async (sceneId: string, file: string) => {
    const s = latest.current.present;
    if (!s) return;
    try {
      const snap = await api.sceneSnapshot(s.project.id, sceneId, file);
      dispatch({ type: "apply", fn: (cur) => replaceScene(cur, snap), now: Date.now() });
      toast.show("Scene restored. Undo (Ctrl+Z) to go back.", "success");
    } catch (e) {
      toast.show((e as Error).message, "error");
    }
  }, [toast]);

  const value = useMemo<ProjectStore>(() => ({
    state: h.present, loading, apply,
    undo: () => dispatch({ type: "undo" }), redo: () => dispatch({ type: "redo" }),
    canUndo: h.past.length > 0, canRedo: h.future.length > 0,
    dirty, saving, lastSavedAt, save, projects, refreshProjects, open, create, importAudio, restoreSnapshot,
  }), [h.present, h.past.length, h.future.length, loading, apply, dirty, saving, lastSavedAt, save, projects, refreshProjects, open, create, importAudio, restoreSnapshot]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
