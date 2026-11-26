import { APP_VERSION, type HealthStatus } from "@pms/shared";
import { BrandLogo } from "../ui/Icon";

function Step({ label, state }: { label: string; state: "wait" | "ok" | "warn" | "err" }) {
  const text = { wait: "…", ok: "ready", warn: "not set up", err: "missing" }[state];
  return (
    <div className="splash-step">
      <span>{label}</span>
      <span>{state !== "wait" && <span className={`dot ${state === "ok" ? "ok" : state === "warn" ? "warn" : "err"}`} />}{text}</span>
    </div>
  );
}

export function Splash({ health, visible, error }: { health?: HealthStatus; visible: boolean; error?: string }) {
  type State = "wait" | "ok" | "warn" | "err";
  const s = (ok: boolean | undefined, warn = false): State => (health ? (ok ? "ok" : warn ? "warn" : "err") : "wait");
  return (
    <div className={`splash ${visible ? "" : "hide"}`}>
      <div className="splash-card">
        <BrandLogo className="splash-logo" />
        <h1 className="sr-only">Extral Studio</h1>
        <div className="hint mono" style={{ marginBottom: 16 }}>v{APP_VERSION} · procedural motion graphics</div>
        <Step label="Server" state={error ? "err" : s(true)} />
        <Step label="Database" state={s(health?.database.status === "connected", true)} />
        <Step label="FFmpeg" state={s(health?.ffmpeg.found)} />
        <Step label="GPU encoder (NVENC)" state={s((health?.ffmpeg.nvenc.length ?? 0) > 0, true)} />
        <Step label="Render browser" state={s(!!health?.browser)} />
        {error && <div className="hint" style={{ marginTop: 12, color: "var(--danger)" }}>{error}</div>}
      </div>
    </div>
  );
}
