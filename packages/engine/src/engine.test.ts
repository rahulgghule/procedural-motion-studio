import { describe, expect, it } from "vitest";
import { createRng, hashString } from "./rng";
import { earthDemoState } from "./scenes/earthDemo";

describe("seeded rng", () => {
  it("same seed gives the same sequence", () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });
  it("different seeds differ", () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });
  it("forks are independent and stable", () => {
    expect(createRng(7).fork("stars").next()).toBe(createRng(7).fork("stars").next());
    expect(createRng(7).fork("stars").next()).not.toBe(createRng(7).fork("earth").next());
  });
  it("values stay in range", () => {
    const r = createRng(99);
    for (let i = 0; i < 1000; i++) {
      const v = r.int(3, 8);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(8);
    }
  });
  it("hash is stable", () => {
    expect(hashString("earth")).toBe(hashString("earth"));
  });
});

describe("earth demo state", () => {
  it("is a pure function of time", () => {
    expect(earthDemoState(3.25)).toEqual(earthDemoState(3.25));
  });
  it("evaluating out of order gives identical results (no hidden clock)", () => {
    const forward = [0, 1, 2, 3].map(earthDemoState);
    const backward = [3, 2, 1, 0].map(earthDemoState).reverse();
    expect(forward).toEqual(backward);
  });
  it("camera dolly settles after 10 s", () => {
    expect(earthDemoState(10).cameraZ).toBeCloseTo(earthDemoState(20).cameraZ);
  });
});
