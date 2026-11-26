/**
 * Blender-style area layout as a split tree (pure functions, unit-tested).
 *
 * A layout is either a panel (leaf) or a split. A "row" split places its
 * children side by side (left to right); a "column" split stacks them (top to
 * bottom). Each split has its own size weights, so every row/column can have
 * its own proportions (e.g. row 1 = 40/35/25, row 2 = 50/25/25).
 */

export const PANEL_TYPES = ["viewport", "scene", "timeline", "properties", "assets", "preview", "export", "ai", "code"] as const;
export type PanelType = (typeof PANEL_TYPES)[number];
export type SplitDir = "row" | "column";

export interface PanelNode {
  kind: "panel";
  id: string;
  type: PanelType;
  collapsed?: boolean;
}
export interface SplitNode {
  kind: "split";
  id: string;
  dir: SplitDir;
  children: LayoutNode[];
  /** Weights, same length as children, summing to 1. */
  sizes: number[];
}
export type LayoutNode = PanelNode | SplitNode;

export const MAX_PANELS = 6;
export const MIN_WEIGHT = 0.06;

let seq = 0;
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function allPanels(n: LayoutNode): PanelNode[] {
  return n.kind === "panel" ? [n] : n.children.flatMap(allPanels);
}
export const countPanels = (n: LayoutNode) => allPanels(n).length;

/** Parent split of a node (undefined for the root). */
export function findParent(root: LayoutNode, id: string): SplitNode | undefined {
  if (root.kind === "panel") return undefined;
  for (const c of root.children) {
    if (c.id === id) return root;
    const p = findParent(c, id);
    if (p) return p;
  }
  return undefined;
}

function mapPanels(n: LayoutNode, fn: (p: PanelNode) => PanelNode): LayoutNode {
  return n.kind === "panel" ? fn(n) : { ...n, children: n.children.map((c) => mapPanels(c, fn)) };
}

/**
 * Duplicate a panel next to itself. dir "row" = new copy to the right,
 * "column" = new copy below. No-op at MAX_PANELS.
 */
export function splitPanel(root: LayoutNode, panelId: string, dir: SplitDir, idGen = newId): LayoutNode {
  if (countPanels(root) >= MAX_PANELS) return root;
  const rec = (n: LayoutNode): LayoutNode => {
    if (n.kind === "panel") {
      if (n.id !== panelId) return n;
      const copy: PanelNode = { kind: "panel", id: idGen("p"), type: n.type };
      return { kind: "split", id: idGen("s"), dir, children: [{ ...n, collapsed: false }, copy], sizes: [0.5, 0.5] };
    }
    const idx = n.children.findIndex((c) => c.kind === "panel" && c.id === panelId);
    if (idx >= 0 && n.dir === dir) {
      // Same direction as the parent: add a sibling instead of nesting.
      const src = n.children[idx] as PanelNode;
      const children = [...n.children];
      children[idx] = { ...src, collapsed: false };
      children.splice(idx + 1, 0, { kind: "panel", id: idGen("p"), type: src.type });
      const sizes = [...n.sizes];
      const half = sizes[idx]! / 2;
      sizes.splice(idx, 1, half, half);
      return { ...n, children, sizes };
    }
    return { ...n, children: n.children.map(rec) };
  };
  return rec(root);
}

/** Remove a panel; its space goes to its siblings. Single-child splits are unwrapped. */
export function closePanel(root: LayoutNode, panelId: string): LayoutNode {
  if (countPanels(root) <= 1) return root;
  const rec = (n: LayoutNode): LayoutNode | null => {
    if (n.kind === "panel") return n.id === panelId ? null : n;
    const kept: LayoutNode[] = [];
    const sizes: number[] = [];
    n.children.forEach((c, i) => {
      const r = rec(c);
      if (r) {
        kept.push(r);
        sizes.push(n.sizes[i]!);
      }
    });
    if (kept.length === 0) return null;
    if (kept.length === 1) return kept[0]!;
    const sum = sizes.reduce((a, b) => a + b, 0);
    return { ...n, children: kept, sizes: sizes.map((s) => s / sum) };
  };
  return ensureExpandedSibling(rec(root) ?? root);
}

export function setPanelType(root: LayoutNode, panelId: string, type: PanelType): LayoutNode {
  return mapPanels(root, (p) => (p.id === panelId ? { ...p, type } : p));
}

/** A panel may collapse only if at least one sibling stays expanded (someone must take the space). */
export function canCollapse(root: LayoutNode, panelId: string): boolean {
  const parent = findParent(root, panelId);
  if (!parent) return false;
  return parent.children.some((c) => c.id !== panelId && !(c.kind === "panel" && c.collapsed));
}

export function toggleCollapse(root: LayoutNode, panelId: string): LayoutNode {
  const panel = allPanels(root).find((p) => p.id === panelId);
  if (!panel) return root;
  if (!panel.collapsed && !canCollapse(root, panelId)) return root;
  return mapPanels(root, (p) => (p.id === panelId ? { ...p, collapsed: !p.collapsed } : p));
}

/** Set the weights of two neighbouring children of a split (from a splitter drag). */
export function resizePair(root: LayoutNode, splitId: string, index: number, a: number): LayoutNode {
  const rec = (n: LayoutNode): LayoutNode => {
    if (n.kind === "panel") return n;
    if (n.id !== splitId) return { ...n, children: n.children.map(rec) };
    const total = n.sizes[index]! + n.sizes[index + 1]!;
    const na = Math.min(Math.max(a, MIN_WEIGHT), total - MIN_WEIGHT);
    const sizes = [...n.sizes];
    sizes[index] = na;
    sizes[index + 1] = total - na;
    return { ...n, sizes };
  };
  return rec(root);
}

/** After structural edits, make sure no split ends up with every child collapsed. */
function ensureExpandedSibling(n: LayoutNode): LayoutNode {
  if (n.kind === "panel") return n.collapsed ? { ...n, collapsed: false } : n;
  const children = n.children.map((c) => (c.kind === "split" ? ensureExpandedSibling(c) : c));
  const allCollapsed = children.every((c) => c.kind === "panel" && c.collapsed);
  if (allCollapsed) children[0] = { ...(children[0] as PanelNode), collapsed: false };
  return { ...n, children };
}

/** Validates a layout loaded from storage. Returns null if it is not usable. */
export function validateLayout(x: unknown): LayoutNode | null {
  const ids = new Set<string>();
  const ok = (n: unknown): n is LayoutNode => {
    if (!n || typeof n !== "object") return false;
    const o = n as Record<string, unknown>;
    if (typeof o.id !== "string" || ids.has(o.id)) return false;
    ids.add(o.id);
    if (o.kind === "panel") return PANEL_TYPES.includes(o.type as PanelType);
    if (o.kind !== "split" || (o.dir !== "row" && o.dir !== "column")) return false;
    if (!Array.isArray(o.children) || !Array.isArray(o.sizes) || o.children.length < 2) return false;
    if (o.children.length !== o.sizes.length || !o.sizes.every((s) => typeof s === "number" && s > 0)) return false;
    return o.children.every(ok);
  };
  if (!ok(x)) return null;
  if (countPanels(x) > MAX_PANELS || countPanels(x) < 1) return null;
  return ensureExpandedSibling(x);
}
