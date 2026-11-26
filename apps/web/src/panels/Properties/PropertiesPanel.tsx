import { frameSize } from "@pms/shared";
import { useEditor } from "../../editor/EditorContext";

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="prop-row"><span className="muted">{k}</span><span className="mono">{v}</span></div>
);

/** Properties panel (v0.1: scene and output info). Object transforms and keyframes arrive in v0.2. */
export function PropertiesPanel() {
  const ed = useEditor();
  const s = ed.settings;
  const { width, height } = frameSize(s.resolution, s.aspect);
  const h = ed.health;
  return (
    <div className="panel-scroll">
      <div className="group">
        <div className="group-title">Scene</div>
        <Row k="Name" v={ed.sceneName} />
        <Row k="ID" v={ed.sceneId} />
        <Row k="Duration" v={`${s.duration.toFixed(1)} s`} />
        <div className="field-row">
          <label>Seed</label>
          <input className="input mono" type="number" min={0} step={1} value={s.seed}
            onChange={(e) => ed.setSettings({ ...s, seed: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
        </div>
      </div>
      <div className="group">
        <div className="group-title">Output</div>
        <Row k="Frame" v={`${width} × ${height}`} />
        <Row k="Aspect" v={s.aspect} />
        <Row k="Frame rate" v={`${s.fps} fps`} />
        <Row k="Frames" v={String(Math.round(s.duration * s.fps))} />
      </div>
      <div className="group">
        <div className="group-title">System</div>
        <Row k="GPU" v={h?.gpu?.name ?? "—"} />
        <Row k="Encoder" v={h?.ffmpeg.nvenc.length ? "NVENC available" : "CPU only"} />
        <Row k="Database" v={h?.database.status ?? "—"} />
      </div>
      <div className="empty-hint">Object transforms, keyframes and effects arrive in v0.2.</div>
    </div>
  );
}
