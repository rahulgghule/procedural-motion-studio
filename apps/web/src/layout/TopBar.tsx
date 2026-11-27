import { Activity, Cloud, Cpu, Maximize, Redo2, Undo2 } from "lucide-react";
import { useAi } from "../ai/AiContext";
import { useChat } from "../ai/ChatContext";
import type { LayoutApi } from "../dock/useLayout";
import { useProject } from "../project/ProjectContext";
import { LayoutMenu } from "./LayoutMenu";
import { MenuBar } from "./MenuBar";
import { ProjectMenu } from "./ProjectMenu";

export type WorkspaceId = "plan" | "edit" | "assets" | "review" | "render" | "settings";
export const WORKSPACES: { id: WorkspaceId; label: string; arrives?: string }[] = [
  { id: "plan", label: "Plan" },
  { id: "edit", label: "Edit" },
  { id: "assets", label: "Assets" },
  { id: "review", label: "Review", arrives: "v0.7" },
  { id: "render", label: "Render" },
  { id: "settings", label: "Settings" },
];

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

/**
 * Top bar. Left = app name, menu bar, project. Centre = workspace tabs (incl. Settings).
 * Right = undo/redo, layouts, Master toggle, AI usage, full screen. Export lives in File, Ctrl+E and the Export panel.
 */
export function TopBar(props: {
  workspace: WorkspaceId;
  onWorkspace: (w: WorkspaceId) => void;
  layout: LayoutApi;
  reviewCount?: number;
}) {
  const store = useProject();
  return (
    <header className="topbar">
      <div className="tb-left">
        <span className="tb-app" title="Extral Studio">Extral <span>Studio</span></span>
        <MenuBar layout={props.layout} />
        <span className="tb-divider" />
        <ProjectMenu />
      </div>

      <nav className="tb-tabs" aria-label="Workspaces">
        {WORKSPACES.map((w) => (
          <button key={w.id} className={`tb-tab ${props.workspace === w.id ? "active" : ""}`} onClick={() => props.onWorkspace(w.id)}
            title={w.arrives ? `${w.label} workspace (arrives in ${w.arrives})` : `${w.label} workspace`}>
            {w.label}
            {w.id === "assets" && !!props.reviewCount && <span className="tb-badge" title={`${props.reviewCount} waiting for review`}>{props.reviewCount}</span>}
          </button>
        ))}
      </nav>

      <div className="tb-right">
        <button className="tb-icon" title="Undo (Ctrl+Z)" disabled={!store.canUndo} onClick={store.undo}><Undo2 size={16} strokeWidth={1.75} /></button>
        <button className="tb-icon" title="Redo (Ctrl+Y)" disabled={!store.canRedo} onClick={store.redo}><Redo2 size={16} strokeWidth={1.75} /></button>
        <span className="tb-divider" />
        {props.workspace === "edit" && <LayoutMenu api={props.layout} />}
        <AiWorking />
        <MasterToggle />
        <UsageChip />
        <button className="tb-icon" title="Full screen (F11)" onClick={toggleFullscreen}><Maximize size={16} strokeWidth={1.75} /></button>
      </div>
    </header>
  );
}

const fmtTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));

/** Master: Local / Cloud. One click switches which model does all management tasks (SPEC 6.4). */
function MasterToggle() {
  const ai = useAi();
  const s = ai.settings;
  if (!s) return <button className="tb-icon" title={ai.error ?? "AI settings loading…"} onClick={() => ai.openSettings()}><Cpu size={16} strokeWidth={1.75} /><span className="tb-status-dot off" /></button>;
  const m = ai.masterModel;
  const state = m?.status.state ?? "unknown";
  const tip = `Master model: ${m?.name ?? "not set"} (${s.master === "local" ? "local" : "cloud"}). ${m?.status.message ?? "Not tested yet."} Click to switch.`;
  return (
    <button className="master-toggle" title={tip} onClick={() => void ai.saveSettings({ master: s.master === "local" ? "cloud" : "local" })}>
      <span className={`mt-side ${s.master === "local" ? "on" : ""}`}><Cpu size={12} /> Local</span>
      <span className={`mt-side ${s.master === "cloud" ? "on" : ""}`}><Cloud size={12} /> Cloud</span>
      <span className={`tb-status-dot ${state === "ok" ? "ok" : state === "error" ? "err" : "off"}`} />
    </button>
  );
}

/** Always-visible usage indicator: today's tokens and spend. Click = Settings > Usage. */
function UsageChip() {
  const ai = useAi();
  const t = ai.summary?.today;
  const b = ai.summary?.budgets;
  const warn = !!(t && b?.dailyUsd && t.costUsd >= b.warnAt * b.dailyUsd);
  return (
    <button className={`usage-chip ${warn ? "warn" : ""}`} onClick={() => ai.openSettings("usage")}
      title={t ? `Today: ${t.calls} AI calls · ${t.input + t.output} tokens · $${t.costUsd.toFixed(4)} spent${t.equivUsd > t.costUsd ? ` (≈$${t.equivUsd.toFixed(4)} API-equivalent incl. subscription)` : ""}` : "AI usage"}>
      <Activity size={12} /> {t ? `${fmtTokens(t.input + t.output)} · $${t.costUsd.toFixed(2)}` : "–"}
    </button>
  );
}

/** Visible from every tab while the AI agent works in the background; Stop keeps what's already done. */
function AiWorking() {
  const chat = useChat();
  if (!chat.running) return null;
  const step = chat.running.steps[chat.running.steps.length - 1];
  return (
    <span className="ai-working" title={step ? `${step.label}${step.detail ? ` · ${step.detail}` : ""}` : "AI agent working"}>
      <i className="ai-working-dot" /> AI working{step ? `: ${step.label}` : "…"}
      <button onClick={chat.stop} title="Stop the AI (what's already done is kept)">Stop</button>
    </span>
  );
}
