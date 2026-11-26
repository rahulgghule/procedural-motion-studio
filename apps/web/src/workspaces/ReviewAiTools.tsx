import { useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, Code2, GitCompare, Loader2, Sparkles, Wand2, X, XCircle } from "lucide-react";
import { getAssetDef, type AgentJob, type LibraryAsset, type SimilarRef } from "@pms/shared";
import { api } from "../api/client";
import { useAi } from "../ai/AiContext";
import { useLibrary } from "../library/LibraryContext";
import { AssetPreview } from "../panels/AssetPreview/AssetPreviewPanel";
import { CodeView } from "../panels/Code/CodePanel";
import { AssetThumb } from "../panels/Library/AssetsPanel";
import { useDialog } from "../ui/Dialog";

/** v0.5 AI tools in Asset Review: create with AI, job progress, Instruct AI, code view, similar assets + compare. */

export function JobProgress({ job }: { job: AgentJob }) {
  const secs = Math.round(((job.finishedAt ?? Date.now()) - job.startedAt) / 1000);
  return (
    <div className={`job-card ${job.status}`}>
      <div className="job-head">
        {job.status === "running" ? <Loader2 size={14} className="spin" /> : job.status === "done" ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
        <b>{job.status === "running" ? "Working…" : job.status === "done" ? "Ready for review" : job.status === "stopped" ? "Paused" : "Failed"}</b>
        <span className="muted small">{secs} s</span>
      </div>
      <ol className="job-steps">
        {job.steps.map((s, i) => (
          <li key={i} className={s.state}>
            {s.state === "running" ? <Loader2 size={12} className="spin" /> : s.state === "done" ? <Check size={12} /> : <X size={12} />}
            <span>{s.label}{s.detail && <em>{s.detail}</em>}</span>
          </li>
        ))}
      </ol>
      {job.error && <div className="notice danger small">{job.error}</div>}
      {job.stop && job.status === "stopped" && <div className="muted small">{job.stop.message}</div>}
      {!!job.warnings?.length && <div className="notice small">{job.warnings.join(" · ")}</div>}
    </div>
  );
}

const EXAMPLES = ["A purple nebula background with slow drifting clouds", "Glowing orbit rings around a point, cyan", "Floating golden dust particles", "A low-poly crystal that slowly rotates"];

/** "Create with AI": describe an asset; Master refines, Claude writes the code, it is tested and lands in the review queue. */
export function CreateWithAi({ onCreated }: { onCreated: (a: LibraryAsset) => void }) {
  const ai = useAi();
  const library = useLibrary();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [job, setJob] = useState<AgentJob | null>(null);
  const busy = job?.status === "running";
  const go = async () => {
    if (text.trim().length < 3) return;
    const out = await ai.runAssetJob({ request: text.trim() }, setJob);
    if (out?.status === "done" && out.asset) { await library.refresh(); onCreated(out.asset); }
  };
  return (
    <>
      <button className="btn primary block" onClick={() => setOpen((o) => !o)}><Sparkles size={13} /> Create with AI</button>
      {open && (
        <div className="ai-create">
          <textarea className="input textarea" rows={3} maxLength={4000} placeholder="Describe the asset: what it looks like and how it moves…" value={text}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void go(); }} disabled={busy} />
          <div className="chip-row">{EXAMPLES.map((x) => <button key={x} className="chip-btn" disabled={busy} onClick={() => setText(x)}>{x}</button>)}</div>
          <div className="btn-row">
            <button className="btn primary" disabled={busy || text.trim().length < 3} onClick={() => void go()}><Wand2 size={13} /> {busy ? "Creating…" : "Create"}</button>
            <span className="muted small">Uses the Master model to plan and the Creative model (Claude) to write code. Usage is logged.</span>
          </div>
          {job && <JobProgress job={job} />}
        </div>
      )}
    </>
  );
}

/** Instruct AI: change an AI-made code asset in words; the result is a new version in the review queue. */
export function InstructAi({ a, onCreated }: { a: LibraryAsset; onCreated: (n: LibraryAsset) => void }) {
  const ai = useAi();
  const library = useLibrary();
  const [text, setText] = useState("");
  const [job, setJob] = useState<AgentJob | null>(null);
  const busy = job?.status === "running";
  const go = async () => {
    const out = await ai.runAssetJob({ request: text.trim(), baseAssetId: a.id }, setJob);
    if (out?.status === "done" && out.asset) { setText(""); await library.refresh(); onCreated(out.asset); }
  };
  return (
    <div className="group">
      <div className="group-title">Instruct AI</div>
      <textarea className="input textarea" rows={2} maxLength={4000} placeholder="e.g. make the clouds denser and add a pink tint" value={text} disabled={busy}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim().length >= 3) void go(); }} />
      <div className="btn-row"><button className="btn" disabled={busy || text.trim().length < 3} onClick={() => void go()}><Wand2 size={13} /> {busy ? "Working…" : "Send to Claude"}</button></div>
      <div className="empty-hint">The change arrives as a new version in the review queue; this one stays as it is. The instruction is kept as training data.</div>
      {job && <JobProgress job={job} />}
    </div>
  );
}

export function useAssetCode(id: string | null, enabled: boolean) {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    setCode(null);
    if (!id || !enabled) return;
    let alive = true;
    api.libraryCode(id).then((c) => { if (alive) setCode(c.code); }).catch(() => undefined);
    return () => { alive = false; };
  }, [id, enabled]);
  return code;
}

export function CodeCard({ a }: { a: LibraryAsset }) {
  const [open, setOpen] = useState(false);
  const code = useAssetCode(a.id, open);
  const library = useLibrary();
  const err = library.codeErrors[a.id];
  return (
    <div className="review-params">
      <button className="code-toggle" onClick={() => setOpen((o) => !o)}><Code2 size={13} /> {open ? "Hide" : "Show"} the asset's code</button>
      {err && <div className="notice danger small">Code problem: {err}</div>}
      {open && <div className="code-scroll review-code">{code ? <CodeView code={code} /> : <div className="empty-hint">Loading…</div>}</div>}
    </div>
  );
}

const pct = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);

/** Closest library assets from the similarity check, with a side-by-side compare. */
export function SimilarList({ a, onDecide }: { a: LibraryAsset; onDecide: (d: { action: "approve" | "reject"; as: "new" | "version" | "variant"; parentId?: string; reason?: string }) => void }) {
  const library = useLibrary();
  const [cmp, setCmp] = useState<SimilarRef | null>(null);
  if (!a.similar?.length) return null;
  return (
    <div className="group">
      <div className="group-title">Similar in the library</div>
      {a.similar.map((s) => {
        const o = library.get(s.id);
        if (!o) return null;
        return (
          <div key={s.id} className="similar-row">
            <AssetThumb a={o} />
            <div className="similar-text">
              <div className="asset-name">{o.name}</div>
              <div className="muted small">{Math.round(s.score * 100)}% similar · text {pct(s.text)} · look {pct(s.visual)} · params {pct(s.params)}{o.hasCode ? ` · code ${pct(s.code)}` : ""}</div>
            </div>
            <button className="btn small-btn" onClick={() => setCmp(s)}><GitCompare size={12} /> Compare</button>
          </div>
        );
      })}
      {cmp && library.get(cmp.id) && <CompareDialog a={a} b={library.get(cmp.id)!} sim={cmp} onClose={() => setCmp(null)} onDecide={(d) => { setCmp(null); onDecide(d); }} />}
    </div>
  );
}

function lineDiff(a: string, b: string): { kind: "same" | "add" | "del"; text: string }[] {
  const A = a.split("\n"), B = b.split("\n");
  if (A.length * B.length > 4_000_000) return [{ kind: "same", text: "(too long to compare line by line)" }];
  const L = Array.from({ length: A.length + 1 }, () => new Int32Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i]![j] = A[i] === B[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const out: { kind: "same" | "add" | "del"; text: string }[] = [];
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { out.push({ kind: "same", text: A[i]! }); i++; j++; }
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) out.push({ kind: "del", text: A[i++]! });
    else out.push({ kind: "add", text: B[j++]! });
  }
  while (i < A.length) out.push({ kind: "del", text: A[i++]! });
  while (j < B.length) out.push({ kind: "add", text: B[j++]! });
  return out;
}

function CompareDialog({ a, b, sim, onClose, onDecide }: { a: LibraryAsset; b: LibraryAsset; sim: SimilarRef; onClose: () => void;
  onDecide: (d: { action: "approve" | "reject"; as: "new" | "version" | "variant"; parentId?: string; reason?: string }) => void }) {
  const dialog = useDialog();
  const codeA = useAssetCode(a.id, !!a.hasCode);
  const codeB = useAssetCode(b.id, !!b.hasCode);
  const keysA = (getAssetDef(a.base)?.params ?? []).map((p) => p.key), keysB = (getAssetDef(b.base)?.params ?? []).map((p) => p.key);
  const diff = useMemo(() => (codeA && codeB ? lineDiff(codeB, codeA) : null), [codeA, codeB]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog compare-dialog" role="dialog" aria-modal="true" aria-label="Compare assets">
        <div className="dialog-head"><span>Compare · {Math.round(sim.score * 100)}% similar</span><button className="icon-btn" aria-label="Close" onClick={onClose}><X size={14} /></button></div>
        <div className="dialog-body">
          <div className="compare-grid">
            {[{ x: a, label: "New (in review)", keys: keysA }, { x: b, label: "Already in the library", keys: keysB }].map(({ x, label, keys }) => (
              <div key={x.id} className="compare-col">
                <div className="muted small">{label}</div>
                <div className="asset-name">{x.name} <span className="muted small">v{x.version} · {x.status}{x.rating ? ` · ★ ${x.rating}` : ""}</span></div>
                <AssetPreview assetId={x.id} className="compare-preview" />
                <div className="small">{x.description}</div>
                <div className="chip-row">{keys.map((k) => <span key={k} className={`tag ${(x === a ? keysB : keysA).includes(k) ? "" : "tag-diff"}`}>{k}</span>)}</div>
              </div>
            ))}
          </div>
          <div className="muted small">Scores: text {pct(sim.text)} · look {pct(sim.visual)} · params {pct(sim.params)} · code {a.hasCode && b.hasCode ? pct(sim.code) : "– (built-in)"}. Highlighted params exist on one side only.</div>
          {diff && (
            <details className="compare-diff"><summary>Code differences (library → new)</summary>
              <pre className="code-view">{diff.map((l, i) => <div key={i} className={`diff-${l.kind}`}>{l.kind === "add" ? "+ " : l.kind === "del" ? "- " : "  "}{l.text}</div>)}</pre>
            </details>
          )}
          <div className="dialog-actions compare-actions">
            <button className="btn" onClick={async () => onDecide({ action: "reject", as: "new", reason: `Duplicate of ${b.name} (${b.id}); kept the old one` })}>Keep the old one</button>
            <button className="btn" onClick={() => onDecide({ action: "approve", as: "version", parentId: b.id })}>Replace: new version of {b.name}</button>
            <button className="btn" onClick={() => onDecide({ action: "approve", as: "variant", parentId: b.id })}>Keep both as variants</button>
            <button className="btn danger" onClick={async () => {
              const r = await dialog.prompt({ title: "Reject duplicate", label: "Why? (saved as training data)", initial: `Duplicate of ${b.name}`, confirmText: "Reject" });
              if (r?.trim()) onDecide({ action: "reject", as: "new", reason: r.trim() });
            }}>Reject duplicate</button>
          </div>
        </div>
      </div>
    </div>
  );
}
