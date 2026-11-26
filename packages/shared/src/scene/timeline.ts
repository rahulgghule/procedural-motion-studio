import type { ProjectState } from "./types";

export interface SceneSlot {
  id: string;
  index: number;
  start: number;
  end: number;
  duration: number;
}

/** Scenes laid out back to back on the timeline. */
export function sceneLayout(state: ProjectState): SceneSlot[] {
  let t = 0;
  const out: SceneSlot[] = [];
  state.project.scenes.forEach((id, index) => {
    const d = state.scenes[id]?.duration ?? 0;
    out.push({ id, index, start: t, end: t + d, duration: d });
    t += d;
  });
  return out;
}

export const totalDuration = (layout: SceneSlot[]) => (layout.length ? layout[layout.length - 1]!.end : 0);

/** Which scene is on screen at global time t, and the time inside it. */
export function locate(layout: SceneSlot[], t: number): { slot: SceneSlot; local: number } | null {
  if (!layout.length) return null;
  const slot = layout.find((s) => t < s.end) ?? layout[layout.length - 1]!;
  return { slot, local: Math.min(Math.max(0, t - slot.start), slot.duration) };
}

/** Scenes from..to (0-based, inclusive, clamped) and where they sit on the full timeline. */
export function sceneRangeWindow(layout: SceneSlot[], from: number, to: number): { from: number; to: number; ids: string[]; start: number; end: number } | null {
  if (!layout.length) return null;
  const a = Math.max(0, Math.min(layout.length - 1, Math.floor(Math.min(from, to))));
  const b = Math.max(0, Math.min(layout.length - 1, Math.floor(Math.max(from, to))));
  const slots = layout.slice(a, b + 1);
  return { from: a, to: b, ids: slots.map((s) => s.id), start: slots[0]!.start, end: slots[slots.length - 1]!.end };
}

/**
 * Re-times audio clips for an export window [start, end): clips outside are dropped, clips that
 * begin before the window are trimmed in (offset moves forward), and every start is made
 * relative to the window, so sound stays in sync with the exported scenes.
 */
export function clipAudioToWindow<T extends { start: number; offset: number; duration: number; fadeIn: number }>(clips: T[], start: number, end: number): T[] {
  const out: T[] = [];
  for (const c of clips) {
    const cEnd = c.start + c.duration;
    if (cEnd <= start + 1e-6 || c.start >= end - 1e-6) continue;
    const cut = Math.max(0, start - c.start);
    out.push({ ...c, start: Math.max(0, c.start - start), offset: c.offset + cut, duration: c.duration - cut, fadeIn: Math.max(0, c.fadeIn - cut) });
  }
  return out;
}
