import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { validateAssetCode } from "@pms/shared";
import { createRng } from "../rng";
import { ASSET_IMPL } from "./index";
import { codeAssetError, compileCodeAsset, registerCodeAsset, unregisterCodeAsset } from "./codeRuntime";
import type { AssetCtx, AssetEnv } from "./types";

const ctx = (): AssetCtx => ({ THREE, rng: createRng(1), quality: "preview", setClearColor: () => undefined });
const env: AssetEnv = { sunDir: new THREE.Vector3(1, 0, 0), pxScale: 1, duration: 4 };

const GOOD = `function create(ctx, params) {
  const root = new ctx.THREE.Group();
  const mesh = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(1, 8, 6), new ctx.THREE.MeshBasicMaterial({ color: str(params, "color", "#ff00ff") }));
  root.add(mesh);
  const seed = ctx.rng.next();
  return { root, update(t) { mesh.rotation.y = t * num(params, "speed", 1) + seed; }, dispose() { disposeTree(root); } };
}`;

describe("code assets", () => {
  it("compiles, registers and runs deterministically", () => {
    expect(registerCodeAsset("test-good", GOOD)).toBeNull();
    const a = ASSET_IMPL["test-good"]!(ctx(), { speed: 2 });
    const b = ASSET_IMPL["test-good"]!(ctx(), { speed: 2 });
    a.update(1.5, env); b.update(1.5, env);
    expect(a.root.children[0]!.rotation.y).toBeCloseTo(b.root.children[0]!.rotation.y);
    unregisterCodeAsset("test-good");
    expect(ASSET_IMPL["test-good"]).toBeUndefined();
  });
  it("rejects unsafe or non-deterministic code before it runs", () => {
    expect(validateAssetCode(GOOD)).toEqual([]);
    for (const bad of ["Math.random()", "fetch('/api')", "window.x", "document.cookie", "new Function('x')", "Date.now()", "({}).constructor"]) {
      expect(validateAssetCode(GOOD.replace("const seed = ctx.rng.next();", `const seed = ${bad};`)).length).toBeGreaterThan(0);
    }
    expect(validateAssetCode("const x = 1;")).toContain("Missing `function create(ctx, params)`");
    expect(() => compileCodeAsset("function create(ctx, params) { return fetch; }")).toThrow(/network/);
  });
  it("contains crashes: the asset shows nothing and the error is reported", () => {
    const crashOnUpdate = GOOD.replace("mesh.rotation.y = t", "if (t > 1) { throw new Error('boom'); } mesh.rotation.y = t");
    expect(registerCodeAsset("test-crash", crashOnUpdate)).toBeNull();
    const inst = ASSET_IMPL["test-crash"]!(ctx(), {});
    expect(() => inst.update(2, env)).not.toThrow();
    expect(inst.root.visible).toBe(false);
    expect(codeAssetError("test-crash")).toBe("boom");
    expect(registerCodeAsset("test-bad", "function create(ctx, params) { return {}; }")).toBeNull();
    const broken = ASSET_IMPL["test-bad"]!(ctx(), {});
    expect(broken.root).toBeInstanceOf(THREE.Group);
    expect(codeAssetError("test-bad")).toMatch(/must return/);
  });
});
