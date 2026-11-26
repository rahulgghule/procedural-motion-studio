import { describe, expect, it } from "vitest";
import { applyCameraMotion, motionProgress } from "./cameraMotion";
import { normalizeScene } from "./normalize";
import { SCENE_TEMPLATES } from "./templates";
import type { SceneDoc } from "./types";

const pose = { position: [0, 0, 5] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 35 };
const m = (asset: string, params: Record<string, number | string>) => ({ asset, params: { start: 0, duration: 2, ease: "linear", ...params } });

describe("camera motions (code)", () => {
  it("progress clamps before/after and eases", () => {
    expect(motionProgress({ start: 1, duration: 2, ease: "linear" }, 0)).toBe(0);
    expect(motionProgress({ start: 1, duration: 2, ease: "linear" }, 2)).toBeCloseTo(0.5);
    expect(motionProgress({ start: 1, duration: 2, ease: "linear" }, 9)).toBe(1);
  });
  it("dolly moves toward the target; zoom changes fov; crane rises", () => {
    expect(applyCameraMotion(m("dolly", { distance: 2 }), 2, pose).position[2]).toBeCloseTo(3);
    expect(applyCameraMotion(m("zoom", { amount: -10 }), 1, pose).fov).toBeCloseTo(30);
    expect(applyCameraMotion(m("crane", { height: 1 }), 2, pose).position[1]).toBeCloseTo(1);
  });
  it("orbit keeps the distance to the target", () => {
    const p = applyCameraMotion(m("orbit", { angle: 90 }), 2, pose).position;
    expect(Math.hypot(...p)).toBeCloseTo(5);
    expect(p[0]).toBeCloseTo(5);
  });
  it("pan moves camera and target together; shake is deterministic and zero outside its range", () => {
    const r = applyCameraMotion(m("pan", { x: 1, y: 0 }), 2, pose);
    expect(r.position[0] - pose.position[0]).toBeCloseTo(r.target[0] - pose.target[0]);
    const s = m("shake", { strength: 0.1, frequency: 6 });
    expect(applyCameraMotion(s, 0.7, pose)).toEqual(applyCameraMotion(s, 0.7, pose));
    expect(applyCameraMotion(s, 5, pose)).toEqual(pose);
  });
  it("no motion returns the pose", () => {
    expect(applyCameraMotion(null, 1, pose)).toBe(pose);
  });
});

describe("normalize old scenes", () => {
  it("adds space, roll, motion and background lock", () => {
    const s = SCENE_TEMPLATES.title!.build("T");
    const old = JSON.parse(JSON.stringify(s)) as Record<string, any>;
    delete old.camera.roll; delete old.camera.motion; delete old.background.locked;
    old.objects.forEach((o: Record<string, unknown>) => delete o.space);
    const n = normalizeScene(old as SceneDoc);
    expect(n.camera.roll).toBe(0);
    expect(n.camera.motion).toBeNull();
    expect(n.background.locked).toBe(true);
    expect(n.objects.every((o) => o.space === "screen")).toBe(true);
  });
});
