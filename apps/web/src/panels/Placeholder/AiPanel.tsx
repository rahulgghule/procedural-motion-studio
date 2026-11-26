import { useEffect, useRef, useState } from "react";
import { Send, Settings2, Sparkles, Trash2 } from "lucide-react";
import type { AiMessage } from "@pms/shared";
import { useAi } from "../../ai/AiContext";
import { useEditor } from "../../editor/EditorContext";

interface Line { role: AiMessage["role"]; content: string; meta?: string; error?: boolean }

const SYSTEM = "You are the assistant inside Extral Studio, a procedural motion-graphics video editor. Be concise and practical. " +
  "Scene editing by prompt arrives in a later version; for now give advice and short answers.";

/**
 * AI chat (v0.4): talks to the Master model through the router (task "chat"), so limits, budgets,
 * stop-and-ask and usage logging all apply. Editing scenes by prompt arrives with the agents (v0.5).
 */
export function AiPanel() {
  const ai = useAi();
  const ed = useEditor();
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [lines, busy]);

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    const history: Line[] = [...lines.filter((l) => !l.error), { role: "user", content: text }];
    setLines([...lines, { role: "user", content: text }]);
    setInput("");
    setBusy(true);
    const res = await ai.run({ task: "chat", system: SYSTEM, messages: history.slice(-20).map(({ role, content }) => ({ role, content })), maxTokens: 1200,
      projectId: ed.project?.project.id });
    setBusy(false);
    if (res.ok) {
      const u = res.usage;
      const money = u.costUsd > 0 ? ` · ${u.billed ? "" : "≈"}$${u.costUsd.toFixed(4)}` : "";
      setLines((l) => [...l, { role: "assistant", content: res.text.trim() || "(empty reply)", meta: `${res.modelName} · ${u.input}+${u.output} tokens · ${(res.latencyMs / 1000).toFixed(1)} s${money}` }]);
    } else {
      // Stopped or failed: drop the unanswered message from the chat and give it back to the input box.
      setLines((l) => [...l.slice(0, -1), { role: "assistant", content: "cancelled" in res ? `Not sent: ${res.stop.message}` : res.error, error: true }]);
      setInput(text);
    }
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
      <div className="ai-log">
        {lines.length === 0 && (
          <div className="empty-state grow">
            <Sparkles size={22} strokeWidth={1.5} />
            <div className="empty-title">AI assistant</div>
            <div className="muted">Ask the Master model anything. Scene editing by prompt arrives in v0.5.</div>
          </div>
        )}
        {lines.map((l, i) => (
          <div key={i} className={`ai-msg ${l.role} ${l.error ? "error" : ""}`}>
            <div className="ai-bubble selectable">{l.content}</div>
            {l.meta && <div className="ai-meta">{l.meta}</div>}
          </div>
        ))}
        {busy && <div className="ai-msg assistant"><div className="ai-bubble muted">Thinking…</div></div>}
        <div ref={endRef} />
      </div>
      <form className="prompt-box" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input className="input" placeholder="Ask the AI…" value={input} disabled={busy} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        <button className="btn primary" type="submit" disabled={busy || !input.trim()} title="Send (Enter)"><Send size={13} /></button>
      </form>
    </div>
  );
}
