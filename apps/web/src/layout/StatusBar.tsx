import type { HealthStatus } from "@pms/shared";

export function StatusBar({ health, jobText }: { health?: HealthStatus; jobText: string }) {
  if (!health) return <footer className="statusbar">Connecting to server…</footer>;
  const db = health.database.status;
  return (
    <footer className="statusbar">
      <span>{jobText}</span>
      <span className="spacer" />
      <span><span className="dot ok" />Server</span>
      <span title={health.database.message}>
        <span className={`dot ${db === "connected" ? "ok" : db === "error" ? "err" : "warn"}`} />
        Database {db === "connected" ? "connected" : db === "not-configured" ? "not set up" : "error"}
      </span>
      <span>
        <span className={`dot ${health.ffmpeg.found ? "ok" : "err"}`} />
        FFmpeg {health.ffmpeg.version ?? "missing"}
        {health.ffmpeg.nvenc.length ? " · NVENC" : ""}
      </span>
      {health.gpu && (
        <span><span className="dot ok" />{health.gpu.name} · {Math.round(health.gpu.vramMb / 1024)} GB</span>
      )}
      <span className="mono">v{health.version}</span>
    </footer>
  );
}
