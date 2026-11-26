import { Cpu, Database, Film, Server } from "lucide-react";
import type { HealthStatus } from "@pms/shared";

export function StatusBar({ health, jobText, panels, saveText, dirty }: {
  health?: HealthStatus; jobText: string; panels?: number; saveText?: string; dirty?: boolean;
}) {
  if (!health) return <footer className="statusbar">Connecting to server…</footer>;
  const db = health.database.status;
  const dbClass = db === "connected" ? "ok" : db === "error" ? "err" : "warn";
  return (
    <footer className="statusbar">
      <span className="status-item">{jobText}</span>
      {saveText && <span className="status-item"><span className={`dot ${dirty ? "warn" : "ok"}`} />{saveText}</span>}
      {panels !== undefined && <span className="status-item muted">{panels} / 6 panels</span>}
      <span className="spacer" />
      <span className="status-item"><Server size={12} /><span className="dot ok" />Server</span>
      <span className="status-item" title={health.database.message}>
        <Database size={12} /><span className={`dot ${dbClass}`} />
        {db === "connected" ? "Database" : db === "not-configured" ? "Database not set up" : "Database error"}
      </span>
      <span className="status-item">
        <Film size={12} /><span className={`dot ${health.ffmpeg.found ? "ok" : "err"}`} />
        FFmpeg {health.ffmpeg.version?.split("-")[0] ?? "missing"}{health.ffmpeg.nvenc.length ? " · NVENC" : ""}
      </span>
      {health.gpu && (
        <span className="status-item"><Cpu size={12} />{health.gpu.name.replace("NVIDIA GeForce ", "")} · {Math.round(health.gpu.vramMb / 1024)} GB</span>
      )}
      <span className="status-item mono muted">v{health.version}</span>
    </footer>
  );
}
