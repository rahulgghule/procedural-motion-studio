import * as THREE from "three";
import { applyCameraMotion, sampleVec3, type ObjectDoc, type Params, type SceneDoc, type Space } from "@pms/shared";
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

export interface PickResult {
  id: string;
  space: Space;
}

export interface DocRuntime {
  /** Replace the scene document. Only what changed is rebuilt. */
  setDoc(doc: SceneDoc): void;
  /** Evaluate the scene at scene-local time t and draw it. Deterministic. */
  renderAt(t: number): void;
  /** Redraw the current state without evaluating (e.g. while a gizmo is moving an object). */
  draw(): void;
  resize(width: number, height: number): void;
  /** Topmost layer under normalized device coords (-1..1): 2D screen layers first, then 3D. */
  pick(ndcX: number, ndcY: number): PickResult | null;
  objectRoot(id: string): THREE.Object3D | undefined;
  /** 3D world scene + the scene camera (what the video shows). */
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** 2D screen-layer scene + its orthographic camera (1080-px-tall frame units). */
  readonly overlay: THREE.Scene;
  readonly overlayCamera: THREE.OrthographicCamera;
  readonly renderer: THREE.WebGLRenderer;
  gpuInfo(): string;
  dispose(): void;
}

interface Slot {
  asset: string;
  space: Space;
  params: string;
  inst: AssetInstance;
}

const DEG = Math.PI / 180;
const key = (p: Params) => JSON.stringify(p);

/**
 * Runtime for data-driven scenes (scene.json). The picture is a pure function
 * of (doc, t, size). Two passes: the 3D world through the scene camera, then
 * 2D screen layers through an orthographic camera locked to the frame.
 * Objects get their own seeded RNG (seed + object id).
 */
export function createDocRuntime(opts: DocRuntimeOptions, initial: SceneDoc): DocRuntime {
  const renderer = new THREE.WebGLRenderer({
    canvas: opts.canvas, antialias: true, alpha: false,
    preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false, powerPreference: "high-performance",
  });
  renderer.setPixelRatio(1);
  renderer.setSize(opts.width, opts.height, false);
  renderer.autoClear = false;
  renderer.getContext().disable(renderer.getContext().DITHER);

  let height = opts.height;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, opts.width / opts.height, 0.05, 3000);
  const overlay = new THREE.Scene();
  // Far in front of the z=0 layers so ray picks (layers, 2D gizmo handles) start outside every shape.
  const overlayCamera = new THREE.OrthographicCamera(-960, 960, 540, -540, 1, 2000);
  overlayCamera.position.z = 1000;
  const setOverlayFrame = (w: number, h: number) => {
    const halfW = (1080 * (w / h)) / 2;
    overlayCamera.left = -halfW;
    overlayCamera.right = halfW;
    overlayCamera.top = 540;
    overlayCamera.bottom = -540;
    overlayCamera.updateProjectionMatrix();
  };
  setOverlayFrame(opts.width, opts.height);

  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  const ambient = new THREE.AmbientLight(0xffffff, 0.12);
  scene.add(sun, sun.target, ambient);
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);
  const env: AssetEnv = { sunDir: new THREE.Vector3(1, 0, 0), pxScale: height / 1080, duration: initial.duration };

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
  const parentOf = (space: Space) => (space === "screen" ? overlay : worldGroup);

  /** Create, update in place, or rebuild one asset slot. */
  function sync(slot: Slot | null, asset: string, params: Params, label: string, parent: THREE.Object3D, space: Space = "world"): Slot | null {
    const impl = ASSET_IMPL[asset];
    const remove = (s: Slot) => { s.inst.root.parent?.remove(s.inst.root); s.inst.dispose(); };
    if (!impl) { if (slot) remove(slot); return null; }
    const pk = key(params);
    if (slot && slot.asset === asset && slot.space === space) {
      if (slot.params === pk) return slot;
      if (slot.inst.setParams?.(params)) return { ...slot, params: pk };
    }
    if (slot) remove(slot);
    const inst = impl(ctxFor(label), params);
    parent.add(inst.root);
    return { asset, space, params: pk, inst };
  }

  function clearAll() {
    for (const s of objects.values()) { s.inst.root.parent?.remove(s.inst.root); s.inst.dispose(); }
    objects.clear();
    if (bg) { scene.remove(bg.inst.root); bg.inst.dispose(); bg = null; }
    if (particles) { scene.remove(particles.inst.root); particles.inst.dispose(); particles = null; }
  }

  function setDoc(next: SceneDoc) {
    doc = next;
    env.duration = next.duration;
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
    next.objects.forEach((o, index) => {
      seen.add(o.id);
      const space = o.space ?? "world";
      const s = sync(objects.get(o.id) ?? null, o.asset, o.params, `obj:${o.id}`, parentOf(space), space);
      if (s) {
        s.inst.root.userData.objectId = o.id;
        // Layer order: later layers draw on top (matters for 2D screen layers).
        s.inst.root.traverse((c) => { c.renderOrder = index; });
        objects.set(o.id, s);
      } else objects.delete(o.id);
    });
    for (const [id, s] of objects) {
      if (!seen.has(id)) { s.inst.root.parent?.remove(s.inst.root); s.inst.dispose(); objects.delete(id); }
    }
  }

  function applyObject(o: ObjectDoc, t: number) {
    const s = objects.get(o.id);
    if (!s) return;
    const r = s.inst.root;
    const pos = sampleVec3(o.tracks.position, t, o.transform.position);
    const rot = sampleVec3(o.tracks.rotation, t, o.transform.rotation);
    const scl = sampleVec3(o.tracks.scale, t, o.transform.scale);
    if (s.space === "screen") {
      // 2D: x/y in frame pixels, rotation around the view axis only, flat scale.
      r.position.set(pos[0], pos[1], 0);
      r.rotation.set(0, 0, rot[2]);
      r.scale.set(scl[0], scl[1], 1);
    } else {
      r.position.set(pos[0], pos[1], pos[2]);
      r.rotation.set(rot[0], rot[1], rot[2]);
      r.scale.set(scl[0], scl[1], scl[2]);
    }
    r.visible = o.visible;
    s.inst.update(t, env);
  }

  function draw() {
    renderer.clear();
    renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(overlay, overlayCamera);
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

    // Camera: base pose or keyframes, then the camera-motion code, then roll.
    const c = doc.camera;
    const pose = applyCameraMotion(c.motion, t, {
      position: sampleVec3(c.tracks.position, t, c.position),
      target: sampleVec3(c.tracks.target, t, c.target),
      fov: c.fov,
    });
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    camera.up.set(0, 1, 0);
    camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
    if (c.roll) camera.rotateZ(c.roll * DEG);
    if (camera.fov !== pose.fov) { camera.fov = pose.fov; camera.updateProjectionMatrix(); }

    if (bg) {
      // A locked background follows the camera, so it stays still on screen when the camera moves.
      if (doc.background.locked !== false) { bg.inst.root.position.copy(camera.position); bg.inst.root.quaternion.copy(camera.quaternion); }
      else { bg.inst.root.position.set(0, 0, 0); bg.inst.root.quaternion.identity(); }
      bg.inst.update(t, env);
    }
    particles?.inst.update(t, env);
    for (const o of doc.objects) applyObject(o, t);
    draw();
  }

  const raycaster = new THREE.Raycaster();
  setDoc(initial);

  const findId = (o: THREE.Object3D | null) => {
    while (o && o.userData.objectId === undefined) o = o.parent;
    return o && o.visible ? String(o.userData.objectId) : null;
  };

  return {
    setDoc,
    renderAt,
    draw,
    resize(w, h) {
      height = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      setOverlayFrame(w, h);
    },
    pick(x, y) {
      const ndc = new THREE.Vector2(x, y);
      raycaster.setFromCamera(ndc, overlayCamera);
      const hits2d = raycaster.intersectObjects(overlay.children, true).filter((h) => h.object.visible);
      hits2d.sort((a, b) => b.object.renderOrder - a.object.renderOrder);
      for (const h of hits2d) { const id = findId(h.object); if (id) return { id, space: "screen" }; }
      raycaster.setFromCamera(ndc, camera);
      for (const h of raycaster.intersectObjects(worldGroup.children, true)) { const id = findId(h.object); if (id) return { id, space: "world" }; }
      return null;
    },
    objectRoot: (id) => objects.get(id)?.inst.root,
    scene,
    camera,
    overlay,
    overlayCamera,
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
