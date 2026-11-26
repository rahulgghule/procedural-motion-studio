import { useEffect, useRef, useState } from "react";

/**
 * Numeric field like pro 3D tools: drag left/right to change the value
 * (Shift = fine, Ctrl = coarse), click to type, Enter to commit, Esc to cancel.
 */
export function ScrubInput(props: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  precision?: number;
  min?: number;
  max?: number;
  prefix?: string;
  suffix?: string;
  title?: string;
  className?: string;
}) {
  const step = props.step ?? 0.01;
  const precision = props.precision ?? 2;
  const clamp = (v: number) => Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, v));
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; v: number; moved: boolean } | null>(null);

  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);

  const commit = () => {
    const v = Number(text.replace(",", "."));
    if (Number.isFinite(v)) props.onChange(clamp(v));
    setEditing(false);
  };

  if (editing) {
    return (
      <input ref={inputRef} className={`input scrub editing mono ${props.className ?? ""}`} value={text}
        onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); e.stopPropagation(); }} />
    );
  }
  return (
    <div
      className={`input scrub mono ${props.className ?? ""}`}
      title={props.title ?? "Drag to change · click to type"}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, v: props.value, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        if (!d.moved && Math.abs(dx) < 3) return;
        d.moved = true;
        const mult = e.shiftKey ? 0.1 : e.ctrlKey ? 10 : 1;
        props.onChange(clamp(Number((d.v + dx * step * mult).toFixed(precision + 1))));
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        if (d && !d.moved) { setText(props.value.toFixed(precision)); setEditing(true); }
      }}
    >
      {props.prefix && <span className="scrub-prefix">{props.prefix}</span>}
      <span className="scrub-value">{props.value.toFixed(precision)}</span>
      {props.suffix && <span className="scrub-suffix">{props.suffix}</span>}
    </div>
  );
}
