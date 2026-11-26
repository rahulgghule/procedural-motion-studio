import { useRef } from "react";
import { timecode } from "../../lib/timecode";

/** v0.1 timeline: ruler, one scene clip, empty FX/audio tracks, red playhead, drag to scrub. */
export function Timeline(props: {
  time: number;
  duration: number;
  fps: number;
  sceneName: string;
  onSeek: (t: number) => void;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const pct = (t: number) => `${(t / props.duration) * 100}%`;

  const seekFromEvent = (e: React.PointerEvent) => {
    const el = areaRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = Math.min(Math.max(0, e.clientX - r.left), r.width);
    const t = (x / r.width) * props.duration;
    props.onSeek(Math.round(t * props.fps) / props.fps); // snap to frames
  };

  const majorStep = props.duration > 30 ? 5 : 1;
  const ticks: { t: number; major: boolean }[] = [];
  for (let t = 0; t <= props.duration + 1e-6; t += majorStep / 2) {
    ticks.push({ t, major: Math.abs(t / majorStep - Math.round(t / majorStep)) < 1e-6 });
  }

  return (
    <section className="panel" style={{ gridColumn: "1 / 3", gridRow: 2 }}>
      <div className="panel-header">
        Timeline
        <span className="meta mono">{timecode(props.time, props.fps)} / {timecode(props.duration, props.fps)}</span>
      </div>
      <div className="tl">
        <div className="tl-heads">
          <div className="tl-head ruler" />
          <div className="tl-head">V2 FX</div>
          <div className="tl-head">V1 Scenes</div>
          <div className="tl-head">A1 Audio</div>
        </div>
        <div
          className="tl-area"
          ref={areaRef}
          onPointerDown={(e) => {
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            seekFromEvent(e);
          }}
          onPointerMove={(e) => e.buttons === 1 && seekFromEvent(e)}
        >
          <div className="tl-ruler mono">
            {ticks.map((k) => (
              <div key={k.t} className={`tl-tick ${k.major ? "" : "minor"}`} style={{ left: pct(k.t) }}>
                {k.major ? `${Math.round(k.t)}s` : ""}
              </div>
            ))}
          </div>
          <div className="tl-track"><div className="tl-empty">Effects tracks arrive in v0.2</div></div>
          <div className="tl-track">
            <div className="tl-clip selected" style={{ left: 0, width: "100%", background: "var(--clip-scene-a)" }}>
              scene 01 · {props.sceneName}
            </div>
          </div>
          <div className="tl-track"><div className="tl-empty">Audio import arrives in v0.2</div></div>
          <div className="tl-playhead" style={{ left: pct(props.time) }} />
        </div>
      </div>
    </section>
  );
}
