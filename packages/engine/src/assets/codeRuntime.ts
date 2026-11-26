import * as THREE from "three";
import { validateAssetCode, type Params } from "@pms/shared";
import { ASSET_IMPL } from "./index";
import { disposeTree, flag, num, str, type AssetCtx, type AssetFactory, type AssetInstance } from "./types";

/**
 * Runs library code assets (v0.5). The code was checked by validateAssetCode before it was stored;
 * here it is compiled with the dangerous globals shadowed (undefined), in strict mode, and wrapped so
 * an exception never breaks the viewport or an export: the asset shows nothing and the error is reported.
 */
const SHADOWED = [
  "window", "document", "globalThis", "self", "top", "parent", "frames", "fetch", "XMLHttpRequest", "WebSocket", "EventSource",
  "localStorage", "sessionStorage", "indexedDB", "caches", "navigator", "location", "importScripts", "Function",
  "Worker", "SharedWorker", "postMessage", "setTimeout", "setInterval", "requestAnimationFrame", "queueMicrotask", "Date", "performance",
];

const errors = new Map<string, string>();
const listeners = new Set<(id: string, message: string) => void>();
/** Last runtime error of a code asset (shown in Asset Review / Inspector). */
export const codeAssetError = (id: string) => errors.get(id);
export function onCodeAssetError(cb: (id: string, message: string) => void) { listeners.add(cb); return () => listeners.delete(cb); }
function report(id: string, e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  errors.set(id, message);
  for (const l of listeners) l(id, message);
}

const helpers = {
  num, str, flag, disposeTree,
  /** 2D canvas for textures (the only DOM access code assets get). */
  canvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas {
    const w = Math.max(1, Math.min(4096, Math.round(width))), h = Math.max(1, Math.min(4096, Math.round(height)));
    if (typeof globalThis.document !== "undefined") { const c = globalThis.document.createElement("canvas"); c.width = w; c.height = h; return c; }
    return new OffscreenCanvas(w, h);
  },
};

type Create = (ctx: AssetCtx, params: Params) => AssetInstance;

/** Compile code to its create() function. Throws with a readable message on problems. */
export function compileCodeAsset(code: string): Create {
  const problems = validateAssetCode(code);
  if (problems.length) throw new Error(problems.join("; "));
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const make = new Function(...SHADOWED, "helpers", `"use strict";\nconst { num, str, flag, canvas, disposeTree } = helpers;\n${code}\n;return typeof create === "function" ? create : null;`);
  const create = make(...SHADOWED.map(() => undefined), helpers) as Create | null;
  if (typeof create !== "function") throw new Error("create(ctx, params) was not defined");
  return create;
}

const empty = (): AssetInstance => ({ root: new THREE.Group(), update() {}, dispose() {} });

/** A safe AssetFactory around compiled code. */
export function codeAssetFactory(id: string, create: Create): AssetFactory {
  return (ctx, params) => {
    let inst: AssetInstance;
    try {
      inst = create(ctx, params);
      if (!inst || !(inst.root instanceof THREE.Object3D) || typeof inst.update !== "function") throw new Error("create() must return { root: Object3D, update(t, env), dispose() }");
    } catch (e) { report(id, e); return empty(); }
    let broken = false;
    errors.delete(id);
    return {
      root: inst.root,
      update(t, env) {
        if (broken) return;
        try { inst.update(t, env); } catch (e) { broken = true; inst.root.visible = false; report(id, e); }
      },
      setParams: inst.setParams ? (p) => { try { return inst.setParams!(p) === true; } catch (e) { report(id, e); return false; } } : undefined,
      dispose() { try { if (typeof inst.dispose === "function") inst.dispose(); else disposeTree(inst.root); } catch (e) { report(id, e); } },
    };
  };
}

/** Register (or replace) a code asset so scenes can use it by id. Returns an error message or null. */
export function registerCodeAsset(id: string, code: string): string | null {
  try {
    ASSET_IMPL[id] = codeAssetFactory(id, compileCodeAsset(code));
    errors.delete(id);
    return null;
  } catch (e) {
    delete ASSET_IMPL[id];
    report(id, e);
    return (e as Error).message;
  }
}

export function unregisterCodeAsset(id: string) { delete ASSET_IMPL[id]; errors.delete(id); }
