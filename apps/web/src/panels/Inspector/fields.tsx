import { useEffect, useState } from "react";
import { Diamond } from "lucide-react";
import type { ParamDef, ParamValue, Params, Vec3 } from "@pms/shared";
import { ScrubInput } from "../../ui/ScrubInput";

const RAD = 180 / Math.PI;

/** Keyframe diamond: filled = key at this time, outlined accent = animated, grey = not animated. */
export function KeyButton({ state, onClick, title }: { state: "none" | "animated" | "key"; onClick: () => void; title?: string }) {
  return (
    <button className={`key-btn ${state}`} onClick={onClick}
      title={title ?? (state === "key" ? "Remove keyframe at playhead" : "Add keyframe at playhead")}>
      <Diamond size={11} strokeWidth={2} fill={state === "key" ? "currentColor" : "none"} />
    </button>
  );
}

/** X/Y/Z row (or a subset via `axes`, e.g. 2D layers use X/Y). `degrees` shows radians as degrees. */
export function Vec3Row(props: {
  label: string; value: Vec3; onChange: (v: Vec3) => void; step?: number; degrees?: boolean; axes?: number[]; precision?: number;
  keyState?: "none" | "animated" | "key"; onKey?: () => void;
}) {
  const conv = props.degrees ? RAD : 1;
  const axes = props.axes ?? [0, 1, 2];
  const set = (i: number, n: number) => {
    const v = [...props.value] as Vec3;
    v[i] = n / conv;
    props.onChange(v);
  };
  return (
    <div className="vec-row">
      <label>{props.label}</label>
      <div className="vec-inputs" style={{ gridTemplateColumns: `repeat(${axes.length}, minmax(0, 1fr))` }}>
        {axes.map((i) => {
          const axis = (["X", "Y", "Z"] as const)[i]!;
          return (
            <ScrubInput key={axis} prefix={axes.length === 1 && props.degrees ? "∠" : axis} className={`axis-${axis.toLowerCase()}`} value={props.value[i]! * conv}
              step={props.degrees ? 0.5 : props.step ?? 0.01} precision={props.precision ?? (props.degrees ? 1 : 2)} onChange={(n) => set(i, n)} />
          );
        })}
      </div>
      {props.onKey ? <KeyButton state={props.keyState ?? "none"} onClick={props.onKey} /> : <span className="key-spacer" />}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button role="switch" aria-checked={checked} className={`toggle ${checked ? "on" : ""}`} onClick={() => onChange(!checked)} title={label}>
      <span />
    </button>
  );
}

/** Text field that commits on Enter or blur. */
export function TextField({ value, onCommit, placeholder }: { value: string; onCommit: (v: string) => void; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input className="input" value={v} placeholder={placeholder} maxLength={80} onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() && v !== value && onCommit(v.trim())}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setV(value); e.stopPropagation(); }} />
  );
}

/** Multi-line text (2D text content): commits on blur or Ctrl+Enter. */
export function TextArea({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <textarea className="input textarea" value={v} rows={2} maxLength={2000} onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v)}
      onKeyDown={(e) => { if (e.key === "Enter" && e.ctrlKey) (e.target as HTMLTextAreaElement).blur(); if (e.key === "Escape") setV(value); e.stopPropagation(); }} />
  );
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="field-row"><label>{label}</label>{children}</div>;
}

/** Editor for an asset's parameters (from its definition in packages/shared). */
export function ParamsEditor({ defs, values, onChange }: { defs: ParamDef[]; values: Params; onChange: (key: string, v: ParamValue) => void }) {
  return (
    <>
      {defs.map((d) => {
        const v = values[d.key] ?? d.default;
        return (
          <Row key={d.key} label={d.label}>
            {d.type === "number" && (
              <ScrubInput value={Number(v)} min={d.min} max={d.max} step={d.step} precision={d.step >= 1 ? 0 : d.step >= 0.1 ? 1 : 2}
                onChange={(n) => onChange(d.key, n)} />
            )}
            {d.type === "color" && (
              <div className="color-field">
                <input type="color" value={String(v)} onChange={(e) => onChange(d.key, e.target.value)} />
                <span className="mono">{String(v)}</span>
              </div>
            )}
            {d.type === "boolean" && <Toggle checked={Boolean(v)} onChange={(b) => onChange(d.key, b)} label={d.label} />}
            {d.type === "text" && <TextArea value={String(v)} onCommit={(t) => onChange(d.key, t)} />}
            {d.type === "select" && (
              <select className="input" value={String(v)} onChange={(e) => onChange(d.key, e.target.value)}>
                {d.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            )}
          </Row>
        );
      })}
    </>
  );
}
