import { useEffect, useState } from "react";
import { MessageSquareWarning, X } from "lucide-react";
import { APP_VERSION, FEEDBACK_LABEL, FEEDBACK_TYPES, type FeedbackInput } from "@pms/shared";
import { api } from "../api/client";
import { useAi } from "../ai/AiContext";
import { useChat } from "../ai/ChatContext";
import { useEditor } from "../editor/EditorContext";
import { recentErrors } from "./errorLog";
import { useToast } from "./Toast";

/**
 * Help → Report a problem / idea. Writes what's wrong or wanted, and attaches the context (version,
 * tab, project, selection, AI setup, last AI job) and the recent errors of this session. Everything
 * is listed in Settings → My feedback, where it can be copied all at once.
 */
const EVT = "extral-open-feedback";
export const openFeedback = () => window.dispatchEvent(new Event(EVT));

export function FeedbackHost({ workspace }: { workspace: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  return open ? <FeedbackDialog workspace={workspace} onClose={() => setOpen(false)} /> : null;
}

function FeedbackDialog({ workspace, onClose }: { workspace: string; onClose: () => void }) {
  const ed = useEditor();
  const ai = useAi();
  const chat = useChat();
  const toast = useToast();
  const [type, setType] = useState<FeedbackInput["type"]>("bug");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [withErrors, setWithErrors] = useState(true);
  const [saving, setSaving] = useState(false);
  const errors = recentErrors();

  const sel = ed.selection;
  const p = ed.project;
  const selText = sel.kind === "none" ? "nothing" : sel.kind === "object" && "sceneId" in sel ? `layer ${p?.scenes[sel.sceneId]?.objects.find((o) => o.id === sel.objectId)?.name ?? sel.objectId}` : sel.kind;
  const lastJob = [...chat.lines].reverse().find((l) => l.job?.id || l.jobId);
  const context: Record<string, string> = {
    version: APP_VERSION,
    tab: workspace,
    project: p ? `${p.project.name} (${p.project.scenes.length} scenes)` : "none",
    scene: ed.currentScene ? `${ed.currentScene.name} at ${ed.localTime.toFixed(2)} s` : "none",
    selection: selText,
    "master model": ai.masterModel ? `${ai.masterModel.name} (${ai.settings?.master ?? "?"})` : "not set",
    "auto-switch": ai.settings?.autoSwitch ? "on" : "off",
    ...(lastJob ? { "last AI job": lastJob.job?.id ?? lastJob.jobId ?? "" } : {}),
    window: `${window.innerWidth}×${window.innerHeight}`,
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const save = async () => {
    if (!title.trim()) { toast.show("Give it a short title", "error"); return; }
    setSaving(true);
    try {
      await api.feedbackAdd({ type, title: title.trim(), description, context, errors: withErrors ? errors : [] });
      toast.show("Saved. See Settings → My feedback (Copy all).", "success");
      onClose();
    } catch (e) { toast.show((e as Error).message, "error"); }
    setSaving(false);
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog st-form" role="dialog" aria-modal="true" aria-label="Report a problem or idea">
        <div className="dialog-head"><span className="fb-title"><MessageSquareWarning size={15} /> Report a problem or idea</span><button className="icon-btn" aria-label="Close" onClick={onClose}><X size={14} /></button></div>
        <form className="dialog-body" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="st-field"><label>Type</label>
            <div className="segmented">{FEEDBACK_TYPES.map((t) => <button type="button" key={t} className={type === t ? "on" : ""} onClick={() => setType(t)}>{FEEDBACK_LABEL[t]}</button>)}</div>
          </div>
          <div className="st-field"><label>Title</label>
            <input className="input" autoFocus maxLength={200} value={title} placeholder={type === "feature" ? "e.g. Add a text typewriter effect" : "e.g. Export button does nothing"} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          </div>
          <div className="st-field"><label>Details</label>
            <div>
              <textarea className="input textarea" rows={6} maxLength={10000} value={description} onChange={(e) => setDescription(e.target.value)} onKeyDown={(e) => e.stopPropagation()}
                placeholder={type === "feature" ? "What should it do? Where in the app?" : "What did you do, what did you expect, and what happened instead?"} />
            </div>
          </div>
          <div className="st-field"><label>Attached</label>
            <div className="fb-context">
              {Object.entries(context).map(([k, v]) => <div key={k}><span className="muted">{k}:</span> {v}</div>)}
              <label className="check st-gap"><input type="checkbox" checked={withErrors} onChange={(e) => setWithErrors(e.target.checked)} /> Include {errors.length} recent error{errors.length === 1 ? "" : "s"} from this session</label>
              {withErrors && errors.length > 0 && <ul className="fb-errors">{errors.slice(-8).map((e, i) => <li key={i}><span className="muted">{new Date(e.t).toLocaleTimeString()} · {e.source}:</span> {e.message.split("\n")[0]}</li>)}</ul>}
            </div>
          </div>
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={saving}>{saving ? "Saving…" : "Save report"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
