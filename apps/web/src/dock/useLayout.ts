import { useCallback, useEffect, useState } from "react";
import {
  closePanel, resizePair, setPanelType, splitPanel, toggleCollapse, validateLayout,
  type LayoutNode, type PanelType, type SplitDir,
} from "./layoutTree";
import { DEFAULT_PRESET, LAYOUT_PRESETS } from "./presets";
import { addSaved, loadSaved, removeSaved, storeSaved, type SavedLayout } from "./savedLayouts";

/** v3: the Studio default gained the Scene (layers) panel. */
const KEY = "pms.layout.edit.v3";
const buildDefault = () => LAYOUT_PRESETS[DEFAULT_PRESET]!.build();

function load(): LayoutNode {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? validateLayout(JSON.parse(raw)) : null;
    if (parsed) return parsed;
  } catch {
    /* storage unavailable: use the default */
  }
  return buildDefault();
}

/** Layout state for the Edit workspace, remembered per browser, plus named saved layouts. */
export function useLayout() {
  const [layout, setLayoutRaw] = useState<LayoutNode>(load);
  const [saved, setSaved] = useState<SavedLayout[]>(loadSaved);
  /** Panel shown alone (maximized), or null. Any structural layout change restores the normal view. */
  const [maximized, setMaximized] = useState<string | null>(null);
  const setLayout: typeof setLayoutRaw = (v) => { setMaximized(null); setLayoutRaw(v); };

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(layout));
    } catch {
      /* ignore */
    }
  }, [layout]);
  useEffect(() => storeSaved(saved), [saved]);

  return {
    layout,
    saved,
    maximized,
    toggleMaximize: useCallback((id: string) => setMaximized((m) => (m === id ? null : id)), []),
    split: useCallback((id: string, dir: SplitDir) => setLayout((l) => splitPanel(l, id, dir)), []),
    close: useCallback((id: string) => setLayout((l) => closePanel(l, id)), []),
    setType: useCallback((id: string, t: PanelType) => setLayoutRaw((l) => setPanelType(l, id, t)), []),
    toggleCollapse: useCallback((id: string) => setLayout((l) => toggleCollapse(l, id)), []),
    resize: useCallback((splitId: string, i: number, a: number) => setLayoutRaw((l) => resizePair(l, splitId, i, a)), []),
    applyPreset: useCallback((key: string) => {
      const p = LAYOUT_PRESETS[key];
      if (p) setLayout(p.build());
    }, []),
    resetDefault: useCallback(() => setLayout(buildDefault()), []),
    saveCurrent: useCallback((name: string) => setSaved((list) => addSaved(list, name, layout)), [layout]),
    applySaved: useCallback((id: string) => {
      const s = saved.find((x) => x.id === id);
      if (s) setLayout(JSON.parse(JSON.stringify(s.layout)) as LayoutNode);
    }, [saved]),
    deleteSaved: useCallback((id: string) => setSaved((list) => removeSaved(list, id)), []),
  };
}

export type LayoutApi = ReturnType<typeof useLayout>;
