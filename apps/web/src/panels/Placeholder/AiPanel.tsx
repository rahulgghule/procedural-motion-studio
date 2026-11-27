import { useEffect, useRef, useState } from "react";
import { Box, Camera, Check, Clapperboard, Copy, Layers, ScrollText, Send, Settings2, Sparkles, Square, Trash2, X } from "lucide-react";
import type { JobLogEntry } from "@pms/shared";
import { api } from "../../api/client";
import { useAi } from "../../ai/AiContext";
import { useChat, type ChatFocus, type ChatMode } from "../../ai/ChatContext";
import { useEditor, type Selection } from "../../editor/EditorContext";
import { useDialog } from "../../ui/Dialog";
import { usePref } from "../../ui/prefs";
import { JobProgress } from "../../workspaces/ReviewAiTools";

/** What the chat is pointed at: the current selection (object, scene, camera, background…) or nothing. */
function focusOf(sel: Selection, project: ReturnType<typeof useEditor>["project"]): ChatFocus & { icon?: typeof Box } {
  if (!project || !("sceneId" in sel)) return { kind: "none", label: "" };
  const sc = project.scenes[sel.sceneId];
  if (!sc) return { kind: "none", label: "" };
  const n = project.project.scenes.indexOf(sc.id) + 1;
  if (sel.kind === "object") { const o = sc.objects.find((x) => x.id === sel.objectId); return { kind: "object", sceneId: sc.id, objectId: sel.objectId, label: `${o?.name ?? "Layer"} · Scene ${n}`, icon: Box }; }
  if (sel.kind === "camera") return { kind: "camera", sceneId: sc.id, label: `Camera · Scene ${n}`, icon: Camera };
  if (sel.kind === "layer") return { kind: "layer", sceneId: sc.id, layer: sel.layer, label: `${sel.layer[0]!.toUpperCase()}${sel.layer.slice(1)} · Scene ${n}`, icon: Layers };
  return { kind: "scene", sceneId: sc.id, label: `Scene ${n} · ${sc.name}`, icon: Clapperboard };
}

/**
 * AI chat panel (v0.6). The work itself runs in the app-level chat service (ai/ChatContext), so it
 * keeps going when this panel is closed or another tab is open. Agent mode changes the project
 * (tools, one undo step, Stop keeps what's done); Ask mode only answers. Each agent reply has a Log.
 */
export function AiPanel() {
  const ai = useAi();
  const ed = useEditor();
  const chat = useChat();
  const dialog = useDialog();
  const [input, setInput] = useState("");
  const [modePref, setModePref] = usePref("extral.aiMode2", { mode: "agent" as ChatMode });
  const [logFor, setLogFor] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const focus = focusOf(ed.selection, ed.project);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [chat.lines, chat.busy]);

  const send = async () => {
    const text = input.trim();
    if (!text || chat.busy) return;
    setInput("");
    const { icon: _icon, ...f } = focus;
    const ok = await chat.send(text, modePref.mode, f);
    if (!ok) setInput((cur) => cur || text);
  };

  const master = ai.masterModel;
  const FocusIcon = focus.icon ?? Sparkles;
  return (
    <div className="ai-panel">
      <div className="ai-head">
        <Sparkles size={13} />
        <span className="muted small">Master:</span>
        <span className="small">{master ? master.name : "not set"}</span>
        <span className={`dot ${master?.status.state === "ok" ? "ok" : master?.status.state === "error" ? "err" : "warn"}`} title={master?.status.message ?? "Not tested yet"} />
        <span className="grow" />
        {chat.lines.length > 0 && <button className="icon-btn" title="Clear the chat history" disabled={chat.busy} onClick={async () => {
          if (await dialog.confirm({ title: "Clear the chat?", message: "Delete this project's AI chat history? (The logs stay in studio-data/logs.)", confirmText: "Clear", danger: true })) chat.clear();
        }}><Trash2 size={13} /></button>}
        <button className="icon-btn" title="AI settings" onClick={() => ai.openSettings("models")}><Settings2 size={13} /></button>
      </div>
      <div className="ai-modes" role="radiogroup" aria-label="What the AI should do">
        <button role="radio" aria-checked={modePref.mode === "agent"} className={modePref.mode === "agent" ? "on" : ""} title="The AI can change the project: scenes, layers, camera, assets" onClick={() => setModePref({ mode: "agent" })}>Agent</button>
        <button role="radio" aria-checked={modePref.mode === "ask"} className={modePref.mode === "ask" ? "on" : ""} title="Just answer, change nothing" onClick={() => setModePref({ mode: "ask" })}>Ask</button>
        <span className="grow" />
        {modePref.mode === "agent" && (
          focus.kind !== "none"
            ? <span className="ai-focus" title="Changes go to the selected item. Clear it to let the AI decide from your message."><FocusIcon size={11} /> {focus.label}<button aria-label="Clear selection" onClick={() => ed.select({ kind: "none" })}><X size={11} /></button></span>
            : <span className="ai-focus none" title="Nothing selected: the AI decides from your message which scene or layer you mean">No selection · AI decides</span>
        )}
      </div>
      <div className="ai-log">
        {chat.lines.length === 0 && (
          <div className="empty-state grow">
            <Sparkles size={22} strokeWidth={1.5} />
            <div className="empty-title">AI agent</div>
            <div className="muted">Select something and say what to change, or describe it: "create scene 4: a space station orbiting a purple planet", "make scene 2 longer". New things are added to your scene right away. Work continues if you switch tabs.</div>
          </div>
        )}
        {chat.lines.map((l, i) => {
          const jobId = l.job?.id ?? l.jobId;
          return (
            <div key={i} className={`ai-msg ${l.role} ${l.error ? "error" : ""}`}>
              <div className="ai-bubble selectable">{l.content}</div>
              {l.job && l.job.status === "running" && <JobProgress job={l.job} />}
              {l.job && l.job.status !== "running" && l.job.steps.length > 0 && (
                <details className="ai-steps"><summary>{l.job.steps.length} step{l.job.steps.length === 1 ? "" : "s"}</summary><JobProgress job={l.job} /></details>
              )}
              {!!l.actions?.length && <ul className="ai-actions">{l.actions.map((a, k) => <li key={k}>{a}</li>)}</ul>}
              <div className="ai-meta">
                {l.meta}
                {jobId && l.role === "assistant" && <button className="link-btn ai-log-btn" onClick={() => setLogFor(jobId)}><ScrollText size={10} /> Log</button>}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      <form className="prompt-box" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input className="input" placeholder={modePref.mode === "agent" ? (focus.kind !== "none" ? `Change ${focus.label}…` : "Tell the AI what to do…") : "Ask anything…"}
          value={input} disabled={chat.busy} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        {chat.running
          ? <button className="btn danger" type="button" onClick={chat.stop} title="Stop the AI (what's already done is kept)"><Square size={12} /> Stop</button>
          : <button className="btn primary" type="submit" disabled={chat.busy || !input.trim()} title="Send (Enter)"><Send size={13} /></button>}
      </form>
      {logFor && <LogDialog jobId={logFor} onClose={() => setLogFor(null)} />}
    </div>
  );
}

/** Full log of one AI job: every prompt sent, the raw reply, each tool and its result. Copy it to tune prompts. */
export function LogDialog({ jobId, onClose }: { jobId: string; onClose: () => void }) {
  const [log, setLog] = useState<JobLogEntry[] | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () => api.aiJobLog(jobId).then((r) => alive && setLog(r.log)).catch(() => alive && setLog([]));
    void load();
    const t = window.setInterval(load, 1500);
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => { alive = false; window.clearInterval(t); window.removeEventListener("keydown", k); };
  }, [jobId, onClose]);
  const text = (log ?? []).map((e) => `[${new Date(e.t).toLocaleTimeString()}] ${e.kind.toUpperCase()} · ${e.label}${e.model ? ` · ${e.model}` : ""}\n${e.content}`).join("\n\n────────\n\n");
  const copy = () => void navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); }).catch(() => undefined);
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog log-dialog" role="dialog" aria-modal="true" aria-label="AI log">
        <div className="dialog-head">
          <span>AI log · {log ? `${log.length} entries` : "loading…"}</span>
          <span className="grow" />
          <button className="btn small-btn" onClick={copy} disabled={!log?.length}>{copied ? <Check size={12} /> : <Copy size={12} />} Copy all</button>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><X size={14} /></button>
        </div>
        <div className="log-body">
          {log?.length === 0 && <div className="st-empty">No log for this message.</div>}
          {log?.map((e, i) => (
            <details key={i} className={`log-entry ${e.kind}`} open={e.kind !== "prompt"}>
              <summary><b>{e.kind}</b> {e.label}{e.model ? <span className="muted"> · {e.model}</span> : null}<span className="muted"> · {new Date(e.t).toLocaleTimeString()}</span></summary>
              <pre className="selectable">{e.content}</pre>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
