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
