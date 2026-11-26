import * as THREE from "three";
import { sampleVec3, type ObjectDoc, type Params, type SceneDoc } from "@pms/shared";
import { ASSET_IMPL, type AssetCtx, type AssetEnv, type AssetInstance } from "./assets";
import { createRng, type Rng } from "./rng";
import type { Quality } from "./types";

export interface DocRuntimeOptions {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  quality: Quality;
  preserveDrawingBuffer?: boolean;
}

export interface DocRuntime {
  /** Replace the scene document. Only what changed is rebuilt. */
  setDoc(doc: SceneDoc): void;
  /** Evaluate the scene at scene-local time t and draw it. Deterministic. */
  renderAt(t: number): void;
  /** Redraw the current state without evaluating (e.g. while a gizmo is moving an object). */
  draw(): void;
  resize(width: number, height: number): void;
  /** Object id under normalized device coords (-1..1), or null. */
  pick(ndcX: number, ndcY: number): string | null;
  objectRoot(id: string): THREE.Object3D | undefined;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  gpuInfo(): string;
  dispose(): void;
}

interface Slot {
  asset: string;
  params: string;
  inst: AssetInstance;
}

const DEG = Math.PI / 180;
const key = (p: Params) => JSON.stringify(p);

/**
 * Runtime for data-driven scenes (scene.json). Same rules as the v0.1 runtime:
 * the picture is a pure function of (doc, t, size). Objects get their own
 * seeded RNG (seed + object id), so adding an object never changes another.
 */
export function createDocRuntime(opts: DocRuntimeOptions, initial: SceneDoc): DocRuntime {
  const renderer = new THREE.WebGLRenderer({
    canvas: opts.canvas, antialias: true, alpha: false,
    preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false, powerPreference: "high-performance",
  });
  renderer.setPixelRatio(1);
  renderer.setSize(opts.width, opts.height, false);
  renderer.getContext().disable(renderer.getContext().DITHER);

  let height = opts.height;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, opts.width / opts.height, 0.05, 3000);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  const ambient = new THREE.AmbientLight(0xffffff, 0.12);
  scene.add(sun, sun.target, ambient);
  const objectsGroup = new THREE.Group();
  scene.add(objectsGroup);
  const env: AssetEnv = { sunDir: new THREE.Vector3(1, 0, 0), pxScale: height / 1080 };

  let doc = initial;
  let seed = -1;
  let rng: Rng = createRng(0);
  let bg: Slot | null = null;
  let particles: Slot | null = null;
  const objects = new Map<string, Slot>();

  const ctxFor = (label: string): AssetCtx => ({
    THREE, rng: rng.fork(label), quality: opts.quality,
    setClearColor: (hex) => renderer.setClearColor(new THREE.Color(hex), 1),
  });

  /** Create, update in place, or rebuild one asset slot. */
  function sync(slot: Slot | null, asset: string, params: Params, label: string, parent: THREE.Object3D): Slot | null {
    const impl = ASSET_IMPL[asset];
    if (!impl) {
      if (slot) { parent.remove(slot.inst.root); slot.inst.dispose(); }
      return null;
    }
    const pk = key(params);
    if (slot && slot.asset === asset) {
      if (slot.params === pk) return slot;
      if (slot.inst.setParams?.(params)) return { ...slot, params: pk };
    }
    if (slot) { parent.remove(slot.inst.root); slot.inst.dispose(); }
    const inst = impl(ctxFor(label), params);
    parent.add(inst.root);
    return { asset, params: pk, inst };
  }

  function clearAll() {
    for (const s of objects.values()) { objectsGroup.remove(s.inst.root); s.inst.dispose(); }
    objects.clear();
    if (bg) { scene.remove(bg.inst.root); bg.inst.dispose(); bg = null; }
    if (particles) { scene.remove(particles.inst.root); particles.inst.dispose(); particles = null; }
  }

  function setDoc(next: SceneDoc) {
    doc = next;
    if (next.seed !== seed) {
      clearAll();
      seed = next.seed;
      rng = createRng(seed);
    }
    // Backgrounds set the clear color themselves when created or changed.
    bg = sync(bg, next.background.asset, next.background.params, "bg", scene);
    if (next.particles.enabled) particles = sync(particles, next.particles.asset, next.particles.params, "particles", scene);
    else if (particles) { scene.remove(particles.inst.root); particles.inst.dispose(); particles = null; }

    const seen = new Set<string>();
    for (const o of next.objects) {
      seen.add(o.id);
      const s = sync(objects.get(o.id) ?? null, o.asset, o.params, `obj:${o.id}`, objectsGroup);
      if (s) {
        s.inst.root.userData.objectId = o.id;
        objects.set(o.id, s);
      } else objects.delete(o.id);
    }
    for (const [id, s] of objects) {
      if (!seen.has(id)) { objectsGroup.remove(s.inst.root); s.inst.dispose(); objects.delete(id); }
    }
  }

  function applyObject(o: ObjectDoc, t: number) {
    const s = objects.get(o.id);
    if (!s) return;
    const r = s.inst.root;
    const pos = sampleVec3(o.tracks.position, t, o.transform.position);
    const rot = sampleVec3(o.tracks.rotation, t, o.transform.rotation);
    const scl = sampleVec3(o.tracks.scale, t, o.transform.scale);
    r.position.set(pos[0], pos[1], pos[2]);
    r.rotation.set(rot[0], rot[1], rot[2]);
    r.scale.set(scl[0], scl[1], scl[2]);
    r.visible = o.visible;
    s.inst.update(t, env);
  }

  function renderAt(t: number) {
    const L = doc.lighting;
    const az = L.sunAzimuth * DEG;
    const el = L.sunElevation * DEG;
    env.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
    sun.position.copy(env.sunDir).multiplyScalar(10);
    sun.intensity = L.sunIntensity;
    sun.color.set(L.color);
    ambient.intensity = L.ambient;
    env.pxScale = height / 1080;

    const c = doc.camera;
    const cp = sampleVec3(c.tracks.position, t, c.position);
    const ct = sampleVec3(c.tracks.target, t, c.target);
    camera.position.set(cp[0], cp[1], cp[2]);
    camera.lookAt(ct[0], ct[1], ct[2]);
    if (camera.fov !== c.fov) { camera.fov = c.fov; camera.updateProjectionMatrix(); }

    bg?.inst.update(t, env);
    particles?.inst.update(t, env);
    for (const o of doc.objects) applyObject(o, t);
    renderer.render(scene, camera);
  }

  const raycaster = new THREE.Raycaster();
  setDoc(initial);

  return {
    setDoc,
    renderAt,
    draw: () => renderer.render(scene, camera),
    resize(w, h) {
      height = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    pick(x, y) {
      raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
      for (const hit of raycaster.intersectObjects(objectsGroup.children, true)) {
        let o: THREE.Object3D | null = hit.object;
        while (o && o.userData.objectId === undefined) o = o.parent;
        if (o && o.visible) return String(o.userData.objectId);
      }
      return null;
    },
    objectRoot: (id) => objects.get(id)?.inst.root,
    scene,
    camera,
    renderer,
    gpuInfo() {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    },
    dispose() {
      clearAll();
      renderer.dispose();
    },
  };
}
