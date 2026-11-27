import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createDocRuntime, type DocRuntime } from "@pms/engine";
import {
  BUILTIN_THEMES, FPS_OPTIONS, RESOLUTIONS, SCENE_TEMPLATES, applyTheme, defaultParams, emptyPlan, makeObject,
  type AgentJob, type DryRun, type OutputSettings, type Plan, type Shot, type Theme,
} from "@pms/shared";
import { CheckCircle2, Clapperboard, FileText, Hammer, ListChecks, Palette, Plus, Sparkles, Trash2, TriangleAlert, Wand2 } from "lucide-react";
import { api } from "../api/client";
import { useAi } from "../ai/AiContext";
import { useEditor } from "../editor/EditorContext";
import { setOutput, setProjectTheme } from "../project/ops";
import { useProject } from "../project/ProjectContext";
import { useDialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { JobProgress } from "./ReviewAiTools";

/**
 * Plan workspace (v0.6 = MVP pipeline): 1 script & format → 2 theme → 3 shot list + dry run → 4 build.
 * The Master agent plans shots; the dry run shows which library assets would be used, what is missing
 * and the AI cost; the build makes every scene (checked in the sandbox) and puts it on the timeline.
 */
type Step = "script" | "theme" | "shots" | "build";
const STEPS: { id: Step; label: string; icon: typeof FileText }[] = [
  { id: "script", label: "1 · Script & format", icon: FileText },
  { id: "theme", label: "2 · Theme", icon: Palette },
  { id: "shots", label: "3 · Shots & dry run", icon: ListChecks },
  { id: "build", label: "4 · Build", icon: Hammer },
];

export function PlanPage({ onOpenEditor }: { onOpenEditor: () => void }) {
  const ed = useEditor();
  const store = useProject();
  const projectId = ed.project?.project.id;
  const [step, setStep] = useState<Step>("script");
  const [plan, setPlan] = useState<Plan>(emptyPlan());
  const loaded = useRef<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    loaded.current = null;
    api.planGet(projectId).then((p) => { setPlan(p); loaded.current = projectId; }).catch(() => { setPlan(emptyPlan()); loaded.current = projectId; });
  }, [projectId]);
  useEffect(() => {
    if (!projectId || loaded.current !== projectId) return;
    const t = window.setTimeout(() => void api.planSave(projectId, plan).catch(() => undefined), 500);
    return () => window.clearTimeout(t);
  }, [plan, projectId]);

  const theme = ed.project?.project.theme ?? BUILTIN_THEMES.find((t) => t.id === plan.themeId) ?? BUILTIN_THEMES[0]!;
  const setTheme = (t: Theme, apply = false) => store.apply((st) => setProjectTheme(st, t, apply));
  if (!ed.project) return <div className="plan-page"><div className="empty-hint">Loading project…</div></div>;
  return (
    <div className="plan-page">
      <nav className="st-nav">
        <div className="st-nav-group">
          <div className="st-nav-title">New video</div>
          {STEPS.map((s) => (
            <button key={s.id} className={`st-nav-item ${step === s.id ? "on" : ""}`} onClick={() => setStep(s.id)}><s.icon size={15} strokeWidth={1.75} /><span>{s.label}</span>
              {s.id === "shots" && plan.shots.length > 0 && <em>{plan.shots.length}</em>}</button>
          ))}
        </div>
        <div className="plan-nav-note">Script in, finished video out: plan shots with AI, check the assets and cost, then build every scene onto the timeline.</div>
      </nav>
      <main className="st-main">
        <div className="st-content">
          {step === "script" && <ScriptStep plan={plan} setPlan={setPlan} theme={theme} onNext={() => setStep("shots")} />}
          {step === "theme" && <ThemeStep theme={theme} setTheme={setTheme} plan={plan} setPlan={setPlan} />}
          {step === "shots" && <ShotsStep plan={plan} setPlan={setPlan} theme={theme} onBuild={() => setStep("build")} />}
          {step === "build" && <BuildStep plan={plan} theme={theme} onOpenEditor={onOpenEditor} />}
        </div>
      </main>
    </div>
  );
}

function Head({ icon: I, title, sub }: { icon: typeof FileText; title: string; sub: string }) {
  return <header className="st-header"><div className="st-header-icon"><I size={20} strokeWidth={1.75} /></div><div><h1>{title}</h1><p>{sub}</p></div></header>;
}
function Card({ title, sub, children, actions }: { title?: string; sub?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="st-card">
      {(title || actions) && <div className="st-card-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{actions && <div className="st-card-actions">{actions}</div>}</div>}
      {children}
    </section>
  );
}
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="st-field"><label>{label}</label><div>{children}{hint && <div className="st-field-hint">{hint}</div>}</div></div>;
}

function ScriptStep({ plan, setPlan, theme, onNext }: { plan: Plan; setPlan: (p: Plan) => void; theme: Theme; onNext: () => void }) {
  const ed = useEditor();
  const store = useProject();
  const ai = useAi();
  const toast = useToast();
  const out = ed.project!.project.output;
  const setOut = (patch: Partial<OutputSettings>) => store.apply((st) => setOutput(st, patch));
  const [job, setJob] = useState<AgentJob | null>(null);
  const planShots = async () => {
    const done = await ai.runAgentLike(() => api.aiPlanShots({ plan, theme, projectId: ed.project?.project.id }), setJob);
    if (done?.status === "done" && done.result?.shots) { setPlan({ ...plan, shots: done.result.shots }); toast.show(`${done.result.shots.length} shots planned`, "success"); onNext(); }
  };
  return (
    <>
      <Head icon={FileText} title="Script & format" sub="Paste the script (or describe the video). The Master model turns it into a shot list." />
      <Card title="Script">
        <textarea className="input textarea plan-script" rows={10} maxLength={30000} placeholder="Paste the narration or describe the video…" value={plan.script}
          onChange={(e) => setPlan({ ...plan, script: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
        <Field label="Notes for the AI" hint="Style, audience, things to show or avoid.">
          <textarea className="input textarea" rows={2} maxLength={4000} value={plan.notes} onChange={(e) => setPlan({ ...plan, notes: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
        </Field>
        <Field label="Scenes" hint="Empty = let the AI decide (usually 5–10).">
          <div className="st-pair"><input className="input" type="number" min={1} max={30} placeholder="auto" value={plan.sceneCount ?? ""} onChange={(e) => setPlan({ ...plan, sceneCount: e.target.value ? Math.max(1, Math.min(30, Number(e.target.value))) : null })} />
            <span>scenes, about</span><input className="input" type="number" min={5} max={3600} placeholder="auto" value={plan.targetSeconds ?? ""} onChange={(e) => setPlan({ ...plan, targetSeconds: e.target.value ? Number(e.target.value) : null })} /><span>seconds in total</span></div>
        </Field>
      </Card>
      <Card title="Format" sub="Saved in the project; used by the editor and the export.">
        <Field label="Aspect">
          <div className="segmented">{(["16:9", "9:16", "1:1"] as const).map((a) => <button key={a} className={out.aspect === a ? "on" : ""} onClick={() => setOut({ aspect: a })}>{a}</button>)}</div>
        </Field>
        <Field label="Resolution / fps">
          <div className="st-pair">
            <select className="input" value={out.resolution} onChange={(e) => setOut({ resolution: e.target.value as OutputSettings["resolution"] })}>{Object.keys(RESOLUTIONS).map((r) => <option key={r} value={r}>{r}</option>)}</select>
            <select className="input" value={out.fps} onChange={(e) => setOut({ fps: Number(e.target.value) })}>{FPS_OPTIONS.map((f) => <option key={f} value={f}>{f} fps</option>)}</select>
          </div>
        </Field>
        <Field label="AI budget" hint="Stop if building would cost more than this (paid models only). Empty = no limit.">
          <div className="st-pair"><input className="input" type="number" min={0} step={0.01} placeholder="no limit" value={plan.budgetUsd ?? ""} onChange={(e) => setPlan({ ...plan, budgetUsd: e.target.value ? Number(e.target.value) : null })} /><span>USD</span></div>
        </Field>
      </Card>
      <div className="plan-actions">
        <button className="btn primary" disabled={plan.script.trim().length < 20 || job?.status === "running"} onClick={() => void planShots()}><Wand2 size={14} /> {job?.status === "running" ? "Planning…" : plan.shots.length ? "Plan the shots again" : "Plan shots with AI"}</button>
        {plan.shots.length > 0 && <button className="btn" onClick={onNext}>Open the {plan.shots.length} shots →</button>}
        {plan.script.trim().length < 20 && <span className="muted small">Write at least a few sentences.</span>}
      </div>
      {job && <JobProgress job={job} />}
    </>
  );
}

/** A small live preview of a theme (sample scene: Earth + a title). */
function ThemePreview({ theme }: { theme: Theme }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const rt = useRef<DocRuntime | null>(null);
  const doc = useMemo(() => {
    const s = SCENE_TEMPLATES.blank!.build("Theme preview");
    s.objects = [makeObject("earth", "Earth", { id: "p-earth" }), makeObject("text", "Title", { id: "p-title", space: "screen", params: { ...defaultParams("text"), text: theme.name }, transform: { position: [0, -380, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } })];
    s.camera.position = [0, 0.4, 4.2];
    return applyTheme(s, theme);
  }, [theme]);
  useEffect(() => {
    if (!canvas.current || !stage.current) return;
    const r = createDocRuntime({ canvas: canvas.current, width: 480, height: 270, quality: "preview" }, doc);
    rt.current = r;
    const ro = new ResizeObserver(() => { const w = stage.current!.clientWidth; r.resize(Math.max(16, w), Math.max(16, Math.round(w * 9 / 16))); });
    ro.observe(stage.current);
    let raf = 0; const t0 = performance.now();
    const loop = () => { r.renderAt(((performance.now() - t0) / 1000) % 8); raf = requestAnimationFrame(loop); };
    loop();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); r.dispose(); rt.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { rt.current?.setDoc(doc); }, [doc]);
  return <div className="theme-preview" ref={stage}><canvas ref={canvas} className="fill-canvas" /></div>;
}

function ThemeStep({ theme, setTheme, plan, setPlan }: { theme: Theme; setTheme: (t: Theme, apply?: boolean) => void; plan: Plan; setPlan: (p: Plan) => void }) {
  const dialog = useDialog();
  const set = (patch: Partial<Theme>) => setTheme({ ...theme, ...patch });
  const color = (k: keyof Theme["palette"], label: string) => (
    <label className="theme-color"><input type="color" value={theme.palette[k]} onChange={(e) => set({ palette: { ...theme.palette, [k]: e.target.value } })} /><span>{label}</span></label>
  );
  return (
    <>
      <Head icon={Palette} title="Theme" sub="One look for the whole video: background, titles, lighting and camera style." />
      <div className="theme-cards">
        {BUILTIN_THEMES.map((t) => (
          <button key={t.id} className={`theme-card ${theme.id === t.id ? "on" : ""}`} onClick={() => { setTheme(structuredClone(t)); setPlan({ ...plan, themeId: t.id }); }}>
            <span className="theme-swatches">{Object.values(t.palette).map((c) => <i key={c} style={{ background: c }} />)}</span>
            <b>{t.name}</b><small>{t.description}</small>
          </button>
        ))}
      </div>
      <div className="theme-editor">
        <Card title="Edit the theme" sub="Changes show in the preview right away.">
          <Field label="Colours"><div className="theme-colors">{color("background", "Background")}{color("accent", "Accent")}{color("text", "Text")}{color("secondary", "Secondary")}</div></Field>
          <Field label="Background">
            <div className="segmented">{(["starfield", "nebula", "solid"] as const).map((b) => <button key={b} className={theme.background === b ? "on" : ""} onClick={() => set({ background: b })}>{b === "starfield" ? "Stars" : b === "nebula" ? "Nebula" : "Flat"}</button>)}</div>
          </Field>
          <Field label="Titles">
            <div className="st-pair"><input className="input" type="number" min={16} max={240} value={theme.title.size} onChange={(e) => set({ title: { ...theme.title, size: Number(e.target.value) || 72 } })} /><span>px</span>
              <label className="check"><input type="checkbox" checked={theme.title.bold} onChange={(e) => set({ title: { ...theme.title, bold: e.target.checked } })} /> Bold</label>
              <input className="input" type="number" min={0} max={5} step={0.1} value={theme.title.fadeIn} onChange={(e) => set({ title: { ...theme.title, fadeIn: Number(e.target.value) || 0 } })} /><span>s fade-in</span></div>
          </Field>
          <Field label="Lighting">
            <div className="st-pair"><label className="theme-color"><input type="color" value={theme.lighting.color} onChange={(e) => set({ lighting: { ...theme.lighting, color: e.target.value } })} /><span>Light</span></label>
              <input className="input" type="number" min={0} max={2} step={0.05} value={theme.lighting.ambient} onChange={(e) => set({ lighting: { ...theme.lighting, ambient: Number(e.target.value) || 0 } })} /><span>ambient</span></div>
          </Field>
          <Field label="Camera">
            <div className="st-pair">
              <select className="input" value={theme.camera.move} onChange={(e) => set({ camera: { ...theme.camera, move: e.target.value as Theme["camera"]["move"] } })}>
                {(["none", "dolly", "orbit", "pan", "crane", "zoom"] as const).map((m) => <option key={m} value={m}>{m === "none" ? "Still" : m[0]!.toUpperCase() + m.slice(1)}</option>)}
              </select>
              <input className="input" type="number" min={0} max={3} step={0.1} value={theme.camera.strength} onChange={(e) => set({ camera: { ...theme.camera, strength: Number(e.target.value) || 0 } })} /><span>strength</span></div>
          </Field>
          <div className="st-card-foot">
            <button className="btn" onClick={async () => { if (await dialog.confirm({ title: "Apply the theme to all scenes?", message: "Backgrounds, titles, lighting and camera moves of every scene are re-styled (locked layers stay). One undo step.", confirmText: "Apply" })) setTheme(theme, true); }}>
              <Sparkles size={13} /> Apply to all scenes</button>
          </div>
        </Card>
        <div className="theme-side"><ThemePreview theme={theme} /><div className="muted small">Preview: Earth with a title, using this theme.</div></div>
      </div>
    </>
  );
}

function ShotsStep({ plan, setPlan, theme, onBuild }: { plan: Plan; setPlan: (p: Plan) => void; theme: Theme; onBuild: () => void }) {
  const toast = useToast();
  const [dry, setDry] = useState<DryRun | null>(null);
  const [busy, setBusy] = useState(false);
  const setShot = (i: number, patch: Partial<Shot>) => setPlan({ ...plan, shots: plan.shots.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const runDry = async () => { setBusy(true); try { setDry(await api.aiDryRun({ plan, theme })); } catch (e) { toast.show((e as Error).message, "error"); } setBusy(false); };
  useEffect(() => { if (plan.shots.length) void runDry(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const total = plan.shots.reduce((a, s) => a + s.seconds, 0);
  const overBudget = !!(dry && plan.budgetUsd !== null && dry.estimate.usd > plan.budgetUsd);
  if (!plan.shots.length) return (<><Head icon={ListChecks} title="Shots & dry run" sub="Plan the shots in step 1 first." /><Card><div className="st-empty">No shots yet.</div></Card></>);
  return (
    <>
      <Head icon={ListChecks} title="Shots & dry run" sub={`${plan.shots.length} shots · ${total.toFixed(1)} s. Edit anything, then check which assets would be used and what it costs.`} />
      <div className="shot-list">
        {plan.shots.map((s, i) => {
          const m = dry?.shots[i]?.matches ?? [];
          return (
            <div key={i} className="shot">
              <div className="shot-n">{i + 1}</div>
              <div className="shot-body">
                <div className="shot-row"><input className="input shot-title" value={s.title} onChange={(e) => setShot(i, { title: e.target.value })} />
                  <input className="input shot-sec" type="number" min={1} max={120} step={0.5} value={s.seconds} onChange={(e) => setShot(i, { seconds: Number(e.target.value) || 4 })} /><span className="muted small">s</span>
                  <button className="icon-btn" title="Remove this shot" onClick={() => setPlan({ ...plan, shots: plan.shots.filter((_, k) => k !== i) })}><Trash2 size={13} /></button></div>
                <div className="shot-grid">
                  <label>Title text<input className="input" value={s.titleText ?? ""} placeholder="none" onChange={(e) => setShot(i, { titleText: e.target.value || null })} /></label>
                  <label>Background<input className="input" value={s.background} onChange={(e) => setShot(i, { background: e.target.value })} /></label>
                  <label>Objects<input className="input" value={s.objects.join(", ")} placeholder="e.g. Earth, Moon" onChange={(e) => setShot(i, { objects: e.target.value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 4) })} /></label>
                  <label>Camera<input className="input" value={s.camera ?? ""} placeholder="still" onChange={(e) => setShot(i, { camera: e.target.value || null })} /></label>
                </div>
                {s.narration && <div className="shot-narration">“{s.narration}”</div>}
                {m.length > 0 && <div className="shot-matches">{m.map((x, k) => <span key={k} className={`match ${x.assetId ? "ok" : "missing"}`} title={x.why.join(" · ")}>{x.need} → {x.assetName ?? "missing"}</span>)}</div>}
              </div>
            </div>
          );
        })}
        <button className="btn" onClick={() => setPlan({ ...plan, shots: [...plan.shots, { title: "New shot", seconds: 6, narration: "", visual: "", background: "", objects: [], particles: null, camera: null, titleText: null }] })}><Plus size={13} /> Add a shot</button>
      </div>
      <Card title="Dry run" sub="Nothing is built or spent yet." actions={<button className="btn" disabled={busy} onClick={() => void runDry()}>{busy ? "Checking…" : "Check again"}</button>}>
        {dry ? (
          <div className="dry">
            <div className="dry-stats">
              <div><b>{dry.totalSeconds.toFixed(1)} s</b><span>video length</span></div>
              <div><b>{dry.missing.length}</b><span>missing assets</span></div>
              <div><b>{dry.estimate.calls}</b><span>AI calls</span></div>
              <div><b>{dry.estimate.free ? "Free" : `$${dry.estimate.usd.toFixed(4)}`}</b><span>estimated cost</span></div>
            </div>
            <p className="st-note">{dry.estimate.note}</p>
            <label className="check"><input type="checkbox" checked={plan.createMissing} onChange={(e) => setPlan({ ...plan, createMissing: e.target.checked })} /> Create missing assets with AI (they go to Asset Review; scenes use the theme until you approve them)</label>
            {overBudget && <div className="notice danger small"><TriangleAlert size={13} /> Over the AI budget (${plan.budgetUsd}). Turn off "create missing" or raise the budget.</div>}
          </div>
        ) : <div className="st-empty">{busy ? "Checking the library…" : "Not checked yet."}</div>}
      </Card>
      <div className="plan-actions"><button className="btn primary" disabled={overBudget} onClick={onBuild}><Hammer size={14} /> Build {plan.shots.length} scenes →</button></div>
    </>
  );
}

function BuildStep({ plan, theme, onOpenEditor }: { plan: Plan; theme: Theme; onOpenEditor: () => void }) {
  const ed = useEditor();
  const store = useProject();
  const ai = useAi();
  const toast = useToast();
  const [replace, setReplace] = useState(true);
  const [job, setJob] = useState<AgentJob | null>(null);
  const build = async () => {
    if (store.dirty) await store.save();
    const before = ed.project!;
    const done = await ai.runAgentLike(() => api.aiBuild({ plan, theme, state: before, replace, projectId: before.project.id }), setJob);
    if (done?.status === "done" && done.result?.state) {
      store.apply(() => done.result!.state!);
      toast.show(`${plan.shots.length} scenes are on the timeline (one undo step)`, "success");
    }
  };
  const total = plan.shots.reduce((a, s) => a + s.seconds, 0);
  return (
    <>
      <Head icon={Hammer} title="Build" sub="Every scene is made from the library with the theme, checked for errors and black frames, and placed on the timeline." />
      <Card title={`${plan.shots.length} scenes · ${total.toFixed(1)} s · theme "${theme.name}"`}>
        <Field label="Timeline">
          <div className="segmented">
            <button className={replace ? "on" : ""} onClick={() => setReplace(true)}>Replace all scenes</button>
            <button className={!replace ? "on" : ""} onClick={() => setReplace(false)}>Add after the current ones</button>
          </div>
        </Field>
        <div className="st-card-foot">
          <button className="btn primary" disabled={!plan.shots.length || job?.status === "running"} onClick={() => void build()}><Clapperboard size={14} /> {job?.status === "running" ? "Building…" : "Build the scenes"}</button>
        </div>
      </Card>
      {job && <JobProgress job={job} />}
      {job?.status === "done" && (
        <Card>
          {!!job.result?.actions.length && <ul className="ai-actions">{job.result.actions.map((a, i) => <li key={i}>{a}</li>)}</ul>}
          <div className="plan-actions"><CheckCircle2 size={16} className="ok-text" /><span>Done. Undo with Ctrl+Z if you don't like it.</span><button className="btn primary" onClick={onOpenEditor}>Open in the editor</button></div>
        </Card>
      )}
    </>
  );
}
