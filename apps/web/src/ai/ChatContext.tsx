import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AgentJob } from "@pms/shared";
import { api, type ChatLine } from "../api/client";
import { useEditor } from "../editor/EditorContext";
import { useLibrary } from "../library/LibraryContext";
import { useProject } from "../project/ProjectContext";
import { useDialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { useAi } from "./AiContext";

/**
 * AI chat as an app-level service (v0.6): the conversation and any running agent job live here, not
 * in the chat panel, so work continues when you switch tabs, open Settings or close the panel —
 * until it finishes or you press Stop. History is saved with the project; every agent step is logged.
 */
export interface Line extends ChatLine { job?: AgentJob }
export type ChatMode = "agent" | "ask";
export interface ChatFocus { kind: "none" | "scene" | "object" | "camera" | "layer"; sceneId?: string; objectId?: string; layer?: string; label?: string }

interface ChatApi {
  lines: Line[];
  busy: boolean;
  running: AgentJob | null;
  send: (text: string, mode: ChatMode, focus: ChatFocus) => Promise<boolean>;
  stop: () => void;
  clear: () => void;
}
const Ctx = createContext<ChatApi | null>(null);
export function useChat(): ChatApi {
  const c = useContext(Ctx);
  if (!c) throw new Error("useChat outside ChatProvider");
  return c;
}

const ASK_SYSTEM = "You are the assistant inside Extral Studio, a procedural motion-graphics video editor (3D code assets, 2D titles, camera moves, AI-made assets). " +
  "Tabs: Plan = script → AI shot list → dry run (asset matches, cost) → build scenes onto the timeline, plus the theme editor. Edit = viewport, timeline, scene panel, inspector, AI chat. " +
  "Assets = Asset Review (approve / reject / compare / Create with AI). Review = video review (later). Render = export settings and the render queue. Settings = AI models, routing, budgets, usage. " +
  "Be concise and practical. In this Ask mode you can't change the project; tell the user to switch to Agent mode for changes.";

export function ChatProvider({ children }: { children: ReactNode }) {
  const ai = useAi();
  const ed = useEditor();
  const store = useProject();
  const library = useLibrary();
  const dialog = useDialog();
  const toast = useToast();
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState<AgentJob | null>(null);
  const projectId = ed.project?.project.id;
  const loadedFor = useRef<string | null>(null);
  const latest = useRef({ ed, store });
  latest.current = { ed, store };

  // Load / save the history with the project.
  useEffect(() => {
    if (!projectId) return;
    loadedFor.current = null;
    let alive = true;
    api.chatHistory(projectId).then((r) => { if (alive) { setLines(r.messages ?? []); loadedFor.current = projectId; } })
      .catch(() => { if (alive) { setLines([]); loadedFor.current = projectId; } });
    return () => { alive = false; };
  }, [projectId]);
  useEffect(() => {
    if (!projectId || loadedFor.current !== projectId) return;
    const t = window.setTimeout(() => {
      const keep = lines.filter((l) => !(l.job && l.job.status === "running")).map(({ job, ...l }) => ({ ...l, ...(job ? { jobId: job.id } : {}) }));
      void api.saveChatHistory(projectId, keep).catch(() => undefined);
    }, 400);
    return () => window.clearTimeout(t);
  }, [lines, projectId]);

  const push = (l: Line) => setLines((x) => [...x, { ...l, at: Date.now() }]);
  const replaceLast = (l: Line) => setLines((x) => [...x.slice(0, -1), { ...l, at: Date.now() }]);
  const history = useCallback(() => lines.filter((l) => !l.error && !l.job).slice(-20).map(({ role, content }) => ({ role, content })), [lines]);

  const ask = async (text: string) => {
    const res = await ai.run({ task: "chat", system: ASK_SYSTEM, messages: [...history(), { role: "user", content: text }], maxTokens: 1200, projectId });
    if (res.ok) {
      const u = res.usage;
      push({ role: "assistant", content: res.text.trim() || "(empty reply)", meta: `${res.modelName} · ${u.input}+${u.output} tokens · ${(res.latencyMs / 1000).toFixed(1)} s${res.warning ? ` · ${res.warning}` : ""}` });
      return true;
    }
    push({ role: "assistant", content: "cancelled" in res ? `Not sent: ${res.stop.message}` : res.error, error: true });
    return false;
  };

  const agent = async (text: string, focus: ChatFocus) => {
    const { ed: e0, store: s0 } = latest.current;
    if (!e0.project) { push({ role: "assistant", content: "Open a project first.", error: true }); return false; }
    if (s0.dirty) await s0.save();
    const before = latest.current.ed.project!;
    push({ role: "assistant", content: "Working…" });
    const job = await ai.runAgent({ state: before, history: history(), message: text, projectId, focus },
      (j) => { setRunning(j.status === "running" ? j : null); replaceLast({ role: "assistant", content: "Working…", job: j }); });
    setRunning(null);
    if (!job) { replaceLast({ role: "assistant", content: "Not done.", error: true }); return false; }
    const r = job.result;
    if (r?.state) {
      // The project may have changed while the agent worked: ask before replacing newer edits.
      const now = latest.current.store.state;
      const ok = !now || now === before || JSON.stringify(now.scenes) === JSON.stringify(before.scenes) ||
        await dialog.confirm({ title: "Apply the AI's changes?", message: "You edited the project while the AI was working. Apply its changes on top (your newer edits in those scenes may be replaced)?", confirmText: "Apply" });
      if (ok) latest.current.store.apply(() => r.state!);
    }
    if (job.status === "done") {
      replaceLast({ role: "assistant", content: r?.reply || "Done.", actions: r?.actions, meta: r?.state ? "One undo step: Ctrl+Z" : undefined, job });
      if (r?.state) toast.show("The AI changed the project", "success");
      if (r?.actions.some((a) => /Made|Created|Added/.test(a))) void library.refresh();
      return true;
    }
    const msg = job.status === "cancelled" ? `Stopped.${r?.state ? " What was already done is kept (Ctrl+Z to undo)." : ""}` : job.error ?? (job.stop ? `Stopped: ${job.stop.message}` : "Not done.");
    replaceLast({ role: "assistant", content: msg, error: job.status !== "cancelled", actions: r?.actions, job });
    return false;
  };

  const send = useCallback(async (text: string, mode: ChatMode, focus: ChatFocus) => {
    if (busy) return false;
    push({ role: "user", content: text, meta: mode === "agent" && focus.kind !== "none" ? `About: ${focus.label}` : undefined });
    setBusy(true);
    try { return mode === "agent" ? await agent(text, focus) : await ask(text); }
    finally { setBusy(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, lines, projectId, ai]);

  const stop = useCallback(() => {
    if (running) void api.aiCancelJob(running.id).catch((e: Error) => toast.show(e.message, "error"));
  }, [running, toast]);

  const value = useMemo<ChatApi>(() => ({ lines, busy, running, send, stop, clear: () => setLines([]) }), [lines, busy, running, send, stop]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
