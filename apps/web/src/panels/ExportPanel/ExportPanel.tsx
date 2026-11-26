import { ENCODERS, FPS_OPTIONS, QUALITY_PRESETS, RESOLUTIONS, frameSize, type ExportJob, type ExportRequest } from "@pms/shared";
import { api } from "../../api/client";
import { formatDuration } from "../../lib/timecode";
import { Icon } from "../../ui/Icon";

export type ExportSettings = Omit<ExportRequest, "sceneId">;

const ENCODER_LABEL: Record<string, string> = { auto: "Auto (GPU if available)", nvenc: "NVIDIA NVENC (GPU)", cpu: "CPU (libx264)" };
const RES_LABEL: Record<string, string> = { "720p": "720p", "1080p": "1080p (Full HD)", "1440p": "1440p (2K)", "2160p": "2160p (4K)" };

export function ExportPanel(props: {
  settings: ExportSettings;
  onChange: (s: ExportSettings) => void;
  onExport: () => void;
  job: ExportJob | null;
  busy: boolean;
  error: string | null;
}) {
  const s = props.settings;
  const set = <K extends keyof ExportSettings>(k: K, v: ExportSettings[K]) => props.onChange({ ...s, [k]: v });
  const { width, height } = frameSize(s.resolution, s.aspect);
  const frames = Math.round(s.duration * s.fps);
  const job = props.job;
  const pct = job ? Math.round((job.frame / job.totalFrames) * 100) : 0;
  const elapsed = job ? (job.finishedAt ?? Date.now()) - job.startedAt : 0;
  const rate = job && elapsed > 0 ? job.frame / (elapsed / 1000) : 0;

  return (
    <aside className="panel" style={{ gridColumn: 2, gridRow: 1 }}>
      <div className="panel-header">Export</div>
      <div className="panel-body">
        <div className="form-row">
          <label>Aspect</label>
          <select className="field" value={s.aspect} disabled={props.busy} onChange={(e) => set("aspect", e.target.value as ExportSettings["aspect"])}>
            <option value="16:9">16:9 (YouTube)</option>
            <option value="9:16">9:16 (Shorts)</option>
            <option value="1:1">1:1 (Square)</option>
          </select>
        </div>
        <div className="form-row">
          <label>Resolution</label>
          <select className="field" value={s.resolution} disabled={props.busy} onChange={(e) => set("resolution", e.target.value as ExportSettings["resolution"])}>
            {Object.keys(RESOLUTIONS).map((r) => <option key={r} value={r}>{RES_LABEL[r]}</option>)}
          </select>
        </div>
        <div className="form-row">
          <label>Frame rate</label>
          <select className="field" value={s.fps} disabled={props.busy} onChange={(e) => set("fps", Number(e.target.value))}>
            {FPS_OPTIONS.map((f) => <option key={f} value={f}>{f} fps</option>)}
          </select>
        </div>
        <div className="form-row">
          <label>Duration</label>
          <input className="field mono" type="number" min={0.5} max={600} step={0.5} value={s.duration} disabled={props.busy}
            onChange={(e) => set("duration", Math.min(600, Math.max(0.5, Number(e.target.value) || 0.5)))} />
        </div>
        <div className="form-row">
          <label>Encoder</label>
          <select className="field" value={s.encoder} disabled={props.busy} onChange={(e) => set("encoder", e.target.value as ExportSettings["encoder"])}>
            {ENCODERS.map((x) => <option key={x} value={x}>{ENCODER_LABEL[x]}</option>)}
          </select>
        </div>
        <div className="form-row">
          <label>Quality</label>
          <select className="field" value={s.quality} disabled={props.busy} onChange={(e) => set("quality", e.target.value as ExportSettings["quality"])}>
            {QUALITY_PRESETS.map((q) => <option key={q} value={q}>{q[0]!.toUpperCase() + q.slice(1)}</option>)}
          </select>
        </div>
        <div className="form-row">
          <label>Seed</label>
          <input className="field mono" type="number" min={0} step={1} value={s.seed} disabled={props.busy}
            onChange={(e) => set("seed", Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        </div>
        <div className="hint mono" style={{ margin: "8px 0 12px" }}>
          {width}×{height} · {frames} frames · H.264 MP4
        </div>
        <button className="btn primary" style={{ width: "100%" }} disabled={props.busy} onClick={props.onExport}>
          {props.busy ? "Exporting…" : "Export video"}
        </button>

        {props.error && <div className="hint" style={{ color: "var(--danger)", marginTop: 10 }}>{props.error}</div>}

        {job && (
          <>
            <div className="section-title">Last export</div>
            <div className="progress"><div style={{ width: `${pct}%` }} /></div>
            <div className="hint mono" style={{ marginTop: 6 }}>
              {job.status === "done" ? "Done" : job.status === "error" ? "Failed" : job.status === "encoding" ? "Finishing encode…" : job.status === "queued" ? "Queued…" : `Rendering frame ${job.frame} / ${job.totalFrames}`}
              {" · "}{formatDuration(elapsed)}{rate > 0 && job.status !== "done" ? ` · ${rate.toFixed(1)} fps` : ""}
            </div>
            {job.status === "error" && <div className="hint" style={{ color: "var(--danger)", marginTop: 6, userSelect: "text" }}>{job.error}</div>}
            {job.status === "done" && job.outputPath && (
              <div style={{ marginTop: 8 }}>
                <div className="hint" style={{ wordBreak: "break-all", userSelect: "text" }}>{job.outputPath}</div>
                <div className="hint" style={{ marginTop: 4 }}>Encoder: {job.encoderUsed}</div>
                <button className="btn" style={{ marginTop: 8 }} onClick={() => void api.openFolder(job.outputPath!)}>
                  <Icon name="folder" size={14} /> Show in folder
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
