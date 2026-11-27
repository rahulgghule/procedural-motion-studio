import { useEffect, useState } from "react";
import { CheckCircle2, Clock, FolderOpen, Loader2, RotateCcw, Square, TriangleAlert, XCircle } from "lucide-react";
import type { ExportJob } from "@pms/shared";
import { api } from "../api/client";
import { useEditor } from "../editor/EditorContext";
import { exportEta } from "../lib/eta";
import { formatDuration } from "../lib/timecode";
import { ExportPanel } from "../panels/ExportPanel/ExportPanel";
import { useToast } from "../ui/Toast";

/**
 * Render workspace (v0.6): export settings on the left (format, codec, rate control, audio, range,
 * location) and the render queue on the right. Jobs are stored in the database, so the history
 * survives restarts; running jobs show progress and time left and can be cancelled.
 */
export function RenderPage() {
  const ed = useEditor();
  const toast = useToast();
  const [jobs, setJobs] = useState<ExportJob[]>([]);
  const [error, setError] = useState<string | null>(null);
  const active = jobs.some((j) => j.status === "queued" || j.status === "rendering" || j.status === "encoding") || ed.exp.busy;

  useEffect(() => {
    let alive = true;
    const load = () => api.renderJobs(50).then((j) => { if (alive) { setJobs(j); setError(null); } }).catch((e: Error) => alive && setError(e.message));
    void load();
    const t = window.setInterval(load, active ? 1000 : 5000);
    return () => { alive = false; window.clearInterval(t); };
  }, [active]);

  const rerun = async (j: ExportJob) => {
    try { await api.startExport(j.request); toast.show("Added to the render queue", "success"); setJobs(await api.renderJobs(50)); }
    catch (e) { toast.show((e as Error).message, "error"); }
  };
  const cancel = async (j: ExportJob) => { try { await api.cancelExport(j.id); setJobs(await api.renderJobs(50)); } catch (e) { toast.show((e as Error).message, "error"); } };
  const open = (p: string) => void api.openFolder(p).catch((e: Error) => toast.show(`Could not open the folder: ${e.message}`, "error"));

  return (
    <div className="render-page">
      <aside className="render-settings">
        <div className="render-title">Export settings</div>
        <ExportPanel />
      </aside>
      <main className="render-queue">
        <div className="render-title">Render queue <span className="muted small">{jobs.length ? `${jobs.length} job${jobs.length === 1 ? "" : "s"}` : ""}</span></div>
        {error && <div className="notice danger small">{error}</div>}
        {jobs.length === 0 && !error && <div className="st-empty">No exports yet. Set the format on the left and click Export video. Jobs run one at a time and stay listed here.</div>}
        <div className="queue-list">
          {jobs.map((j) => {
            const pct = j.totalFrames ? Math.round((j.frame / j.totalFrames) * 100) : 0;
            const running = j.status === "rendering" || j.status === "encoding";
            const elapsed = (j.finishedAt ?? Date.now()) - j.startedAt;
            const r = j.request;
            const Icon = j.status === "done" ? CheckCircle2 : j.status === "error" ? TriangleAlert : j.status === "cancelled" ? XCircle : running ? Loader2 : Clock;
            return (
              <div key={j.id} className={`queue-job ${j.status}`}>
                <Icon size={16} className={running ? "spin" : ""} />
                <div className="queue-main">
                  <div className="queue-name">{j.label || r.projectId || r.sceneId}</div>
                  <div className="queue-meta">
                    {r.resolution} · {r.aspect} · {r.fps} fps · {(r.codec ?? "h264").toUpperCase().replace("H", "H.")} · {r.rateControl === "crf" ? `CRF ${r.crf}` : r.rateControl === "bitrate" ? `${r.bitrateMbps} Mbit/s` : r.quality}
                    {j.encoderUsed ? ` · ${j.encoderUsed}` : ""} · {new Date(j.startedAt).toLocaleString()}
                  </div>
                  {(running || j.status === "queued") && (
                    <>
                      <div className="progress"><div style={{ width: `${pct}%` }} /></div>
                      <div className="queue-meta">{j.status === "queued" ? "Waiting for the job before it" : `${pct}% · frame ${j.frame}/${j.totalFrames} · ${formatDuration(elapsed)}`}{running && exportEta(j) ? ` · ${exportEta(j)}` : ""}</div>
                    </>
                  )}
                  {j.status === "done" && j.outputPath && <div className="queue-path mono selectable" title={j.outputPath}>{j.outputPath}</div>}
                  {j.status === "error" && <div className="queue-error selectable">{j.error}</div>}
                </div>
                <div className="queue-actions">
                  {(running || j.status === "queued") && <button className="btn small-btn" onClick={() => void cancel(j)}><Square size={11} /> Cancel</button>}
                  {j.status === "done" && j.outputPath && <button className="btn small-btn" onClick={() => open(j.outputPath!)}><FolderOpen size={12} /> Show</button>}
                  {!running && j.status !== "queued" && <button className="btn small-btn" title="Render again with the same settings (uses the current saved project)" onClick={() => void rerun(j)}><RotateCcw size={12} /> Again</button>}
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
