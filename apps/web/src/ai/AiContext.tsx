import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { PauseCircle, X } from "lucide-react";
import type { AgentJob, SceneDoc, AiModel, AiRunRequest, AiRunResult, AiSettings, AiStop, AiUsageSummary } from "@pms/shared";
import { api } from "../api/client";
import { useToast } from "../ui/Toast";

/**
 * AI state for the whole app: models, router settings, today's usage, and `run()`, which sends a
 * task through the router and handles STOP AND ASK (SPEC §6.4): when a model fails or hits a limit
 * the user chooses Switch & continue / Wait / Cancel. Nothing switches without the user's OK.
 */
export type RunOutcome = Extract<AiRunResult, { ok: true }> | { ok: false; cancelled: true; stop: AiStop } | { ok: false; error: string };

interface AiApi {
  models: AiModel[];
  settings: AiSettings | null;
  summary: AiUsageSummary | null;
  error: string | null;
  refresh: () => Promise<void>;
  saveSettings: (patch: Partial<AiSettings>) => Promise<boolean>;
  run: (req: AiRunRequest) => Promise<RunOutcome>;
  /** Edit one scene part by prompt (stop-and-ask on model problems). Returns the validated part or a message. */
  editScene: (req: { instruction: string; scene: SceneDoc; allowedAssets: string[]; projectId?: string }) =>
    Promise<{ ok: true; part: "background" | "camera" | "lighting" | "particles" | "objects"; value: unknown; why: string; notes: string[] } | { ok: false; message: string }>;
  /** Run any server job (plan shots, build…) with live progress and stop-and-ask. */
  runAgentLike: (start: () => Promise<AgentJob>, onProgress: (job: AgentJob) => void) => Promise<AgentJob | null>;
  /** Run the chat agent (tools) with live steps and stop-and-ask. */
  runAgent: (body: Omit<Parameters<typeof api.aiAgent>[0], never>, onProgress: (job: AgentJob) => void) => Promise<AgentJob | null>;
  /** Run an agent job (create / change a code asset) with progress updates and stop-and-ask. */
  runAssetJob: (req: { request: string; baseAssetId?: string; projectId?: string }, onProgress: (job: AgentJob) => void) => Promise<AgentJob | null>;
  masterModel: AiModel | undefined;
  settingsOpen: string | null;
  openSettings: (section?: string) => void;
  closeSettings: () => void;
}

const Ctx = createContext<AiApi | null>(null);
export function useAi(): AiApi {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAi outside AiProvider");
  return c;
}

type Ask = { stop: AiStop; resolve: (choice: "switch" | "wait" | "cancel" | "approve") => void };

const TITLE: Record<AiStop["reason"], string> = {
  limit: "Model limit reached", budget: "AI budget reached", offline: "Model not running", auth: "Model needs a key or login",
  approval: "Use Claude?", config: "Model not set up", error: "Model failed",
};

export function AiProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [models, setModels] = useState<AiModel[]>([]);
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [summary, setSummary] = useState<AiUsageSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [m, s, u] = await Promise.all([api.aiModels(), api.aiSettings(), api.aiUsageSummary()]);
      setModels(m); setSettings(s); setSummary(u); setError(null);
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const saveSettings = useCallback(async (patch: Partial<AiSettings>) => {
    if (!settings) return false;
    try { setSettings(await api.aiSaveSettings({ ...settings, ...patch })); return true; }
    catch (e) { toast.show((e as Error).message, "error"); return false; }
  }, [settings, toast]);

  const run = useCallback(async (req: AiRunRequest): Promise<RunOutcome> => {
    let r = req;
    for (let attempt = 0; attempt < 4; attempt++) {
      let res: AiRunResult;
      try { res = await api.aiRun(r); } catch (e) { return { ok: false, error: (e as Error).message }; }
      if (res.ok) {
        if (res.warning) toast.show(res.warning, "info");
        void api.aiUsageSummary().then(setSummary).catch(() => undefined);
        return res;
      }
      const stop = res.stop;
      const choice = await new Promise<"switch" | "wait" | "cancel" | "approve">((resolve) => setAsk({ stop, resolve }));
      setAsk(null);
      void api.aiUsageSummary().then(setSummary).catch(() => undefined);
      if (choice === "approve") { r = { ...r, approved: true }; continue; }
      if (choice === "switch" && stop.alternative) {
        // Switching a Master side flips the top-bar toggle (the user's choice sticks); otherwise only this call uses the alternative.
        if (stop.alternative.master && settings) {
          const next = await api.aiSaveSettings({ ...settings, master: stop.alternative.master }).catch(() => null);
          if (next) setSettings(next);
        }
        r = { ...r, overrideModel: stop.alternative.modelId };
        continue;
      }
      return { ok: false, cancelled: true, stop };
    }
    return { ok: false, error: "Stopped after several switches" };
  }, [settings, toast]);

  const runJobLoop = useCallback(async (start: (o: { overrides: { master?: string; creative?: string }; approved: boolean }) => Promise<AgentJob>, onProgress: (job: AgentJob) => void) => {
    const overrides: { master?: string; creative?: string } = {};
    let approved = false;
    for (let attempt = 0; attempt < 5; attempt++) {
      let job: AgentJob;
      try { job = await start({ overrides, approved }); } catch (e) { toast.show((e as Error).message, "error"); return null; }
      onProgress(job);
      while (job.status === "running") {
        await new Promise((r) => setTimeout(r, 800));
        try { job = await api.aiJob(job.id); } catch (e) { toast.show((e as Error).message, "error"); return null; }
        onProgress(job);
      }
      void api.aiUsageSummary().then(setSummary).catch(() => undefined);
      if (job.status !== "stopped" || !job.stop) return job;
      const stop = job.stop;
      const choice = await new Promise<"switch" | "wait" | "cancel" | "approve">((resolve) => setAsk({ stop, resolve }));
      setAsk(null);
      if (choice === "approve") { approved = true; continue; }
      if (choice === "switch" && stop.alternative) {
        if (stop.alternative.master && settings) {
          const next = await api.aiSaveSettings({ ...settings, master: stop.alternative.master }).catch(() => null);
          if (next) setSettings(next);
        }
        overrides[stop.role] = stop.alternative.modelId;
        continue;
      }
      return job;
    }
    return null;
  }, [settings, toast]);
  const runAssetJob = useCallback((req: { request: string; baseAssetId?: string; projectId?: string }, onProgress: (job: AgentJob) => void) =>
    runJobLoop(({ overrides, approved }) => api.aiCreateAsset({ ...req, overrides, approved }), onProgress), [runJobLoop]);
  const runAgentLike = useCallback((start: () => Promise<AgentJob>, onProgress: (job: AgentJob) => void) => runJobLoop(() => start(), onProgress), [runJobLoop]);
  const runAgent = useCallback((body: Parameters<typeof api.aiAgent>[0], onProgress: (job: AgentJob) => void) =>
    runJobLoop(() => api.aiAgent(body), onProgress), [runJobLoop]);

  const editScene = useCallback(async (req: { instruction: string; scene: SceneDoc; allowedAssets: string[]; projectId?: string }) => {
    const overrides: { master?: string } = {};
    let approved = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      let r;
      try { r = await api.aiEditScene({ ...req, overrides, approved }); } catch (e) { return { ok: false as const, message: (e as Error).message }; }
      void api.aiUsageSummary().then(setSummary).catch(() => undefined);
      if (r.ok) return r;
      if (!r.stop) return { ok: false as const, message: r.error ?? "The edit failed" };
      const stop = r.stop;
      const choice = await new Promise<"switch" | "wait" | "cancel" | "approve">((resolve) => setAsk({ stop, resolve }));
      setAsk(null);
      if (choice === "approve") { approved = true; continue; }
      if (choice === "switch" && stop.alternative) {
        if (stop.alternative.master && settings) {
          const next = await api.aiSaveSettings({ ...settings, master: stop.alternative.master }).catch(() => null);
          if (next) setSettings(next);
        }
        overrides.master = stop.alternative.modelId;
        continue;
      }
      return { ok: false as const, message: `Not changed: ${stop.message}` };
    }
    return { ok: false as const, message: "Stopped after several switches" };
  }, [settings]);

  const masterModel = settings ? models.find((m) => m.id === (settings.master === "local" ? settings.masterLocal : settings.masterCloud)) : undefined;
  const value = useMemo<AiApi>(() => ({
    models, settings, summary, error, refresh, saveSettings, run, runAssetJob, runAgent, runAgentLike, editScene, masterModel, settingsOpen,
    openSettings: (section = "models") => setSettingsOpen(section), closeSettings: () => setSettingsOpen(null),
  }), [models, settings, summary, error, refresh, saveSettings, run, runAssetJob, runAgent, runAgentLike, editScene, masterModel, settingsOpen]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {ask && <StopAskDialog ask={ask} onSettings={() => { ask.resolve("cancel"); setSettingsOpen("models"); }} />}
    </Ctx.Provider>
  );
}

/** The stop-and-ask message: Switch & continue / Wait / Cancel (or Continue for the Claude approval gate). */
function StopAskDialog({ ask, onSettings }: { ask: Ask; onSettings: () => void }) {
  const { stop, resolve } = ask;
  const approval = stop.reason === "approval";
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); resolve("cancel"); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [resolve]);
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && resolve("cancel")}>
      <div className="dialog stop-ask" role="alertdialog" aria-modal="true" aria-label={TITLE[stop.reason]}>
        <div className="dialog-head">
          <span className="stop-ask-title"><PauseCircle size={15} /> {TITLE[stop.reason]}</span>
          <button className="icon-btn" aria-label="Cancel" onClick={() => resolve("cancel")}><X size={14} /></button>
        </div>
        <div className="dialog-body">
          <p className="dialog-text selectable">{stop.message}</p>
          {!approval && (stop.alternative
            ? <p className="dialog-text">Switch to <b>{stop.alternative.name}</b>{stop.alternative.master ? ` (Master: ${stop.alternative.master === "local" ? "Local" : "Cloud"})` : ""} and continue?</p>
            : <p className="dialog-text muted">No other model is set up for this task. <button className="link-btn" onClick={onSettings}>Open Settings → Models</button></p>)}
          <div className="dialog-actions">
            <button className="btn" onClick={() => resolve("cancel")}>Cancel</button>
            {!approval && <button className="btn" title="Keep the request; try again later" onClick={() => resolve("wait")}>Wait</button>}
            {approval
              ? <button className="btn primary" autoFocus onClick={() => resolve("approve")}>Continue with {stop.modelName}</button>
              : stop.alternative && <button className="btn primary" autoFocus onClick={() => resolve("switch")}>Switch &amp; continue</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
