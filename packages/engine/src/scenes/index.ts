import type { SceneModule } from "../types";
import { earthDemo } from "./earthDemo";

/** Registry of built-in scenes (v0.1). From v0.2 scenes load from project scene folders. */
export const SCENES: Record<string, SceneModule> = {
  [earthDemo.id]: earthDemo,
};

export function getScene(id: string): SceneModule {
  const s = SCENES[id];
  if (!s) throw new Error(`Unknown scene "${id}"`);
  return s;
}
