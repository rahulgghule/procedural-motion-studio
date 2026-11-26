import { Palette } from "lucide-react";
import type { BgPref } from "./prefs";
import { Segmented } from "./Segmented";

/** "Scene / Flat" background switch with a colour picker for the flat colour. */
export function BgControl({ value, onChange, sceneLabel = "Scene" }: { value: BgPref; onChange: (p: Partial<BgPref>) => void; sceneLabel?: string }) {
  return (
    <div className="bg-control" title="Preview background (display only, not exported)">
      <Palette size={13} className="muted" />
      <Segmented value={value.mode} onChange={(mode) => onChange({ mode })}
        options={[{ value: "scene", label: sceneLabel }, { value: "flat", label: "Flat" }]} />
      <label className={`swatch ${value.mode === "flat" ? "" : "faint"}`} title="Pick the flat background colour" style={{ background: value.color }}>
        <input type="color" value={value.color} onChange={(e) => onChange({ color: e.target.value, mode: "flat" })} />
      </label>
    </div>
  );
}
