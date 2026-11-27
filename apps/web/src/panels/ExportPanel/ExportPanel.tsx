import { CheckCircle2, FolderOpen, FolderOutput, Music, TriangleAlert } from "lucide-react";
import { ENCODERS, FPS_OPTIONS, QUALITY_PRESETS, RESOLUTIONS, frameSize, type OutputSettings } from "@pms/shared";
import { api } from "../../api/client";
import { exportWindow, useEditor, type ExportRange } from "../../editor/EditorContext";
import { formatDuration } from "../../lib/timecode";
import { exportEta } from "../../lib/eta";
import { setOutput } from "../../project/ops";
import { useProject } from "../../project/ProjectContext";
import { Segmented } from "../../ui/Segmented";
import { useToast } from "../../ui/Toast";

const ENCODER_LABEL: Record<string, string> = { auto: "Auto (GPU if available)", nvenc: "NVIDIA NVENC (GPU)", cpu: "CPU · libx264" };
const RES_LABEL: Record<string, string> = { "720p": "720p HD", "1080p": "1080p Full HD", "1440p": "1440p 2K", "2160p": "2160p 4K" };
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Export panel: output format (saved in the project), encoding, range summary, last export job. */
export function ExportPanel() {
  const ed = useEditor();
  const store = useProject();
  const toast = useToast();
  const s = ed.project;
  const { job, busy, error } = ed.exp;
  if (!s) return <div className="panel-scroll" />;
  const out = s.project.output;
  const setOut = (patch: Partial<OutputSettings>) => store.apply((st) => setOutput(st, patch));
  const { width, height } = frameSize(out.resolution, out.aspect);
  const range = ed.exportOpts.range;
  const setRange = (patch: Partial<ExportRange>) => ed.setExportOpts({ ...ed.exportOpts, range: { ...range, ...patch } });
  const win = exportWindow(range, ed.layout.length);
  const span = win ? ed.layout[win.to]!.end - ed.layout[win.from]!.start : ed.total;
  const frames = Math.round(span * out.fps);
  const sceneOpts = ed.layout.map((sl, i) => <option key={sl.id} value={i}>{i + 1}. {s.scenes[sl.id]?.name ?? sl.id}</option>);
  const pct = job ? Math.round((job.frame / job.totalFrames) * 100) : 0;
  const elapsed = job ? (job.finishedAt ?? Date.now()) - job.startedAt : 0;
  const rate = job && elapsed > 0 ? job.frame / (elapsed / 1000) : 0;

  return (
    <div className="panel-scroll">
      <div className="group">
        <div className="group-title">Format</div>
        <div className="field-row">
          <label>Aspect</label>
          <Segmented value={out.aspect} disabled={busy} onChange={(v) => setOut({ aspect: v })}
            options={[{ value: "16:9", label: "16:9" }, { value: "9:16", label: "9:16" }, { value: "1:1", label: "1:1" }]} />
        </div>
        <div className="field-row">
          <label>Resolution</label>
          <select className="input" value={out.resolution} disabled={busy} onChange={(e) => setOut({ resolution: e.target.value as OutputSettings["resolution"] })}>
            {Object.keys(RESOLUTIONS).map((r) => <option key={r} value={r}>{RES_LABEL[r]}</option>)}
          </select>
        </div>
        <div className="field-row">
          <label>Frame rate</label>
          <Segmented value={String(out.fps)} disabled={busy} onChange={(v) => setOut({ fps: Number(v) })}
            options={FPS_OPTIONS.map((f) => ({ value: String(f), label: String(f) }))} />
        </div>
      </div>

      <div className="group">
        <div className="group-title">Encoding</div>
        <div className="field-row">
          <label>Encoder</label>
          <select className="input" value={ed.exportOpts.encoder} disabled={busy} onChange={(e) => ed.setExportOpts({ ...ed.exportOpts, encoder: e.target.value as typeof ed.exportOpts.encoder })}>
            {ENCODERS.map((x) => <option key={x} value={x}>{ENCODER_LABEL[x]}</option>)}
          </select>
        </div>
        <div className="field-row">
          <label>Codec</label>
          <Segmented value={ed.exportOpts.codec} disabled={busy} onChange={(v) => ed.setExportOpts({ ...ed.exportOpts, codec: v })}
            options={[{ value: "h264", label: "H.264" }, { value: "h265", label: "H.265" }]} />
        </div>
        <div className="field-row">
          <label>Rate</label>
          <Segmented value={ed.exportOpts.rateControl} disabled={busy} onChange={(v) => ed.setExportOpts({ ...ed.exportOpts, rateControl: v })}
            options={[{ value: "preset", label: "Preset" }, { value: "crf", label: "CRF" }, { value: "bitrate", label: "Bitrate" }]} />
        </div>
        {ed.exportOpts.rateControl === "preset" && (
          <div className="field-row">
            <label>Quality</label>
            <Segmented value={ed.exportOpts.quality} disabled={busy} onChange={(v) => ed.setExportOpts({ ...ed.exportOpts, quality: v })}
              options={QUALITY_PRESETS.map((q) => ({ value: q, label: cap(q) }))} />
          </div>
        )}
        {ed.exportOpts.rateControl === "crf" && (
          <div className="field-row" title="Lower = better quality and bigger file. 18–23 is typical.">
            <label>CRF / CQ</label>
            <input className="input" type="number" min={0} max={51} value={ed.exportOpts.crf} disabled={busy} onChange={(e) => ed.setExportOpts({ ...ed.exportOpts, crf: Math.max(0, Math.min(51, Number(e.target.value) || 20)) })} />
          </div>
        )}
        {ed.exportOpts.rateControl === "bitrate" && (
          <div className="field-row" title="Target video bitrate. 1080p: 8–16, 4K: 35–60.">
            <label>Mbit/s</label>
            <input className="input" type="number" min={0.5} max={200} step={0.5} value={ed.exportOpts.bitrateMbps} disabled={busy} onChange={(e) => ed.setExportOpts({ ...ed.exportOpts, bitrateMbps: Math.max(0.5, Math.min(200, Number(e.target.value) || 12)) })} />
          </div>
        )}
        <div className="field-row">
          <label>Audio</label>
          <div className="range-pick">
            <select className="input" value={ed.exportOpts.audioBitrate} disabled={busy} onChange={(e) => ed.setExportOpts({ ...ed.exportOpts, audioBitrate: Number(e.target.value) as 192 })}>
              {[96, 128, 192, 256, 320].map((b) => <option key={b} value={b}>{b} kbps</option>)}
            </select>
            <select className="input" value={ed.exportOpts.audioRate} disabled={busy} onChange={(e) => ed.setExportOpts({ ...ed.exportOpts, audioRate: Number(e.target.value) as 48000 })}>
              <option value={48000}>48 kHz</option><option value={44100}>44.1 kHz</option>
            </select>
          </div>
        </div>
      </div>

      <div className="group">
        <div className="group-title">Export location</div>
        <div className="export-loc">
          <span className={`mono small selectable ${out.exportDir ? "" : "muted"}`} title={out.exportDir}>{out.exportDir ?? "Not set: you'll be asked on the first export"}</span>
          <button className="btn small-btn" disabled={busy} onClick={() => void ed.actions.chooseExportFolder()}><FolderOutput size={12} /> {out.exportDir ? "Change…" : "Choose…"}</button>
        </div>
        <div className="empty-hint">Saved in this project. Each video is written here as a new MP4 (name, size, fps and time).</div>
      </div>

      <div className="group">
        <div className="group-title">Range</div>
        <div className="field-row">
          <label>Export</label>
          <Segmented value={range.mode} disabled={busy} onChange={(mode) => setRange({ mode })}
            options={[{ value: "all", label: "Whole video" }, { value: "one", label: "One scene" }, { value: "range", label: "Scenes" }]} />
        </div>
        {range.mode !== "all" && (
          <div className="field-row">
            <label>{range.mode === "one" ? "Scene" : "From"}</label>
            <div className="range-pick">
              <select className="input" value={win?.from ?? 0} disabled={busy} onChange={(e) => setRange({ from: Number(e.target.value), ...(range.mode === "range" && Number(e.target.value) > (win?.to ?? 0) ? { to: Number(e.target.value) } : {}) })}>{sceneOpts}</select>
              {range.mode === "range" && (<>
                <span className="muted">to</span>
                <select className="input" value={win?.to ?? 0} disabled={busy} onChange={(e) => setRange({ to: Number(e.target.value), ...(Number(e.target.value) < (win?.from ?? 0) ? { from: Number(e.target.value) } : {}) })}>{sceneOpts}</select>
              </>)}
            </div>
          </div>
        )}
        <div className="prop-row"><span className="muted">Exports</span><span className="mono">{win ? (win.from === win.to ? `Scene ${win.from + 1}` : `Scenes ${win.from + 1}–${win.to + 1}`) : `All ${ed.layout.length} scene${ed.layout.length === 1 ? "" : "s"}`} · {span.toFixed(2)} s</span></div>
        <div className="prop-row"><span className="muted">Audio</span><span className="mono">{s.project.audio.length ? <><Music size={11} /> {s.project.audio.length} clip{s.project.audio.length === 1 ? "" : "s"} mixed</> : "none"}</span></div>
      </div>

      <div className="export-summary">
        <div className="mono">{width} × {height}</div>
        <div className="muted">{frames} frames · {ed.exportOpts.codec === "h265" ? "H.265" : "H.264"}{s.project.audio.length ? " + AAC" : ""} · MP4</div>
      </div>
      <button className="btn primary block" disabled={busy || span <= 0} onClick={() => void ed.actions.exportVideo()}>
        {busy ? `Exporting… ${pct}%${exportEta(job) ? ` · ${exportEta(job)}` : ""}` : win ? (win.from === win.to ? `Export scene ${win.from + 1}` : `Export scenes ${win.from + 1}–${win.to + 1}`) : "Export video"}
      </button>
      {error && <div className="notice danger"><TriangleAlert size={14} />{error}</div>}

      {job && (
        <div className="group" style={{ marginTop: 14 }}>
          <div className="group-title">Last export</div>
          <div className="progress"><div style={{ width: `${pct}%` }} /></div>
          <div className="muted mono small" style={{ marginTop: 6 }}>
            {job.status === "done" ? "Done" : job.status === "error" ? "Failed" : job.status === "encoding" ? "Finishing encode…"
              : job.status === "queued" ? "Queued…" : `Frame ${job.frame} / ${job.totalFrames}`}
            {" · "}{formatDuration(elapsed)}{rate > 0 && job.status !== "done" ? ` · ${rate.toFixed(1)} fps` : ""}
            {busy && exportEta(job) ? <b className="eta">{` · ${exportEta(job)}`}</b> : null}
          </div>
          {job.status === "error" && <div className="notice danger selectable">{job.error}</div>}
          {job.status === "done" && job.outputPath && (
            <div className="result-card">
              <div className="result-head"><CheckCircle2 size={14} /> {job.outputPath.split(/[\\/]/).pop()}</div>
              <div className="mono small selectable export-path" title={job.outputPath}>{job.outputPath}</div>
              <div className="muted small">Encoder: {job.encoderUsed}</div>
              <button className="btn" onClick={() => void api.openFolder(job.outputPath!).catch((e: Error) => toast.show(`Could not open the folder: ${e.message}`, "error"))}><FolderOpen size={14} strokeWidth={1.75} /> Show in folder</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
