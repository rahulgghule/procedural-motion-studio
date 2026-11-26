import { validateLayout, type LayoutNode } from "./layoutTree";

/** A layout the user saved by name (panel arrangement, sizes, panel types, collapsed state). */
export interface SavedLayout {
  id: string;
  name: string;
  layout: LayoutNode;
  createdAt: string;
}

export const SAVED_KEY = "pms.layouts.saved.v1";
export const MAX_SAVED = 20;

/** Keeps only valid entries (storage may hold old or broken data). */
export function parseSaved(raw: unknown): SavedLayout[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedLayout[] = [];
  for (const x of raw) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const layout = validateLayout(o.layout);
    if (typeof o.id === "string" && typeof o.name === "string" && o.name.trim() && layout) {
      out.push({ id: o.id, name: o.name.trim().slice(0, 40), layout, createdAt: String(o.createdAt ?? "") });
    }
  }
  return out.slice(0, MAX_SAVED);
}

/** Adds a layout; a layout with the same name (case-insensitive) is replaced. Newest first. */
export function addSaved(list: SavedLayout[], name: string, layout: LayoutNode, now = new Date()): SavedLayout[] {
  const clean = name.trim().slice(0, 40);
  if (!clean) return list;
  const entry: SavedLayout = {
    id: `lay-${now.getTime().toString(36)}`,
    name: clean,
    layout: JSON.parse(JSON.stringify(layout)) as LayoutNode,
    createdAt: now.toISOString(),
  };
  return [entry, ...list.filter((l) => l.name.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_SAVED);
}

export const removeSaved = (list: SavedLayout[], id: string) => list.filter((l) => l.id !== id);

export function loadSaved(): SavedLayout[] {
  try {
    return parseSaved(JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function storeSaved(list: SavedLayout[]) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
}
