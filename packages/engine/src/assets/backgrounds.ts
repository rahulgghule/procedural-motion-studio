import type * as THREE from "three";
import { STAR_FRAG, STAR_VERT } from "../scenes/earthDemo";
import { NOISE_GLSL } from "../shaders/noise";
import type { Rng } from "../rng";
import { disposeTree, flag, num, str, type AssetFactory } from "./types";

/** Seeded star shell shared by the starfield and nebula backgrounds. */
function makeStars(T: typeof THREE, rng: Rng, count: number) {
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  const bright = new Float32Array(count);
  const tint = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = rng.next() * 2 - 1;
    const th = rng.next() * Math.PI * 2;
    const r = rng.range(300, 600);
    const s = Math.sqrt(1 - u * u);
    pos.set([r * s * Math.cos(th), r * u, r * s * Math.sin(th)], i * 3);
    const big = rng.next() < 0.04;
    size[i] = big ? rng.range(2.6, 4.2) : rng.range(1.0, 2.2);
    phase[i] = rng.next();
    bright[i] = big ? rng.range(0.8, 1.0) : rng.range(0.25, 0.75);
    const warm = rng.next();
    tint.set([warm > 0.7 ? 1 : 0.85, 0.9, warm < 0.3 ? 1 : 0.85], i * 3);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(pos, 3));
  geo.setAttribute("aSize", new T.BufferAttribute(size, 1));
  geo.setAttribute("aPhase", new T.BufferAttribute(phase, 1));
  geo.setAttribute("aBright", new T.BufferAttribute(bright, 1));
  geo.setAttribute("aTint", new T.BufferAttribute(tint, 3));
  const mat = new T.ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG.replace("gl_FragColor = vec4(vColor * a, 1.0);", "gl_FragColor = vec4(vColor * a * uGain, 1.0);")
      .replace("varying vec3 vColor;", "varying vec3 vColor;\nuniform float uGain;"),
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uGain: { value: 1 } },
    blending: T.AdditiveBlending, transparent: true, depthWrite: false,
  });
  return { points: new T.Points(geo, mat), mat };
}

export const starfield: AssetFactory = (ctx, params) => {
  ctx.setClearColor("#000003");
  const { points, mat } = makeStars(ctx.THREE, ctx.rng, Math.round(num(params, "count", 3500)));
  let p = params;
  return {
    root: points,
    update(t, env) {
      mat.uniforms.uTime!.value = flag(p, "twinkle", true) ? t : 0;
      mat.uniforms.uScale!.value = env.pxScale;
      mat.uniforms.uGain!.value = num(p, "brightness", 1);
    },
    setParams(next) {
      if (next.count !== p.count) return false;
      p = next;
      return true;
    },
    dispose: () => disposeTree(points),
  };
};

const NEBULA_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const NEBULA_FRAG = /* glsl */ `
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uIntensity;
uniform vec3 uSeedOffset;
varying vec3 vDir;
${NOISE_GLSL}
void main() {
  vec3 d = normalize(vDir);
  float a = fbm(d * 1.6 + uSeedOffset);
  float b = fbm(d * 2.4 + uSeedOffset.yzx + 7.0);
  float mask = smoothstep(-0.15, 0.55, a);
  vec3 col = mix(uColorA, uColorB, smoothstep(-0.3, 0.5, b)) * mask;
  col += uColorB * pow(max(b, 0.0), 3.0) * 0.6;
  gl_FragColor = vec4(col * uIntensity * 0.95, 1.0);
}
`;

export const nebula: AssetFactory = (ctx, params) => {
  const { THREE, rng } = ctx;
  ctx.setClearColor("#000002");
  const root = new THREE.Group();
  const uniforms = {
    uColorA: { value: new THREE.Color() },
    uColorB: { value: new THREE.Color() },
    uIntensity: { value: 0.8 },
    uSeedOffset: { value: new THREE.Vector3(rng.range(-50, 50), rng.range(-50, 50), rng.range(-50, 50)) },
  };
  root.add(new THREE.Mesh(new THREE.SphereGeometry(900, 64, 48),
    new THREE.ShaderMaterial({ vertexShader: NEBULA_VERT, fragmentShader: NEBULA_FRAG, uniforms, side: THREE.BackSide, depthWrite: false })));
  const starCount = Math.round(num(params, "stars", 2500));
  const stars = starCount > 0 ? makeStars(THREE, rng.fork("stars"), starCount) : null;
  if (stars) root.add(stars.points);
  let p = params;
  const apply = () => {
    uniforms.uColorA.value.set(str(p, "colorA", "#5b2a86"));
    uniforms.uColorB.value.set(str(p, "colorB", "#1b6f8c"));
    uniforms.uIntensity.value = num(p, "intensity", 0.8);
  };
  apply();
  return {
    root,
    update(t, env) {
      if (stars) {
        stars.mat.uniforms.uTime!.value = t;
        stars.mat.uniforms.uScale!.value = env.pxScale;
      }
    },
    setParams(next) {
      if (next.stars !== p.stars) return false;
      p = next;
      apply();
      return true;
    },
    dispose: () => disposeTree(root),
  };
};

export const solid: AssetFactory = (ctx, params) => {
  const root = new ctx.THREE.Group();
  ctx.setClearColor(str(params, "color", "#0b0c10"));
  return {
    root,
    update() {},
    setParams(next) {
      ctx.setClearColor(str(next, "color", "#0b0c10"));
      return true;
    },
    dispose() {},
  };
};
