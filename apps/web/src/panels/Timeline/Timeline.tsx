import { useEffect, useRef, useState } from "react";
import { Clapperboard, Music, Sparkles } from "lucide-react";
import { useEditor } from "../../editor/EditorContext";
import { timecode } from "../../lib/timecode";

/** Timeline panel: ruler, scene clip, FX/audio tracks, red playhead, drag to scrub (snaps to frames). */
export function Timeline() {
  const ed = useEditor();
  const { time, settings } = ed;
  const duration = settings.duration;
  const areaRef = useRef<HTMLDivElement>(null);
  const pct = (t: number) => `${(t / duration) * 100}%`;

  const seekFromEvent = (e: React.PointerEvent) => {
    const el = areaRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = Math.min(Math.max(0, e.clientX - r.left), r.width);
    ed.seek(Math.round(((x / r.width) * duration) * settings.fps) / settings.fps);
  };

  // Ruler density adapts to the panel width so labels never collide.
  const [areaW, setAreaW] = useState(800);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAreaW(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pxPerSec = areaW / duration;
  const major = [1, 2, 5, 10, 15, 30, 60, 120].find((s) => s * pxPerSec >= 52) ?? 300;
  const sub = major * pxPerSec >= 120 ? 4 : major * pxPerSec >= 60 ? 2 : 1;
  const ticks: { t: number; major: boolean }[] = [];
  for (let i = 0; i * (major / sub) <= duration + 1e-6; i++) ticks.push({ t: i * (major / sub), major: i % sub === 0 });

  const tracks = [
    { id: "fx", label: "FX", icon: Sparkles, color: "var(--clip-fx)" },
    { id: "v1", label: "Scenes", icon: Clapperboard, color: "var(--clip-scene-a)" },
    { id: "a1", label: "Audio", icon: Music, color: "var(--clip-voice)" },
  ];

  return (
    <div className="tl">
      <div className="tl-toolbar">
        <span className="timecode mono">{timecode(time, settings.fps)}</span>
        <span className="muted mono tl-total">/ {timecode(duration, settings.fps)}</span>
        <div className="spacer" />
        <span className="muted tl-fps">{settings.fps} fps</span>
      </div>
      <div className="tl-grid">
        <div className="tl-heads">
          <div className="tl-head ruler" />
          {tracks.map((t) => (
            <div key={t.id} className="tl-head" style={{ boxShadow: `inset 2px 0 0 ${t.color}` }} title={t.label}>
              <t.icon size={13} strokeWidth={1.75} />
              <span className="tl-head-label">{t.label}</span>
            </div>
          ))}
        </div>
        <div
          className="tl-area"
          ref={areaRef}
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            seekFromEvent(e);
          }}
          onPointerMove={(e) => e.buttons === 1 && seekFromEvent(e)}
        >
          <div className="tl-ruler mono">
            {ticks.map((k) => (
              <div key={k.t} className={`tl-tick ${k.major ? "major" : ""}`} style={{ left: pct(k.t) }}>
                {k.major ? `${Math.round(k.t)}s` : ""}
              </div>
            ))}
          </div>
          <div className="tl-track"><div className="tl-empty">Effect tracks arrive in v0.2</div></div>
          <div className="tl-track">
            <div className="tl-clip selected" style={{ left: 0, width: "100%", background: "var(--clip-scene-a)" }}>
              <span className="tl-clip-name">scene 01</span> {ed.sceneName}
            </div>
          </div>
          <div className="tl-track"><div className="tl-empty">Audio import arrives in v0.2</div></div>
          <div className="tl-playhead" style={{ left: pct(time) }} />
        </div>
      </div>
    </div>
  );
}
