import { useEffect, useRef, useState } from "react";
import { Send, Settings2, Sparkles, Trash2 } from "lucide-react";
import { ASSETS, type AgentJob, type AiMessage } from "@pms/shared";
import { useAi } from "../../ai/AiContext";
import { useEditor } from "../../editor/EditorContext";
import { useLibrary } from "../../library/LibraryContext";
import { setScenePart } from "../../project/ops";
import { useProject } from "../../project/ProjectContext";
import { usePref } from "../../ui/prefs";
import { JobProgress } from "../../workspaces/ReviewAiTools";

interface Line { role: AiMessage["role"]; content: string; meta?: string; error?: boolean; job?: AgentJob }
type Mode = "auto" | "ask" | "edit" | "create";

const SYSTEM = "You are the assistant inside Extral Studio, a procedural motion-graphics video editor. Be concise and practical.";
const CREATE_RE = /^\s*(?:\/create\b|(?:please\s+)?(?:make|create|generate|design|build)\s+(?:me\s+)?(?:a|an|some|new)\b.*\b(?:background|asset|effect|particles?|object|nebula|planet|shape|layer)\b)/i;
const EDIT_RE = /\b(make|change|set|turn|use|switch|add|remove|delete|move|slow|speed|faster|slower|colou?r|brighter|darker|bigger|smaller|rotate|zoom|hide|show|replace)\b/i;
const MODES: { id: Mode; label: string; title: string }[] = [
  { id: "auto", label: "Auto", title: "Decide from the message: create an asset, edit the scene, or answer" },
  { id: "edit", label: "Edit scene", title: "Change the current scene (one part at a time, undo with Ctrl+Z)" },
  { id: "create", label: "Create asset", title: "Have Claude make a new code asset for Asset Review" },
  { id: "ask", label: "Ask", title: "Just answer, change nothing" },
];

/**
 * AI chat (v0.5): Auto picks the intent. "Edit scene" changes ONE part of the current scene through the
 * scene-edit agent (validated, locked layers untouched, one undo step). "Create asset" starts the
 * create-asset workflow (Master → Claude → sandbox → Asset Review). "Ask" just answers.
 */
export function AiPanel() {
  const ai = useAi();
  const ed = useEditor();
  const store = useProject();
  const library = useLibrary();
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [modePref, setModePref] = usePref("extral.aiMode", { mode: "auto" as Mode });
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [lines, busy]);

  const push = (l: Line) => setLines((x) => [...x, l]);
  const replaceLast = (l: Line) => setLines((x) => [...x.slice(0, -1), l]);

  const ask = async (text: string, history: Line[]) => {
    const res = await ai.run({ task: "chat", system: SYSTEM, messages: history.slice(-20).map(({ role, content }) => ({ role, content })), maxTokens: 1200, projectId: ed.project?.project.id });
    if (res.ok) {
      const u = res.usage;
      push({ role: "assistant", content: res.text.trim() || "(empty reply)", meta: `${res.modelName} · ${u.input}+${u.output} tokens · ${(res.latencyMs / 1000).toFixed(1)} s${u.costUsd > 0 ? ` · ${u.billed ? "" : "≈"}$${u.costUsd.toFixed(4)}` : ""}` });
      return true;
    }
    push({ role: "assistant", content: "cancelled" in res ? `Not sent: ${res.stop.message}` : res.error, error: true });
    return false;
  };

  const edit = async (text: string) => {
    const scene = ed.currentScene;
    if (!scene) { push({ role: "assistant", content: "Open a scene first.", error: true }); return false; }
    const allowedAssets = [...ASSETS.map((a) => a.id), ...library.assets.filter((a) => a.hasCode && a.status === "approved").map((a) => a.id)];
    push({ role: "assistant", content: `Working on "${scene.name}"…` });
    const r = await ai.editScene({ instruction: text, scene, allowedAssets, projectId: ed.project?.project.id });
    if (!r.ok) { replaceLast({ role: "assistant", content: r.message, error: true }); return false; }
    store.apply((st) => setScenePart(st, scene.id, r.part, r.value));
    replaceLast({ role: "assistant", content: `Changed the ${r.part === "objects" ? "layers" : r.part} of "${scene.name}". ${r.why}${r.notes.length ? `\n${r.notes.join("\n")}` : ""}`, meta: "Undo with Ctrl+Z" });
    return true;
  };

  const create = async (text: string) => {
    const request = text.replace(/^\s*\/create\b/i, "").trim() || text;
    push({ role: "assistant", content: "Creating a new asset…" });
    const job = await ai.runAssetJob({ request, projectId: ed.project?.project.id }, (j) => replaceLast({ role: "assistant", content: "Creating a new asset…", job: j }));
    if (job?.status === "done" && job.asset) {
      await library.refresh();
      replaceLast({ role: "assistant", content: `"${job.asset.name}" is ready in Asset Review (Assets tab). Approve it there, then ask me to use it, e.g. "use ${job.asset.name} as the background".`, job });
      return true;
    }
    replaceLast({ role: "assistant", content: job?.error ?? (job?.stop ? `Not created: ${job.stop.message}` : "Not created"), error: true, job: job ?? undefined });
    return false;
  };

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    const history: Line[] = [...lines.filter((l) => !l.error && !l.job), { role: "user", content: text }];
    push({ role: "user", content: text });
    setInput("");
    setBusy(true);
    const m = modePref.mode;
    const intent: Mode = m !== "auto" ? m : CREATE_RE.test(text) ? "create" : ed.currentScene && EDIT_RE.test(text) ? "edit" : "ask";
    const ok = intent === "create" ? await create(text) : intent === "edit" ? await edit(text) : await ask(text, history);
    setBusy(false);
    if (!ok) setInput(text);
  };

  const master = ai.masterModel;
  return (
    <div className="ai-panel">
      <div className="ai-head">
        <Sparkles size={13} />
        <span className="muted small">Master:</span>
        <span className="small">{master ? master.name : "not set"}</span>
        <span className={`dot ${master?.status.state === "ok" ? "ok" : master?.status.state === "error" ? "err" : "warn"}`} title={master?.status.message ?? "Not tested yet"} />
        <span className="grow" />
        {lines.length > 0 && <button className="icon-btn" title="Clear chat" onClick={() => setLines([])}><Trash2 size={13} /></button>}
        <button className="icon-btn" title="AI settings" onClick={() => ai.openSettings("models")}><Settings2 size={13} /></button>
      </div>
      <div className="ai-modes" role="radiogroup" aria-label="What the AI should do">
        {MODES.map((x) => <button key={x.id} role="radio" aria-checked={modePref.mode === x.id} className={modePref.mode === x.id ? "on" : ""} title={x.title} onClick={() => setModePref({ mode: x.id })}>{x.label}</button>)}
      </div>
      <div className="ai-log">
        {lines.length === 0 && (
          <div className="empty-state grow">
            <Sparkles size={22} strokeWidth={1.5} />
            <div className="empty-title">AI assistant</div>
            <div className="muted">Try "make the background purple", "make a glowing nebula background", or ask anything.</div>
          </div>
        )}
        {lines.map((l, i) => (
          <div key={i} className={`ai-msg ${l.role} ${l.error ? "error" : ""}`}>
            <div className="ai-bubble selectable">{l.content}</div>
            {l.job && <JobProgress job={l.job} />}
            {l.meta && <div className="ai-meta">{l.meta}</div>}
          </div>
        ))}
        {busy && !lines[lines.length - 1]?.job && lines[lines.length - 1]?.role === "user" && <div className="ai-msg assistant"><div className="ai-bubble muted">Thinking…</div></div>}
        <div ref={endRef} />
      </div>
      <form className="prompt-box" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input className="input" placeholder={modePref.mode === "create" ? "Describe a new asset…" : modePref.mode === "edit" ? "What should change in this scene?" : "Ask or tell the AI…"}
          value={input} disabled={busy} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        <button className="btn primary" type="submit" disabled={busy || !input.trim()} title="Send (Enter)"><Send size={13} /></button>
      </form>
    </div>
  );
}
