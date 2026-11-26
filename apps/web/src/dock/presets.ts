import type { LayoutNode, PanelNode, PanelType, SplitDir } from "./layoutTree";

let n = 0;
const p = (type: PanelType): PanelNode => ({ kind: "panel", id: `pre-${type}-${n++}`, type });
const s = (dir: SplitDir, sizes: number[], ...children: LayoutNode[]): LayoutNode => ({
  kind: "split", id: `pre-s-${n++}`, dir, sizes, children,
});

export const DEFAULT_PRESET = "studio";

/** Built-in layouts. Each call returns fresh ids. "studio" (all six panels) is the default. */
export const LAYOUT_PRESETS: Record<string, { label: string; hint: string; build: () => LayoutNode }> = {
  studio: {
    label: "Studio",
    hint: "Scene, viewport, inspector / timeline, library, export",
    build: () =>
      s("column", [0.64, 0.36],
        s("row", [0.18, 0.56, 0.26], p("scene"), p("viewport"), p("properties")),
        s("row", [0.54, 0.28, 0.18], p("timeline"), p("assets"), p("export"))),
  },
  editing: {
    label: "Editing",
    hint: "Viewport, properties, export, timeline",
    build: () =>
      s("column", [0.7, 0.3], s("row", [0.2, 0.56, 0.24], p("properties"), p("viewport"), p("export")), p("timeline")),
  },
  simple: {
    label: "Simple",
    hint: "Viewport, export, timeline",
    build: () => s("column", [0.72, 0.28], s("row", [0.74, 0.26], p("viewport"), p("export")), p("timeline")),
  },
  timelines: {
    label: "Two timelines",
    hint: "Viewport over two timelines",
    build: () =>
      s("column", [0.56, 0.22, 0.22], s("row", [0.72, 0.28], p("viewport"), p("properties")), p("timeline"), p("timeline")),
  },
};
