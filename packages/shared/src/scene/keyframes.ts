import type { Ease, Key, Vec3 } from "./types";

export function easeValue(ease: Ease, u: number): number {
  const x = Math.min(1, Math.max(0, u));
  switch (ease) {
    case "easeIn": return x * x * x;
    case "easeOut": return 1 - (1 - x) ** 3;
    case "easeInOut": return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
    case "step": return x < 1 ? 0 : 1;
    default: return x;
  }
}

/** Value of a vec3 track at time t (keys sorted by t). No keys → fallback. */
export function sampleVec3(keys: Key<Vec3>[] | undefined, t: number, fallback: Vec3): Vec3 {
  if (!keys || keys.length === 0) return fallback;
  const first = keys[0]!;
  const last = keys[keys.length - 1]!;
  if (t <= first.t) return [...first.v] as Vec3;
  if (t >= last.t) return [...last.v] as Vec3;
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1]!.t <= t) i++;
  const a = keys[i]!;
  const b = keys[i + 1]!;
  const span = b.t - a.t;
  const e = span > 0 ? easeValue(a.ease, (t - a.t) / span) : 1;
  return [a.v[0] + (b.v[0] - a.v[0]) * e, a.v[1] + (b.v[1] - a.v[1]) * e, a.v[2] + (b.v[2] - a.v[2]) * e];
}

/** Keys are "at" a time if within half a frame (1/120 s). */
export const KEY_EPS = 1 / 120;
export const keyIndexAt = (keys: Key<unknown>[] | undefined, t: number) =>
  keys ? keys.findIndex((k) => Math.abs(k.t - t) < KEY_EPS) : -1;

/** Insert or replace the key at t, keeping keys sorted. Returns a new array. */
export function upsertKey<V>(keys: Key<V>[] | undefined, t: number, v: V, ease: Ease = "easeInOut"): Key<V>[] {
  const list = [...(keys ?? [])];
  const i = keyIndexAt(list, t);
  if (i >= 0) list[i] = { ...list[i]!, v };
  else list.push({ t, v, ease });
  return list.sort((x, y) => x.t - y.t);
}
