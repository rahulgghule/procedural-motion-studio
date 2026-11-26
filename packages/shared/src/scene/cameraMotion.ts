import { easeValue } from "./keyframes";
import type { Ease, MotionDoc, Params, Vec3 } from "./types";

/**
 * Camera movements are CODE: pure functions of (time, params, base pose).
 * They are applied on top of the camera's base pose / keyframes, so editing
 * their parameters (Inspector, timeline clip, later AI) changes the move.
 */
export interface CameraPose {
  position: Vec3;
  target: Vec3;
  fov: number;
}

const n = (p: Params, k: string, d: number) => (typeof p[k] === "number" ? (p[k] as number) : d);
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): Vec3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Progress 0..1 of a motion at time t (holds the end state after the motion). */
export function motionProgress(p: Params, t: number): number {
  const start = n(p, "start", 0);
  const dur = Math.max(0.0001, n(p, "duration", 1));
  const ease = (typeof p.ease === "string" ? p.ease : "easeInOut") as Ease;
  return easeValue(ease, (t - start) / dur);
}

/** Apply a camera motion to a base pose at scene time t. Unknown motions return the pose unchanged. */
export function applyCameraMotion(motion: MotionDoc | null | undefined, t: number, pose: CameraPose): CameraPose {
  if (!motion) return pose;
  const p = motion.params;
  const e = motionProgress(p, t);
  const dir = sub(pose.target, pose.position);
  const right = norm(cross(dir, [0, 1, 0]));
  const up = norm(cross(right, dir));
  switch (motion.asset) {
    case "dolly": {
      return { ...pose, position: add(pose.position, mul(norm(dir), n(p, "distance", 0.8) * e)) };
    }
    case "orbit": {
      const a = (n(p, "angle", 40) * Math.PI / 180) * e;
      const off = sub(pose.position, pose.target);
      const c = Math.cos(a), s = Math.sin(a);
      return { ...pose, position: add(pose.target, [off[0] * c + off[2] * s, off[1], -off[0] * s + off[2] * c]) };
    }
    case "pan": {
      const d = add(mul(right, n(p, "x", 1) * e), mul(up, n(p, "y", 0) * e));
      return { ...pose, position: add(pose.position, d), target: add(pose.target, d) };
    }
    case "crane":
      return { ...pose, position: add(pose.position, [0, n(p, "height", 1.2) * e, 0]) };
    case "zoom":
      return { ...pose, fov: Math.min(120, Math.max(5, pose.fov + n(p, "amount", -8) * e)) };
    case "shake": {
      const start = n(p, "start", 0);
      const dur = n(p, "duration", 1.5);
      if (t < start || t > start + dur) return pose;
      const k = (t - start) / dur;
      const env = Math.sin(Math.PI * k); // fades in and out
      const f = n(p, "frequency", 6) * Math.PI * 2;
      const s = n(p, "strength", 0.05) * env;
      // Deterministic: sums of sines with fixed phases (no random).
      const jx = Math.sin(t * f) * 0.6 + Math.sin(t * f * 2.13 + 1.7) * 0.4;
      const jy = Math.sin(t * f * 1.31 + 0.5) * 0.6 + Math.sin(t * f * 2.71 + 2.3) * 0.4;
      const d = add(mul(right, jx * s), mul(up, jy * s));
      return { ...pose, position: add(pose.position, d), target: add(pose.target, mul(d, 0.5)) };
    }
    default:
      return pose;
  }
}
