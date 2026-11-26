import { CheckCircle2, FolderOpen, TriangleAlert } from "lucide-react";
import { ENCODERS, FPS_OPTIONS, QUALITY_PRESETS, RESOLUTIONS, frameSize, type ExportRequest } from "@pms/shared";
import { api } from "../../api/client";
import { useEditor } from "../../editor/EditorContext";
import { formatDuration } from "../../lib/timecode";
import { Segmented } from "../../ui/Segmented";

export type ExportSettings = Omit<ExportRequest, "sceneId">;

const ENCODER_LABEL: Record<string, string> = { auto: "Auto (GPU if available)", nvenc: "NVIDIA NVENC (GPU)", cpu: "CPU · libx264" };
const RES_LABEL: Record<string, string> = { "720p": "720p HD", "1080p": "1080p Full HD", "1440p": "1440p 2K", "2160p": "2160p 4K" };
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Export panel: format, encoding, clip settings, and the last export job. */
export function ExportPanel() {
  const ed = useEditor();
  const s = ed.settings;
  const { job, busy, error } = ed.exp;
  const set = <K extends keyof ExportSettings>(k: K, v: ExportSettings[K]) => ed.setSettings({ ...s, [k]: v });
  const { width, height } = frameSize(s.resolution, s.aspect);
  const frames = Math.round(s.duration * s.fps);
  const pct = job ? Math.round((job.frame / job.totalFrames) * 100) : 0;
  const elapsed = job ? (job.finishedAt ?? Date.now()) - job.startedAt : 0;
  const rate = job && elapsed > 0 ? job.frame / (elapsed / 1000) : 0;

  return (
    <div className="panel-scroll">
      <div className="group">
        <div className="group-title">Format</div>
        <div className="field-row">
          <label>Aspect</label>
          <Segmented value={s.aspect} disabled={busy} onChange={(v) => set("aspect", v)}
            options={[{ value: "16:9", label: "16:9" }, { value: "9:16", label: "9:16" }, { value: "1:1", label: "1:1" }]} />
        </div>
        <div className="field-row">
          <label>Resolution</label>
          <select className="input" value={s.resolution} disabled={busy} onChange={(e) => set("resolution", e.target.value as ExportSettings["resolution"])}>
            {Object.keys(RESOLUTIONS).map((r) => <option key={r} value={r}>{RES_LABEL[r]}</option>)}
          </select>
        </div>
        <div className="field-row">
          <label>Frame rate</label>
          <Segmented value={String(s.fps)} disabled={busy} onChange={(v) => set("fps", Number(v))}
            options={FPS_OPTIONS.map((f) => ({ value: String(f), label: String(f) }))} />
        </div>
      </div>

      <div className="group">
        <div className="group-title">Encoding</div>
        <div className="field-row">
          <label>Encoder</label>
          <select className="input" value={s.encoder} disabled={busy} onChange={(e) => set("encoder", e.target.value as ExportSettings["encoder"])}>
            {ENCODERS.map((x) => <option key={x} value={x}>{ENCODER_LABEL[x]}</option>)}
          </select>
        </div>
        <div className="field-row">
          <label>Quality</label>
          <Segmented value={s.quality} disabled={busy} onChange={(v) => set("quality", v)}
            options={QUALITY_PRESETS.map((q) => ({ value: q, label: cap(q) }))} />
        </div>
      </div>

      <div className="group">
        <div className="group-title">Clip</div>
        <div className="field-row">
          <label>Duration</label>
          <div className="input-suffix">
            <input className="input mono" type="number" min={0.5} max={600} step={0.5} value={s.duration} disabled={busy}
              onChange={(e) => set("duration", Math.min(600, Math.max(0.5, Number(e.target.value) || 0.5)))} />
            <span>sec</span>
          </div>
        </div>
        <div className="field-row">
          <label>Seed</label>
          <input className="input mono" type="number" min={0} step={1} value={s.seed} disabled={busy}
            onChange={(e) => set("seed", Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        </div>
      </div>

      <div className="export-summary">
        <div className="mono">{width} × {height}</div>
        <div className="muted">{frames} frames · H.264 · MP4</div>
      </div>
      <button className="btn primary block" disabled={busy} onClick={ed.startExport}>
        {busy ? `Exporting… ${pct}%` : "Export video"}
      </button>
      {error && <div className="notice danger"><TriangleAlert size={14} />{error}</div>}

      {job && (
        <div className="group">
          <div className="group-title">Last export</div>
          <div className="progress"><div style={{ width: `${pct}%` }} /></div>
          <div className="muted mono small" style={{ marginTop: 6 }}>
            {job.status === "done" ? "Done" : job.status === "error" ? "Failed" : job.status === "encoding" ? "Finishing encode…"
              : job.status === "queued" ? "Queued…" : `Frame ${job.frame} / ${job.totalFrames}`}
            {" · "}{formatDuration(elapsed)}{rate > 0 && job.status !== "done" ? ` · ${rate.toFixed(1)} fps` : ""}
          </div>
          {job.status === "error" && <div className="notice danger selectable">{job.error}</div>}
          {job.status === "done" && job.outputPath && (
            <div className="result-card">
              <div className="result-head"><CheckCircle2 size={14} /> {job.outputPath.split(/[\\/]/).pop()}</div>
              <div className="muted small">Encoder: {job.encoderUsed}</div>
              <button className="btn" onClick={() => void api.openFolder(job.outputPath!)}>
                <FolderOpen size={14} strokeWidth={1.75} /> Show in folder
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
