import { describe, expect, it } from "vitest";
import { ASSETS, defaultParams, getAssetDef } from "./assets";
import { easeValue, sampleVec3, upsertKey } from "./keyframes";
import { ProjectStateSchema } from "./schema";
import { SCENE_TEMPLATES, newProjectState, slugify } from "./templates";
import { locate, sceneLayout, totalDuration } from "./timeline";
import type { Key, Vec3 } from "./types";

const keys: Key<Vec3>[] = [
  { t: 0, v: [0, 0, 0], ease: "linear" },
  { t: 2, v: [2, 4, 6], ease: "step" },
  { t: 3, v: [3, 3, 3], ease: "linear" },
];

describe("keyframes", () => {
  it("samples linear segments and clamps outside the keys", () => {
    expect(sampleVec3(keys, -1, [9, 9, 9])).toEqual([0, 0, 0]);
    expect(sampleVec3(keys, 1, [9, 9, 9])).toEqual([1, 2, 3]);
    expect(sampleVec3(keys, 10, [9, 9, 9])).toEqual([3, 3, 3]);
  });
  it("step holds until the next key; no keys uses the fallback", () => {
    expect(sampleVec3(keys, 2.9, [0, 0, 0])).toEqual([2, 4, 6]);
    expect(sampleVec3(undefined, 1, [5, 5, 5])).toEqual([5, 5, 5]);
  });
  it("eases hit 0 and 1 at the ends", () => {
    for (const e of ["linear", "easeIn", "easeOut", "easeInOut"] as const) {
      expect(easeValue(e, 0)).toBeCloseTo(0);
      expect(easeValue(e, 1)).toBeCloseTo(1);
    }
  });
  it("upsert replaces a key at the same time and keeps order", () => {
    const k = upsertKey(upsertKey(keys, 1, [1, 1, 1] as Vec3), 1.004, [7, 7, 7] as Vec3);
    expect(k.map((x) => x.t)).toEqual([0, 1, 2, 3]);
    expect(k[1]!.v).toEqual([7, 7, 7]);
  });
});

describe("timeline", () => {
  it("lays scenes back to back and locates global time", () => {
    const s = newProjectState("p", "P");
    const extra = SCENE_TEMPLATES.blank!.build("B");
    s.project.scenes.push(extra.id);
    s.scenes[extra.id] = extra;
    const layout = sceneLayout(s);
    expect(layout.map((l) => [l.start, l.end])).toEqual([[0, 8], [8, 13]]);
    expect(totalDuration(layout)).toBe(13);
    expect(locate(layout, 9)).toMatchObject({ slot: { id: extra.id }, local: 1 });
    expect(locate(layout, 99)!.local).toBe(5);
  });
});

describe("assets and templates", () => {
  it("every asset has unique id and valid defaults", () => {
    expect(new Set(ASSETS.map((a) => a.id)).size).toBe(ASSETS.length);
    expect(defaultParams("earth").spinSpeed).toBe(0.22);
    expect(getAssetDef("nope")).toBeUndefined();
  });
  it("templates and new projects pass the server schema", () => {
    const s = newProjectState("my-project", "My project");
    for (const t of Object.values(SCENE_TEMPLATES)) {
      const sc = t.build("X");
      s.project.scenes.push(sc.id);
      s.scenes[sc.id] = sc;
    }
    expect(ProjectStateSchema.safeParse(s).success).toBe(true);
  });
  it("schema rejects a scene list that doesn't match scene data", () => {
    const s = newProjectState("p", "P");
    s.project.scenes.push("missing");
    expect(ProjectStateSchema.safeParse(s).success).toBe(false);
  });
  it("slugify makes safe folder names", () => {
    expect(slugify("Solar System: Part 1!")).toBe("solar-system-part-1");
    expect(slugify("///")).toBe("project");
  });
});
