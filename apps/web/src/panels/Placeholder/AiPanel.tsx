import { Sparkles } from "lucide-react";

/** AI chat placeholder until the model router (v0.4) and agents (v0.5) exist. */
export function AiPanel() {
  return (
    <div className="ai-panel">
      <div className="empty-state grow">
        <Sparkles size={22} strokeWidth={1.5} />
        <div className="empty-title">AI assistant</div>
        <div className="muted">Edit scenes by prompt once AI models connect in v0.4–v0.5.</div>
      </div>
      <div className="prompt-box">
        <input className="input" placeholder="Make the Earth spin slower…" disabled />
        <button className="btn" disabled>Send</button>
      </div>
    </div>
  );
}
