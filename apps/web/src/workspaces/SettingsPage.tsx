import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Activity, ArrowDown, ArrowUp, Bot, Boxes, CheckCircle2, Copy, MessageSquareWarning, RotateCcw, Shuffle, Cloud, Cpu, Database, Download, Film, Gauge, GitBranch, Globe, HardDrive, KeyRound, Layers, MonitorCog,
  Pencil, PiggyBank, Plus, RefreshCw, ScrollText, Search, Sparkles, Trash2, TriangleAlert, Users, Wallet, X, Zap, type LucideIcon,
} from "lucide-react";
import {
  FEEDBACK_LABEL, feedbackToText, type FeedbackItem, AI_TASKS, MODEL_PRESETS, PROVIDERS, PROVIDER_INFO, type AiModel, type AiModelInput, type AiSettings, type AiUsageRow, type ProviderType, type UsageTotals,
} from "@pms/shared";
import { api } from "../api/client";
import { useAi } from "../ai/AiContext";
import { useDialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { openFeedback } from "../ui/Feedback";

/**
 * Settings workspace (SPEC §9.4). v0.4 builds Models, Task routing, Budgets & alerts and Usage;
 * the other sections are listed with what they will hold and the version they arrive in.
 */
interface Section { id: string; label: string; icon: LucideIcon; desc: string; arrives?: string; items?: string[] }
const GROUPS: { title: string; sections: Section[] }[] = [
  { title: "AI", sections: [
    { id: "models", label: "Models", icon: Cpu, desc: "Which AI models the studio uses. Offline and online models in one list." },
    { id: "routing", label: "Task routing", icon: GitBranch, desc: "Which model handles each kind of task." },
    { id: "budgets", label: "Budgets & alerts", icon: Wallet, desc: "Spending limits and warnings for paid models." },
    { id: "usage", label: "Usage", icon: Activity, desc: "Every AI call: tokens, cost, time and result." },
  ] },
  { title: "General", sections: [
    { id: "feedback", label: "My feedback", icon: MessageSquareWarning, desc: "Your reports: errors, things not working and feature ideas. Copy them all at once to share." },
  ] },
  { title: "Coming later", sections: [
    { id: "agents", label: "Agents", icon: Bot, arrives: "v0.5", desc: "How the AI agents behave.", items: ["Retry and auto-fix limits", "Approval gates", "Dry-run mode"] },
    { id: "assets", label: "Assets", icon: Boxes, arrives: "v0.5", desc: "Rules for new assets.", items: ["Similarity sensitivity", "Automatic thumbnails", "Default categories and review rules"] },
    { id: "retrieval", label: "Retrieval", icon: Search, arrives: "v0.6", desc: "How assets are picked for a scene.", items: ["Ranking weights: relevance, rating, theme fit", "Minimum rating to auto-use"] },
    { id: "render", label: "Render & export", icon: Film, arrives: "v0.6", desc: "Defaults for new exports.", items: ["Resolution, fps, codec and quality", "NVENC on or off", "Preview quality"] },
    { id: "editor", label: "Editor", icon: Layers, arrives: "v0.9", desc: "Editing preferences.", items: ["Units, snapping and grid", "Autosave interval", "Shortcut editing"] },
    { id: "performance", label: "Performance / GPU", icon: MonitorCog, arrives: "v0.9", desc: "Sharing the GPU.", items: ["Pause local models while rendering", "VRAM limits", "Lighter previews"] },
    { id: "storage", label: "Storage", icon: HardDrive, arrives: "v0.9", desc: "Where data lives.", items: ["Data folder", "Backup schedule", "Cleanup of temporary frames"] },
    { id: "profiles", label: "Profiles", icon: Users, arrives: "v1.0", desc: "Creators and workspaces.", items: ["Creators", "Default theme per creator"] },
    { id: "remote", label: "Remote access", icon: Globe, arrives: "v1.1", desc: "Use the studio from another device.", items: ["URL access with login", "Allowed users"] },
    { id: "training", label: "Training data", icon: Database, arrives: "v0.8", desc: "The dataset for future models.", items: ["What to log", "Export the dataset", "Anonymise"] },
    { id: "logs", label: "Logs", icon: ScrollText, arrives: "v0.8", desc: "Logs and retention.", items: ["AI call logs (already recorded: see Usage)", "Errors", "Retention"] },
  ] },
];
const ALL = GROUPS.flatMap((g) => g.sections);

export function SettingsPage({ section, onSection }: { section: string; onSection: (s: string) => void }) {
  const ai = useAi();
  const cur = ALL.find((s) => s.id === section) ?? ALL[0]!;
  useEffect(() => { void ai.refresh(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  return (
    <div className="st-page">
      <nav className="st-nav" aria-label="Settings sections">
        {GROUPS.map((g) => (
          <div key={g.title} className="st-nav-group">
            <div className="st-nav-title">{g.title}</div>
            {g.sections.map((s) => (
              <button key={s.id} className={`st-nav-item ${cur.id === s.id ? "on" : ""} ${s.arrives ? "later" : ""}`} onClick={() => onSection(s.id)}>
                <s.icon size={15} strokeWidth={1.75} /><span>{s.label}</span>{s.arrives && <em>{s.arrives}</em>}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <main className="st-main">
        <div className="st-content">
          <header className="st-header">
            <div className="st-header-icon"><cur.icon size={20} strokeWidth={1.75} /></div>
            <div>
              <h1>{cur.label}</h1>
              <p>{cur.desc}</p>
            </div>
          </header>
          {ai.error && <div className="notice danger"><TriangleAlert size={14} /> {ai.error}</div>}
          {cur.arrives ? <Planned s={cur} />
            : cur.id === "models" ? <ModelsSection />
            : cur.id === "routing" ? <RoutingSection />
            : cur.id === "budgets" ? <BudgetsSection />
            : cur.id === "feedback" ? <FeedbackSection />
            : <UsageSection />}
        </div>
      </main>
    </div>
  );
}

function Card({ title, sub, actions, children, className }: { title?: string; sub?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`st-card ${className ?? ""}`}>
      {(title || actions) && (
        <div className="st-card-head">
          <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
          {actions && <div className="st-card-actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="st-switch-row">
      <span><span className="st-switch-label">{label}</span>{hint && <span className="st-switch-hint">{hint}</span>}</span>
      <span className={`st-switch ${checked ? "on" : ""}`}><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><i /></span>
    </label>
  );
}

function Planned({ s }: { s: Section }) {
  return (
    <Card>
      <div className="st-planned">
        <span className="st-pill">Arrives in {s.arrives}</span>
        <ul>{s.items?.map((i) => <li key={i}>{i}</li>)}</ul>
      </div>
    </Card>
  );
}

const kind = (m: AiModel) => (m.provider === "claude-cli" ? "subscription" : PROVIDER_INFO[m.provider].local ? "offline" : "API");
const modelLabel = (m: AiModel) => `${m.name} · ${kind(m)}`;
const ICONS: Record<ProviderType, LucideIcon> = { ollama: Cpu, lmstudio: Cpu, gemini: Cloud, "openai-compatible": Cloud, "claude-cli": Sparkles };

function StatusPill({ m }: { m?: AiModel }) {
  const st = m?.status.state ?? "unknown";
  const text = st === "ok" ? "Ready" : st === "error" ? "Not working" : "Not tested";
  return <span className={`st-status ${st}`} title={m?.status.message ?? "Use Test to check it"}><i />{text}</span>;
}

function ModelSelect({ value, onChange, models, extra }: { value: string; onChange: (v: string) => void; models: AiModel[]; extra?: { value: string; label: string }[] }) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      {extra?.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
      {models.map((m) => <option key={m.id} value={m.id}>{modelLabel(m)}{m.enabled ? "" : " (off)"}</option>)}
      {!models.some((m) => m.id === value) && !extra?.some((x) => x.value === value) && <option value={value}>{value} (missing)</option>}
    </select>
  );
}

function ModelsSection() {
  const ai = useAi();
  const dialog = useDialog();
  const toast = useToast();
  const s = ai.settings;
  const [editing, setEditing] = useState<AiModel | "new" | null>(null);
  const [busy, setBusy] = useState<Record<string, string>>({});
  if (!s) return <div className="empty-hint">Loading…</div>;
  const byId = (id: string) => ai.models.find((m) => m.id === id);
  const act = async (m: AiModel, what: "test" | "bench") => {
    setBusy((b) => ({ ...b, [m.id]: what }));
    try {
      if (what === "test") { const st = await api.aiTest(m.id); toast.show(`${m.name}: ${st.message}`, st.state === "ok" ? "success" : "error"); }
      else { const b = await api.aiBenchmark(m.id); toast.show(`${m.name}: ${b.tokensPerSec} tokens/s · JSON valid ${Math.round(b.jsonValid * 100)}%`, "success"); }
    } catch (e) { toast.show(`${m.name}: ${(e as Error).message}`, "error"); }
    setBusy((b) => { const n = { ...b }; delete n[m.id]; return n; });
    await ai.refresh();
  };
  const remove = async (m: AiModel) => {
    if (!(await dialog.confirm({ title: "Remove model", message: `Remove "${m.name}" and its saved key? Its usage history stays.`, confirmText: "Remove", danger: true }))) return;
    try { await api.aiDeleteModel(m.id); await ai.refresh(); } catch (e) { toast.show((e as Error).message, "error"); }
  };
  const tile = (side: "local" | "cloud") => {
    const id = side === "local" ? s.masterLocal : s.masterCloud;
    const active = s.master === side;
    const Icon = side === "local" ? Cpu : Cloud;
    return (
      <div className={`st-tile ${active ? "active" : ""}`}>
        <button className="st-tile-head" onClick={() => void ai.saveSettings({ master: side })} title={active ? "Active" : `Use the ${side} model`}>
          <span className="st-tile-icon"><Icon size={16} /></span>
          <span className="st-tile-name">{side === "local" ? "Local" : "Cloud"}<small>{side === "local" ? "runs on this PC, private" : "online, faster, free-tier limits"}</small></span>
          {active ? <span className="st-pill accent"><CheckCircle2 size={11} /> Active</span> : <span className="st-pill">Use this</span>}
        </button>
        <ModelSelect value={id} models={ai.models} onChange={(v) => void ai.saveSettings(side === "local" ? { masterLocal: v } : { masterCloud: v })} />
        <StatusPill m={byId(id)} />
      </div>
    );
  };
  return (
    <>
      <Card title="Master model" sub="Does the management work: tags, prompts, planning. Switch it from the top bar with one click.">
        <div className="st-tiles">{tile("local")}{tile("cloud")}</div>
        <p className="st-note">If a model fails or hits a limit, the task pauses and asks you what to do. It never switches by itself.</p>
      </Card>

      <AutoSwitchCard />

      <Card title="Creative model" sub="Makes new assets, backgrounds and effects (from v0.5).">
        <div className="st-row">
          <span className="st-row-label"><Sparkles size={14} /> Model</span>
          <div className="st-row-control"><ModelSelect value={s.creative} models={ai.models} onChange={(v) => void ai.saveSettings({ creative: v })} /><StatusPill m={byId(s.creative)} /></div>
        </div>
        <Switch checked={s.askBeforeClaude} onChange={(v) => void ai.saveSettings({ askBeforeClaude: v })} label="Ask before every Claude call" hint="Shows a confirmation first, so subscription use is never a surprise." />
        <Switch checked={s.advanced} onChange={(v) => void ai.saveSettings({ advanced: v })} label="Advanced: choose a model per task" hint="Unlocks the Task routing table." />
      </Card>

      <Card title="My models" sub={`${ai.models.length} model${ai.models.length === 1 ? "" : "s"} · offline and online in one list`}
        actions={<>
          <button className="btn ghost" onClick={() => void ai.refresh()} title="Reload"><RefreshCw size={13} /></button>
          <button className="btn primary" onClick={() => setEditing("new")}><Plus size={13} /> Add model</button>
        </>}>
        <div className="st-models">
          {ai.models.map((m) => {
            const Icon = ICONS[m.provider];
            const roles = [[s.masterLocal, s.masterCloud].includes(m.id) && "Master", s.creative === m.id && "Creative"].filter(Boolean) as string[];
            return (
              <div key={m.id} className={`st-model ${m.enabled ? "" : "off"}`}>
                <span className={`st-model-icon ${kind(m)}`}><Icon size={16} /></span>
                <div className="st-model-main">
                  <div className="st-model-name">{m.name}{roles.map((r) => <span key={r} className="st-pill accent">{r}</span>)}{m.private && <span className="st-pill" title="May receive private data">Private</span>}{!m.enabled && <span className="st-pill">Off</span>}</div>
                  <div className="st-model-sub">
                    <span>{PROVIDER_INFO[m.provider].label}</span><span className="mono">{m.modelId}</span>
                    {PROVIDER_INFO[m.provider].needsKey && <span className={m.hasKey ? "" : "warn-text"}><KeyRound size={11} /> {m.hasKey ? "key saved" : "no key yet"}</span>}
                    {m.bench && <span><Gauge size={11} /> {m.bench.tokensPerSec} tok/s · JSON {Math.round(m.bench.jsonValid * 100)}%</span>}
                  </div>
                  {m.status.state === "error" && m.status.message && <div className="st-model-error" title={m.status.message}><TriangleAlert size={11} /> {m.status.message}</div>}
                </div>
                <StatusPill m={m} />
                <div className="st-model-actions">
                  <button className="btn small-btn" disabled={!!busy[m.id]} onClick={() => void act(m, "test")}><Zap size={12} /> {busy[m.id] === "test" ? "Testing…" : "Test"}</button>
                  <button className="btn small-btn" disabled={!!busy[m.id]} onClick={() => void act(m, "bench")} title="Runs 3 standard tasks: speed, time and JSON validity"><Gauge size={12} /> {busy[m.id] === "bench" ? "Running…" : "Benchmark"}</button>
                  <button className="icon-btn" title="Edit" onClick={() => setEditing(m)}><Pencil size={13} /></button>
                  <button className="icon-btn" title="Remove" onClick={() => void remove(m)}><Trash2 size={13} /></button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      {editing && <ModelForm model={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** Testing mode: any enabled model does any task; on failure / no tokens / busy the next one is used automatically. */
function AutoSwitchCard() {
  const ai = useAi();
  const s = ai.settings;
  if (!s) return null;
  const enabled = ai.models.filter((m) => m.enabled);
  const order = [...new Set([...s.autoOrder.filter((id) => enabled.some((m) => m.id === id)), ...enabled.map((m) => m.id)])];
  const move = (i: number, d: -1 | 1) => {
    const next = [...order];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    void ai.saveSettings({ autoOrder: next });
  };
  return (
    <Card title="Auto-switch models" sub="For building and testing: every model can do every task, and a model that fails is skipped automatically.">
      <Switch checked={s.autoSwitch} onChange={(v) => void ai.saveSettings({ autoSwitch: v })} label="Auto-switch when a model fails"
        hint="Out of tokens or quota, busy, offline or a bad key: the next model below is tried, without asking. The task's own model is always tried first. Turn it off to get the stop-and-ask question again." />
      {s.autoSwitch && (
        <div className="st-order">
          <div className="st-order-head"><Shuffle size={13} /> Order to try (top first)</div>
          {order.map((id, i) => {
            const m = enabled.find((x) => x.id === id)!;
            return (
              <div key={id} className="st-order-row">
                <span className="st-order-n">{i + 1}</span>
                <span className="st-order-name">{m.name}<small>{kind(m)} · {m.modelId}</small></span>
                <StatusPill m={m} />
                <button className="icon-btn" title="Try earlier" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={13} /></button>
                <button className="icon-btn" title="Try later" disabled={i === order.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} /></button>
              </div>
            );
          })}
          {order.length < 2 && <div className="st-note">Add at least one more model (e.g. DeepSeek with your key) so there is something to switch to.</div>}
        </div>
      )}
    </Card>
  );
}

const emptyInput = (p: ProviderType = "ollama"): AiModelInput => ({
  name: "", provider: p, modelId: "", baseUrl: PROVIDER_INFO[p].baseUrl, priceIn: 0, priceOut: 0, rpm: null, rpd: null,
  private: PROVIDER_INFO[p].local, enabled: true, caps: { vision: false, tools: false, context: 32768 },
});

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="st-field"><label>{label}</label><div>{children}{hint && <div className="st-field-hint">{hint}</div>}</div></div>;
}

/** "+ Add model" / Edit form. The API key field is write-only: an empty field keeps the saved key. */
function ModelForm({ model, onClose }: { model: AiModel | null; onClose: () => void }) {
  const ai = useAi();
  const toast = useToast();
  const [f, setF] = useState<AiModelInput>(() => model ? {
    name: model.name, provider: model.provider, modelId: model.modelId, baseUrl: model.baseUrl, priceIn: model.priceIn, priceOut: model.priceOut,
    rpm: model.rpm, rpd: model.rpd, private: model.private, enabled: model.enabled, caps: model.caps,
  } : emptyInput());
  const [key, setKey] = useState("");
  const [clearKey, setClearKey] = useState(false);
  const [detected, setDetected] = useState<{ name: string; size: number }[] | null>(null);
  const [detectErr, setDetectErr] = useState<string | null>(null);
  const [pullName, setPullName] = useState("qwen3:8b");
  const [preset, setPreset] = useState("");
  type Listed = { id: string; name: string; context: number | null; priceIn: number | null; priceOut: number | null; free: boolean };
  const [listed, setListed] = useState<Listed[] | null>(null);
  const [listErr, setListErr] = useState<string | null>(null);
  const [listing, setListing] = useState(false);
  const [listQ, setListQ] = useState("");
  const [freeOnly, setFreeOnly] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const canList = f.provider !== "claude-cli" && !!f.baseUrl.trim() && (!PROVIDER_INFO[f.provider].needsKey || !!key.trim() || !!model?.hasKey);
  const fetchModels = async () => {
    setListing(true); setListErr(null);
    try {
      const r = await api.aiProviderModels({ provider: f.provider, baseUrl: f.baseUrl.trim(), apiKey: key.trim() || undefined, fromModel: !key.trim() && model?.hasKey ? model.id : undefined });
      setListed(r.models); setPicked(new Set());
      if (!r.models.length) setListErr("The provider returned no models for this key.");
    } catch (e) { setListed(null); setListErr((e as Error).message); }
    setListing(false);
  };
  const useListed = (m: Listed) => set({
    modelId: m.id, name: f.name && !preset ? f.name : `${m.name.replace(/\s*\(free\)\s*$/i, "")}${m.free ? " (free)" : ""}`.slice(0, 60),
    ...(m.priceIn !== null ? { priceIn: m.priceIn } : {}), ...(m.priceOut !== null ? { priceOut: m.priceOut } : {}),
    ...(m.context ? { caps: { ...f.caps, context: m.context } } : {}),
  });
  const addPicked = async () => {
    const chosen = (listed ?? []).filter((m) => picked.has(m.id));
    if (!chosen.length) return;
    setSaving(true);
    let n = 0;
    try {
      for (const m of chosen) {
        const created = await api.aiCreateModel({ ...f, modelId: m.id, name: `${m.name.replace(/\s*\(free\)\s*$/i, "")}${m.free ? " (free)" : ""}`.slice(0, 60),
          priceIn: m.priceIn ?? 0, priceOut: m.priceOut ?? 0, caps: { ...f.caps, context: m.context ?? f.caps.context } });
        if (key.trim()) await api.aiSetKey(created.id, key.trim());
        else if (model?.hasKey) await api.aiCopyKey(created.id, model.id);
        n++;
      }
      await ai.refresh();
      toast.show(`Added ${n} model${n === 1 ? "" : "s"}. Use Test on each to check it.`, "success");
      onClose();
    } catch (e) { toast.show(`Added ${n}, then: ${(e as Error).message}`, "error"); }
    setSaving(false);
  };
  const shown = (listed ?? []).filter((m) => (!freeOnly || m.free) && (!listQ.trim() || `${m.id} ${m.name}`.toLowerCase().includes(listQ.trim().toLowerCase())));
  const [saving, setSaving] = useState(false);
  const info = PROVIDER_INFO[f.provider];
  const set = (p: Partial<AiModelInput>) => setF((x) => ({ ...x, ...p }));
  const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Number(v)));

  const detect = async () => {
    setDetectErr(null);
    try { const r = await api.aiOllamaModels(f.baseUrl); setDetected(r.models); if (r.error) setDetectErr(r.error); } catch (e) { setDetectErr((e as Error).message); }
  };
  useEffect(() => { if (f.provider === "ollama") void detect(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [f.provider]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = async () => {
    if (!f.name.trim() || !f.modelId.trim()) { toast.show("Name and model ID are required", "error"); return; }
    setSaving(true);
    try {
      const saved = model ? await api.aiUpdateModel(model.id, f) : await api.aiCreateModel(f);
      if (key.trim()) await api.aiSetKey(saved.id, key.trim());
      else if (clearKey) await api.aiSetKey(saved.id, "");
      await ai.refresh();
      toast.show(`Saved ${saved.name}. Use Test to check the connection.`, "success");
      onClose();
    } catch (e) { toast.show((e as Error).message, "error"); }
    setSaving(false);
  };
  const pull = async () => {
    toast.show(`Downloading ${pullName} through Ollama… this can take several minutes`, "info");
    try { await api.aiOllamaPull(pullName, f.baseUrl); toast.show(`${pullName} is ready`, "success"); await detect(); } catch (e) { toast.show((e as Error).message, "error"); }
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog st-form" role="dialog" aria-modal="true" aria-label={model ? "Edit model" : "Add model"}>
        <div className="dialog-head"><span>{model ? `Edit ${model.name}` : "Add a model"}</span><button className="icon-btn" aria-label="Close" onClick={onClose}><X size={14} /></button></div>
        <form className="dialog-body" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="st-form-section">Model</div>
          {!model && (
            <Field label="Start from" hint={MODEL_PRESETS.find((p) => p.id === preset)?.note}>
              <select className="input" value={preset} onChange={(e) => {
                const p = MODEL_PRESETS.find((x) => x.id === e.target.value);
                setPreset(e.target.value);
                if (p) set({ provider: p.provider, baseUrl: p.baseUrl, modelId: p.modelId, name: p.id === "custom" ? f.name : `${p.label.split(" (")[0]}${p.modelId ? ` · ${p.modelId.split("/").pop()}` : ""}`, private: false });
              }}>
                <option value="">Choose a service…</option>
                {MODEL_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </Field>
          )}
          <Field label="Type" hint={info.hint}>
            <select className="input" value={f.provider} onChange={(e) => { const p = e.target.value as ProviderType; set({ provider: p, baseUrl: PROVIDER_INFO[p].baseUrl, private: PROVIDER_INFO[p].local || p === "claude-cli" }); }}>
              {PROVIDERS.map((p) => <option key={p} value={p}>{PROVIDER_INFO[p].label}</option>)}
            </select>
          </Field>
          <Field label="Display name"><input className="input" value={f.name} maxLength={60} placeholder="e.g. Qwen 3 8B" onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Model ID">
            <input className="input mono" value={f.modelId} maxLength={120} placeholder={f.provider === "claude-cli" ? "opus" : f.provider === "gemini" ? "gemini-flash-latest" : "qwen3:8b"} onChange={(e) => set({ modelId: e.target.value })} />
            {f.provider === "ollama" && (
              <div className="st-detect">
                <div className="st-detect-list">
                  <span className="muted small">Installed:</span>
                  {detected?.length ? detected.map((d) => <button type="button" key={d.name} className={`chip-btn ${f.modelId === d.name ? "on" : ""}`} onClick={() => set({ modelId: d.name, name: f.name || d.name })}>{d.name}</button>)
                    : <span className="muted small">{detectErr ? "Ollama is not running" : detected ? "none yet" : "looking…"}</span>}
                  <button type="button" className="icon-btn" title="Detect again" onClick={() => void detect()}><RefreshCw size={12} /></button>
                </div>
                <div className="st-detect-pull">
                  <input className="input mono" value={pullName} onChange={(e) => setPullName(e.target.value)} aria-label="Model to download" />
                  <button type="button" className="btn small-btn" onClick={() => void pull()}><Download size={12} /> Download</button>
                </div>
              </div>
            )}
          </Field>
          {f.provider !== "claude-cli" && <Field label="Base URL"><input className="input mono" value={f.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} /></Field>}
          {info.needsKey && (
            <Field label="API key" hint="Stored encrypted on this PC. It is never shown again or sent to the browser.">
              <input className="input mono" type="password" autoComplete="off" value={key} placeholder={model?.hasKey ? "Saved (leave empty to keep it)" : "Paste the key"} onChange={(e) => { setKey(e.target.value); setClearKey(false); }} />
              {model?.hasKey && <label className="check small st-gap"><input type="checkbox" checked={clearKey} onChange={(e) => setClearKey(e.target.checked)} /> Remove the saved key</label>}
            </Field>
          )}
          {f.provider !== "claude-cli" && (
            <Field label="Available models" hint="Asks the provider which models this key can use. Click one to use it, or tick several and add them all.">
              <div className="st-fetch">
                <button type="button" className="btn" disabled={!canList || listing} onClick={() => void fetchModels()}>
                  <RefreshCw size={13} className={listing ? "spin" : ""} /> {listing ? "Fetching…" : listed ? "Fetch again" : "Fetch models"}
                </button>
                {!canList && <span className="muted small">{info.needsKey ? "Enter the base URL and API key first." : "Enter the base URL first."}</span>}
                {listed && <span className="muted small">{listed.length} models · {listed.filter((m) => m.free).length} free</span>}
              </div>
              {listErr && <div className="notice danger small">{listErr}</div>}
              {listed && listed.length > 0 && (
                <div className="st-list">
                  <div className="st-list-tools">
                    <input className="input" placeholder="Search models…" value={listQ} onChange={(e) => setListQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
                    <label className="check small"><input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} /> Free only</label>
                  </div>
                  <div className="st-list-rows">
                    {shown.slice(0, 300).map((m) => (
                      <div key={m.id} className={`st-list-row ${f.modelId === m.id ? "on" : ""}`} onClick={() => useListed(m)} title="Use this model">
                        <input type="checkbox" checked={picked.has(m.id)} onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(m.id); else n.delete(m.id); return n; })} />
                        <span className="st-list-name"><b>{m.name}</b><small className="mono">{m.id}</small></span>
                        {m.free ? <span className="st-pill accent">Free</span> : m.priceIn !== null ? <span className="muted small">${m.priceIn}/${m.priceOut ?? "?"} per 1M</span> : null}
                        {m.context ? <span className="muted small">{m.context >= 1000 ? `${Math.round(m.context / 1000)}k` : m.context} ctx</span> : null}
                      </div>
                    ))}
                    {shown.length === 0 && <div className="st-empty">No models match.</div>}
                    {shown.length > 300 && <div className="st-empty">Showing 300 of {shown.length}. Search to narrow it down.</div>}
                  </div>
                  {picked.size > 0 && (
                    <div className="st-list-add"><span>{picked.size} selected</span>
                      <button type="button" className="btn primary" disabled={saving} onClick={() => void addPicked()}><Plus size={13} /> Add {picked.size} model{picked.size === 1 ? "" : "s"}</button>
                    </div>
                  )}
                </div>
              )}
            </Field>
          )}
          <div className="st-form-section">Cost and limits</div>
          <Field label="Price per 1M tokens" hint="USD. 0 for free, offline and subscription models.">
            <div className="st-pair"><input className="input" type="number" min={0} step={0.01} value={f.priceIn} onChange={(e) => set({ priceIn: Number(e.target.value) || 0 })} /><span>input</span>
              <input className="input" type="number" min={0} step={0.01} value={f.priceOut} onChange={(e) => set({ priceOut: Number(e.target.value) || 0 })} /><span>output</span></div>
          </Field>
          <Field label="Free-tier limits" hint="The router stops and asks when a limit is reached. Empty = no limit.">
            <div className="st-pair"><input className="input" type="number" min={1} placeholder="none" value={f.rpm ?? ""} onChange={(e) => set({ rpm: num(e.target.value) })} /><span>per minute</span>
              <input className="input" type="number" min={1} placeholder="none" value={f.rpd ?? ""} onChange={(e) => set({ rpd: num(e.target.value) })} /><span>per day</span></div>
          </Field>
          <div className="st-form-section">Capabilities</div>
          <Field label="Context size"><div className="st-pair"><input className="input" type="number" min={0} value={f.caps.context} onChange={(e) => set({ caps: { ...f.caps, context: Number(e.target.value) || 0 } })} /><span>tokens</span></div></Field>
          <div className="st-form-switches">
            <Switch checked={f.caps.vision} onChange={(v) => set({ caps: { ...f.caps, vision: v } })} label="Vision" hint="Can read images" />
            <Switch checked={f.caps.tools} onChange={(v) => set({ caps: { ...f.caps, tools: v } })} label="Tool calling" />
            <Switch checked={f.private} onChange={(v) => set({ private: v })} label="May receive private data" hint="Local models and Claude" />
            <Switch checked={f.enabled} onChange={(v) => set({ enabled: v })} label="Enabled" />
          </div>
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={saving}>{saving ? "Saving…" : "Save model"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function RoutingSection() {
  const ai = useAi();
  const s = ai.settings;
  if (!s) return <div className="empty-hint">Loading…</div>;
  const setRoute = (task: string, patch: Partial<AiSettings["routing"][keyof AiSettings["routing"]]>) =>
    void ai.saveSettings({ routing: { ...s.routing, [task]: { ...s.routing[task as keyof AiSettings["routing"]], ...patch } } });
  return (
    <>
      {!s.advanced && (
        <div className="st-banner">
          <span>Simple mode: every task uses the Master model; asset creation uses the Creative model.</span>
          <button className="btn primary" onClick={() => void ai.saveSettings({ advanced: true })}>Turn on Advanced</button>
        </div>
      )}
      <Card className={s.advanced ? "" : "st-dim"}>
        <div className="st-routes">
          <div className="st-route head"><span>Task</span><span>Model</span><span>Suggested fallback</span></div>
          {AI_TASKS.map((t) => (
            <div key={t.id} className="st-route">
              <span><b>{t.label}</b><small>{t.note}</small></span>
              <ModelSelect value={s.routing[t.id].primary} models={ai.models} onChange={(v) => setRoute(t.id, { primary: v })}
                extra={[{ value: "master", label: "Master (follows the top-bar switch)" }, { value: "creative", label: "Creative model" }]} />
              <select className="input" value={s.routing[t.id].fallback ?? ""} onChange={(e) => setRoute(t.id, { fallback: e.target.value || null })}>
                <option value="">The other Master option</option>
                {ai.models.map((m) => <option key={m.id} value={m.id}>{modelLabel(m)}</option>)}
              </select>
            </div>
          ))}
        </div>
        <p className="st-note">The fallback is only offered in the "stop and ask" message. Nothing switches without your OK.</p>
      </Card>
    </>
  );
}

function Meter({ label, used, limit, warnAt }: { label: string; used: number; limit: number | null; warnAt: number }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  const state = !limit ? "" : used >= limit ? "over" : used >= warnAt * limit ? "warn" : "";
  return (
    <div className="st-meter">
      <div className="st-meter-top"><span>{label}</span><b>${used.toFixed(4)}{limit !== null ? <span className="muted"> / ${limit}</span> : <span className="muted"> · no limit</span>}</b></div>
      <div className={`st-meter-bar ${state}`}><i style={{ width: `${limit ? pct : 0}%` }} />{limit ? <em style={{ left: `${warnAt * 100}%` }} /> : null}</div>
    </div>
  );
}

function BudgetsSection() {
  const ai = useAi();
  const s = ai.settings;
  const [daily, setDaily] = useState("");
  const [monthly, setMonthly] = useState("");
  const [warn, setWarn] = useState(80);
  useEffect(() => {
    if (!s) return;
    setDaily(s.budgets.dailyUsd === null ? "" : String(s.budgets.dailyUsd));
    setMonthly(s.budgets.monthlyUsd === null ? "" : String(s.budgets.monthlyUsd));
    setWarn(Math.round(s.budgets.warnAt * 100));
  }, [s]);
  if (!s) return <div className="empty-hint">Loading…</div>;
  const parse = (v: string) => (v.trim() === "" ? null : Math.max(0, Number(v) || 0));
  const save = () => void ai.saveSettings({ budgets: { dailyUsd: parse(daily), monthlyUsd: parse(monthly), warnAt: Math.min(1, Math.max(0.1, warn / 100)) } });
  const t = ai.summary;
  return (
    <>
      <Card title="Spending so far" sub="Money actually billed by paid API models.">
        <div className="st-meters">
          <Meter label="Today" used={t?.today.costUsd ?? 0} limit={s.budgets.dailyUsd} warnAt={s.budgets.warnAt} />
          <Meter label="This month" used={t?.month.costUsd ?? 0} limit={s.budgets.monthlyUsd} warnAt={s.budgets.warnAt} />
        </div>
      </Card>
      <Card title="Limits" sub="At a limit, paid calls pause and ask. Free, offline and subscription models keep working.">
        <Field label="Daily limit" hint="USD. Empty = no limit."><div className="st-pair"><PiggyBank size={14} className="muted" /><input className="input" type="number" min={0} step={0.01} placeholder="no limit" value={daily} onChange={(e) => setDaily(e.target.value)} /></div></Field>
        <Field label="Monthly limit" hint="USD. Empty = no limit."><div className="st-pair"><PiggyBank size={14} className="muted" /><input className="input" type="number" min={0} step={0.01} placeholder="no limit" value={monthly} onChange={(e) => setMonthly(e.target.value)} /></div></Field>
        <Field label="Warn at" hint="A warning appears when spending passes this share of a limit.">
          <div className="st-pair"><input className="st-range" type="range" min={10} max={100} step={5} value={warn} onChange={(e) => setWarn(Number(e.target.value))} /><b>{warn}%</b></div>
        </Field>
        <div className="st-card-foot"><button className="btn primary" onClick={save}>Save limits</button></div>
        <p className="st-note">Claude through your subscription is logged with an API-equivalent estimate but isn't billed. Request limits for free tiers are set per model (Models → Edit).</p>
      </Card>
    </>
  );
}

const fmt = (n: number) => n.toLocaleString();
function Stat({ label, t, icon: Icon }: { label: string; t: UsageTotals; icon: LucideIcon }) {
  return (
    <div className="st-stat">
      <div className="st-stat-top"><Icon size={14} /> {label}</div>
      <div className="st-stat-big">${t.costUsd.toFixed(2)}</div>
      <div className="st-stat-sub">{fmt(t.input + t.output)} tokens · {fmt(t.calls)} calls</div>
      {t.equivUsd > t.costUsd && <div className="st-stat-sub muted" title="Subscription and free calls priced at API rates">≈ ${t.equivUsd.toFixed(2)} API-equivalent</div>}
    </div>
  );
}
function Breakdown({ title, rows, names }: { title: string; rows: (UsageTotals & { key: string })[]; names?: Record<string, string> }) {
  const max = Math.max(1, ...rows.map((r) => r.calls));
  return (
    <Card title={title}>
      {rows.length === 0 ? <div className="st-empty">No calls yet.</div> : (
        <div className="st-breakdown">
          {rows.map((r) => (
            <div key={r.key} className="st-bd-row">
              <div className="st-bd-top"><span>{names?.[r.key] ?? r.key}</span><span className="mono">{fmt(r.calls)} calls · {fmt(r.input + r.output)} tok · ${r.costUsd.toFixed(4)}</span></div>
              <div className="st-bd-bar"><i style={{ width: `${(r.calls / max) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function UsageSection() {
  const ai = useAi();
  const [rows, setRows] = useState<AiUsageRow[]>([]);
  const load = async () => { await ai.refresh(); setRows(await api.aiUsage(100).catch(() => [])); };
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const u = ai.summary;
  const names = useMemo(() => Object.fromEntries(ai.models.map((m) => [m.id, m.name])), [ai.models]);
  const taskNames: Record<string, string> = { ...Object.fromEntries(AI_TASKS.map((t) => [t.id, t.label])), test: "Test", benchmark: "Benchmark", "(none)": "No project" };
  if (!u) return <div className="empty-hint">Loading…</div>;
  const maxDay = Math.max(1, ...u.daily.map((d) => d.calls));
  return (
    <>
      <div className="st-toolbar">
        <button className="btn" onClick={() => void load()}><RefreshCw size={13} /> Refresh</button>
        <a className="btn" href="/api/ai/usage.csv" download><Download size={13} /> Export CSV</a>
      </div>
      <div className="st-stats">
        <Stat label="Today" t={u.today} icon={Activity} /><Stat label="Last 7 days" t={u.week} icon={Activity} />
        <Stat label="This month" t={u.month} icon={Wallet} /><Stat label="All time" t={u.all} icon={Database} />
      </div>
      <Card title="Last 14 days" sub="AI calls per day">
        <div className="st-days">
          {u.daily.map((d) => (
            <div key={d.day} className="st-day" title={`${d.day}: ${d.calls} calls · ${fmt(d.tokens)} tokens · $${d.costUsd.toFixed(4)}`}>
              <div className="st-day-bar"><i style={{ height: `${(d.calls / maxDay) * 100}%` }} /></div>
              <em>{d.day.slice(8)}</em>
            </div>
          ))}
        </div>
      </Card>
      <div className="st-grid3">
        <Breakdown title="By model" rows={u.byModel} names={names} />
        <Breakdown title="By task" rows={u.byTask} names={taskNames} />
        <Breakdown title="By project" rows={u.byProject} names={taskNames} />
      </div>
      <Card title="Recent calls" sub="Newest first">
        {rows.length === 0 ? <div className="st-empty">No calls yet.</div> : (
          <div className="table-wrap">
            <table className="st-table">
              <thead><tr><th>Time</th><th>Task</th><th>Model</th><th>Tokens in / out</th><th>Cost</th><th>Time</th><th>Result</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{new Date(r.createdAt).toLocaleString()}</td><td>{taskNames[r.task] ?? r.task}</td><td>{names[r.modelId] ?? r.modelId}</td>
                  <td className="mono">{fmt(r.input)} / {fmt(r.output)}</td>
                  <td className="mono">{r.costUsd ? `${r.billed ? "" : "≈"}$${r.costUsd.toFixed(4)}` : "–"}</td><td className="mono">{(r.latencyMs / 1000).toFixed(1)} s</td>
                  <td title={r.error ?? ""}>{r.status === "ok" ? <span className="st-status ok"><i />OK</span> : <span className="st-status error"><i />{r.status === "stopped" ? "Stopped" : "Failed"}</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

/** Settings → My feedback: every report from Help → Report a problem / idea, with Copy all. */
function FeedbackSection() {
  const toast = useToast();
  const dialog = useDialog();
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("open");
  const load = () => api.feedbackList().then(setItems).catch((e: Error) => toast.show(e.message, "error"));
  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shown = (items ?? []).filter((f) => filter === "all" || f.status === "open");
  const copy = (list: FeedbackItem[]) => {
    if (!list.length) return;
    void navigator.clipboard?.writeText(`Extral Studio feedback (${list.length})

${feedbackToText(list)}`)
      .then(() => toast.show(`Copied ${list.length} report${list.length === 1 ? "" : "s"}`, "success")).catch(() => toast.show("Copy failed", "error"));
  };
  const setStatus = async (f: FeedbackItem, status: "open" | "fixed") => { await api.feedbackStatus(f.id, status).catch(() => undefined); void load(); };
  const remove = async (f: FeedbackItem) => {
    if (!(await dialog.confirm({ title: "Delete this report?", message: `"${f.title}" will be removed.`, confirmText: "Delete", danger: true }))) return;
    await api.feedbackDelete(f.id).catch(() => undefined); void load();
  };
  return (
    <>
      <div className="st-toolbar">
        <div className="segmented">
          <button className={filter === "open" ? "on" : ""} onClick={() => setFilter("open")}>Open {items ? `(${items.filter((f) => f.status === "open").length})` : ""}</button>
          <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>All {items ? `(${items.length})` : ""}</button>
        </div>
        <span className="grow" />
        <button className="btn" onClick={openFeedback}><Plus size={13} /> New report</button>
        <button className="btn primary" disabled={!shown.length} onClick={() => copy(shown)}><Copy size={13} /> Copy all ({shown.length})</button>
      </div>
      {items && !shown.length && <Card><div className="st-empty">{filter === "open" ? "No open reports." : "No reports yet."} Use Help → Report a problem / idea, or New report.</div></Card>}
      <div className="fb-list">
        {shown.map((f) => (
          <div key={f.id} className={`fb-item ${f.status}`}>
            <div className="fb-item-head">
              <span className={`st-pill fb-${f.type}`}>{FEEDBACK_LABEL[f.type]}</span>
              <b>{f.title}</b>
              {f.status === "fixed" && <span className="st-pill accent">Fixed</span>}
              <span className="grow" />
              <span className="muted small">{new Date(f.createdAt).toLocaleString()}</span>
            </div>
            {f.description.trim() && <div className="fb-desc selectable">{f.description}</div>}
            <div className="fb-meta muted small">{Object.entries(f.context).map(([k, v]) => `${k}: ${v}`).join(" · ")}</div>
            {f.errors.length > 0 && (
              <details className="fb-err"><summary>{f.errors.length} error{f.errors.length === 1 ? "" : "s"} attached</summary>
                <ul>{f.errors.map((e, i) => <li key={i} className="selectable"><span className="muted">{new Date(e.t).toLocaleTimeString()} · {e.source}:</span> {e.message}</li>)}</ul>
              </details>
            )}
            <div className="fb-actions">
              <button className="btn small-btn" onClick={() => copy([f])}><Copy size={12} /> Copy</button>
              {f.status === "open" ? <button className="btn small-btn" onClick={() => void setStatus(f, "fixed")}><CheckCircle2 size={12} /> Mark fixed</button>
                : <button className="btn small-btn" onClick={() => void setStatus(f, "open")}><RotateCcw size={12} /> Reopen</button>}
              <button className="icon-btn" title="Delete" onClick={() => void remove(f)}><Trash2 size={13} /></button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
