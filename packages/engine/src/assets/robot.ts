import type * as THREE from "three";
import { disposeTree, flag, num, str, type AssetFactory } from "./types";

/**
 * Demo robot: a rigged chibi armour robot built only from code primitives (ported from the
 * owner's demo model). Used as the default subject for camera-move previews. Bones are plain
 * groups; poses are pure functions of time, so every frame is deterministic.
 */
type Pose = Record<string, number>;
const REST: Pose = {
  "root.y": 0, "root.sy": 1, "root.rz": 0, "spine.rx": 0, "head.rx": 0, "head.ry": 0, "head.rz": 0,
  "shL.rx": 0, "shL.rz": -0.25, "shR.rx": 0, "shR.rz": 0.25, "legL.rx": 0, "legR.rx": 0, "fist.d": 0, "eye.s": 1,
};
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const c = clamp01(x); return c * c * (3 - 2 * c); };
const mix = (a: Pose, b: Pose, w: number): Pose => {
  const o: Pose = { ...a };
  for (const k in b) o[k] = (a[k] ?? 0) + (b[k]! - (a[k] ?? 0)) * w;
  return o;
};

const ACTIONS: Record<string, (t: number) => Pose> = {
  idle: (t) => ({ ...REST, "head.ry": Math.sin(t * 0.7) * 0.3, "head.rz": Math.sin(t * 0.9) * 0.06, "root.sy": 1 + Math.sin(t * 2) * 0.012,
    "shL.rz": -0.25 - Math.sin(t * 2) * 0.04, "shR.rz": 0.25 + Math.sin(t * 2) * 0.04 }),
  wave: (t) => ({ ...REST, "shR.rz": 2.6 + Math.sin(t * 9) * 0.28, "shR.rx": -0.15, "head.rz": 0.14, "root.y": Math.abs(Math.sin(t * 3)) * 0.06, "head.ry": 0.2 }),
  hug: (t) => {
    const p = t % 3.8;
    const open: Pose = { ...REST, "shL.rz": -1.7, "shR.rz": 1.7, "shL.rx": -0.5, "shR.rx": -0.5, "head.rz": 0.1 };
    const hold: Pose = { ...REST, "shL.rz": 0.4, "shR.rz": -0.4, "shL.rx": -1.35, "shR.rx": -1.35, "root.sy": 0.96 + Math.sin(t * 4) * 0.01,
      "head.rz": 0.18, "head.rx": 0.1, "root.rz": Math.sin(t * 2.5) * 0.05 };
    if (p < 0.9) return mix(REST, open, ease(p / 0.3));
    if (p < 3.1) return mix(open, hold, ease((p - 0.9) / 0.35));
    return mix(hold, REST, ease((p - 3.1) / 0.4));
  },
  rocket: (t) => {
    const p = t % 3;
    if (p < 0.6) return { ...REST, "shR.rx": 0.7 * ease(p / 0.6), "shR.rz": 0.45, "spine.rx": -0.12, "root.sy": 0.97 };
    const wind = ease((p - 0.6) / 0.12);
    return { ...REST, "shR.rx": 0.7 + (-1.57 - 0.7) * wind, "shR.rz": 0.45 + (0.05 - 0.45) * wind, "spine.rx": 0.1,
      "fist.d": p < 0.9 ? 3 * ease((p - 0.6) / 0.3) : p < 1.7 ? 3 : 3 * (1 - ease((p - 1.7) / 0.6)) };
  },
  jump: (t) => {
    const ph = (t * 1.3) % 1;
    const air = ease((ph - 0.12) / 0.06) * (1 - ease((ph - 0.86) / 0.06));
    return { ...REST, "root.y": Math.sin(ph * Math.PI) * 0.9,
      "root.sy": 1 - 0.13 * Math.max(0, 1 - ph / 0.15) - 0.13 * Math.max(0, (ph - 0.85) / 0.15) + 0.07 * Math.sin(ph * Math.PI),
      "shL.rz": -0.4 - 2.1 * air, "shR.rz": 0.4 + 2.1 * air, "legL.rx": -0.5 * air, "legR.rx": -0.5 * air, "head.rx": 0.1 - 0.25 * air };
  },
  walk: (t) => {
    const w = t * 6;
    return { ...REST, "legL.rx": Math.sin(w) * 0.7, "legR.rx": -Math.sin(w) * 0.7, "shL.rx": -Math.sin(w) * 0.6, "shR.rx": Math.sin(w) * 0.6,
      "root.rz": Math.sin(w) * 0.08, "root.y": Math.abs(Math.sin(w)) * 0.12, "head.rz": -Math.sin(w) * 0.05 };
  },
  sleep: (t) => ({ ...REST, "head.rx": 0.7, "spine.rx": 0.18, "shL.rz": -0.1, "shR.rz": 0.1, "shL.rx": 0.1, "shR.rx": 0.1,
    "root.sy": 0.96 + Math.sin(t * 1.2) * 0.012, "eye.s": 0.12 }),
};

export const robot: AssetFactory = (ctx, params) => {
  const { THREE } = ctx;
  let p = params;
  const seg = ctx.quality === "final" ? 1.5 : 1;
  const root = new THREE.Group();
  // Model is ~3.95 units tall with its feet at y=0; scale it to ~2 units and centre it on the origin.
  const model = new THREE.Group();
  model.scale.setScalar(0.5);
  model.position.y = -0.98;
  root.add(model);
  const fill = new THREE.HemisphereLight(0xffffff, 0x8a7fa0, 0.9);
  root.add(fill);

  const P = (c: string, r = 0.3) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const body = P("#e8452a"), accent = P("#6c3bb5"), face = P("#fff2dc", 0.5), grey = P("#55575f", 0.45), silver = P("#c9ccd2", 0.3);
  const black = P("#050505", 0.2), white = P("#ffffff", 0.2);
  const flame = new THREE.MeshBasicMaterial({ color: 0xffa030 });
  const outM = new THREE.MeshBasicMaterial({ color: 0x1d1128, side: THREE.BackSide });
  const outlines: THREE.Mesh[] = [];

  const S = (r: number) => new THREE.SphereGeometry(r, Math.round(32 * seg), Math.round(24 * seg));
  const C = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, Math.round(24 * seg));
  function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ol = 0.035) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    parent.add(m);
    if (ol) { const o = new THREE.Mesh(geo, outM); o.scale.setScalar(1 + ol); m.add(o); outlines.push(o); }
    return m;
  }
  const bone = (parent: THREE.Object3D, x: number, y: number, z: number) => { const b = new THREE.Group(); b.position.set(x, y, z); parent.add(b); return b; };

  // ---- skeleton ----
  const rig = bone(model, 0, 0, 0);
  const hips = bone(rig, 0, 1.05, 0);
  const spine = bone(hips, 0, 0.5, 0);
  const head = bone(spine, 0, 0.8, 0);
  const shL = bone(spine, -1.0, 0.4, 0), shR = bone(spine, 1.0, 0.4, 0);
  const handL = bone(shL, 0, -0.85, 0), fist = bone(shR, 0, -0.85, 0);
  const legL = bone(hips, -0.5, 0, 0), legR = bone(hips, 0.5, 0, 0);
  const footL = bone(legL, 0, -0.65, 0.05), footR = bone(legR, 0, -0.65, 0.05);

  // ---- body ----
  add(spine, S(0.9), body, 0, 0.05, 0, 1.1, 0.98, 0.98);
  add(spine, S(0.68), face, 0, -0.02, 0.6, 1, 1.1, 0.55);
  add(spine, new THREE.TorusGeometry(0.72, 0.08, 12, 40), accent, 0, -0.42, 0, 1.12, 0.92, 1).rotation.x = Math.PI / 2;
  // Brand patch on the chest (canvas texture; skipped where there is no DOM).
  let logoTex: THREE.CanvasTexture | null = null;
  let logo: THREE.Mesh | null = null;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 320; c.height = 200;
    const g = c.getContext("2d");
    if (g) {
      g.fillStyle = "#6c3bb5";
      g.beginPath();
      if (g.roundRect) g.roundRect(8, 8, 304, 184, 46); else g.rect(8, 8, 304, 184);
      g.fill();
      g.lineWidth = 7; g.strokeStyle = "#fff2dc"; g.stroke();
      g.fillStyle = "#fff"; g.font = "italic bold 84px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("Extral", 160, 104);
      logoTex = new THREE.CanvasTexture(c);
      logoTex.anisotropy = 8;
      const mat = new THREE.MeshStandardMaterial({ map: logoTex, roughness: 0.4, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      logo = new THREE.Mesh(new THREE.SphereGeometry(0.695, 32, 20, Math.PI / 2 + 0.1, 0.8, 0.85, 0.4), mat);
      logo.position.set(0, -0.02, 0.6);
      logo.scale.set(1, 1.1, 0.55);
      spine.add(logo);
    }
  }

  // ---- head ----
  const hg = bone(head, 0, 0.7, 0);
  add(hg, S(0.95), body, 0, 0, 0, 1.05, 0.95, 1);
  add(hg, new THREE.ConeGeometry(0.13, 0.55, 16), body, 0.8, 0.55, -0.5).rotation.set(-0.5, 0, -1.0);
  add(hg, S(0.75), face, 0, 0.02, 0.68, 1, 0.62, 0.4);
  add(hg, S(0.55), body, 0, -0.42, 0.7, 1, 0.38, 0.45);
  for (const s of [-1, 1]) add(hg, C(0.05, 0.5), body, s * 0.34, 0.32, 0.93, 1, 1, 1, 0.05).rotation.z = Math.PI / 2 + s * 0.28;
  const eyes = bone(hg, 0, 0, 0);
  for (const s of [-1, 1]) add(eyes, S(0.12), black, s * 0.33, 0, 0.93, 1, 1.1, 0.5, 0);
  add(eyes, C(0.022, 0.66), black, 0, 0, 0.96, 1, 1, 1, 0).rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) { add(hg, S(0.42), accent, s * 1.0, 0, 0, 0.5, 1, 1); add(hg, S(0.09), white, s * 1.1, 0.2, 0.2, 0.5, 1, 0.7, 0); }
  add(hg, S(0.1), white, -0.3, 0.62, 0.62, 1, 0.6, 0.5, 0);

  // ---- arms + hands ----
  for (const [sh, side] of [[shL, -1], [shR, 1]] as const) {
    add(sh, S(0.4), accent, 0, 0.02, 0, 1, 0.9, 1);
    add(sh, C(0.27, 0.75), body, 0, -0.4, 0);
    add(sh, S(0.28), body, 0, -0.1, 0);
    if (side > 0) {
      add(sh, new THREE.CylinderGeometry(0.16, 0.16, 0.08, 24), silver, 0.3, -0.45, 0).rotation.z = Math.PI / 2;
      add(sh, new THREE.ConeGeometry(0.2, 0.55, 16), body, 0.3, -0.2, -0.1).rotation.z = -0.5;
    }
  }
  for (const h of [handL, fist]) {
    add(h, C(0.31, 0.2), accent, 0, 0.2, 0);
    add(h, S(0.34), grey, 0, -0.08, 0, 1, 0.95, 1);
    for (let i = 0; i < 3; i++) add(h, new THREE.BoxGeometry(0.5, 0.07, 0.12), black, 0, -0.2 + i * 0.12, 0.28, 1, 1, 1, 0);
  }
  const jet = add(fist, new THREE.ConeGeometry(0.2, 0.6, 16), flame, 0, 0.7, 0, 1, 1, 1, 0);
  jet.visible = false;

  // ---- legs ----
  for (const [l, f] of [[legL, footL], [legR, footR]] as const) {
    add(l, C(0.4, 0.6), body, 0, -0.32, 0);
    add(l, S(0.16), accent, 0, -0.15, 0.36);
    add(f, S(0.4), grey, 0, -0.12, 0.2, 1.15, 0.7, 1.5);
  }

  const apply = () => {
    body.color.set(str(p, "bodyColor", "#e8452a"));
    accent.color.set(str(p, "accentColor", "#6c3bb5"));
    face.color.set(str(p, "faceColor", "#fff2dc"));
    const ol = flag(p, "outline", true);
    for (const o of outlines) o.visible = ol;
    if (logo) logo.visible = flag(p, "logo", true);
    fill.intensity = num(p, "fill", 0.9);
  };
  apply();

  return {
    root,
    update(t) {
      const lt = t * num(p, "speed", 1);
      const act = ACTIONS[str(p, "action", "idle")] ?? ACTIONS.idle!;
      const c = act(Math.max(0, lt));
      rig.position.set(0, c["root.y"]!, 0);
      rig.rotation.set(0, 0, c["root.rz"]!);
      const sy = c["root.sy"]!;
      rig.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
      spine.rotation.set(c["spine.rx"]!, 0, 0);
      head.rotation.set(c["head.rx"]!, c["head.ry"]!, c["head.rz"]!);
      shL.rotation.set(c["shL.rx"]!, 0, c["shL.rz"]!);
      shR.rotation.set(c["shR.rx"]!, 0, c["shR.rz"]!);
      legL.rotation.x = c["legL.rx"]!;
      legR.rotation.x = c["legR.rx"]!;
      const d = c["fist.d"]!;
      fist.position.y = -0.85 - d;
      jet.visible = d > 0.15;
      jet.scale.set(1, Math.max(0.01, Math.min(1, d / 1.5)), 1);
      fist.rotation.y = d > 0.05 ? lt * 20 : 0;
      // Blink every 3.4 s.
      const ph = lt % 3.4;
      const blink = ph > 3.2 ? 1 - Math.sin(((ph - 3.2) / 0.2) * Math.PI) * 0.9 : 1;
      eyes.scale.y = Math.max(0.08, blink * c["eye.s"]!);
    },
    setParams(next) { p = next; apply(); return true; },
    dispose: () => { logoTex?.dispose(); flame.dispose(); outM.dispose(); disposeTree(root); },
  };
};
