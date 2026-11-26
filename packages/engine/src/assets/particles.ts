import { disposeTree, num, str, type AssetFactory } from "./types";

const DUST_VERT = /* glsl */ `
attribute vec3 aVel;
attribute float aSize;
uniform float uTime;
uniform float uSpeed;
uniform float uSpread;
uniform float uSize;
uniform float uScale;
varying float vFade;
void main() {
  // Deterministic drift: position is a pure function of time (wraps inside the box).
  vec3 p = mod(position + aVel * uTime * uSpeed + uSpread * 0.5, uSpread) - uSpread * 0.5;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vFade = smoothstep(uSpread * 0.5, uSpread * 0.3, length(p));
  gl_PointSize = aSize * uSize * uScale * (4.0 / max(1.0, -mv.z));
  gl_Position = projectionMatrix * mv;
}
`;
const DUST_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vFade;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * vFade * 0.8;
  gl_FragColor = vec4(uColor * a, 1.0);
}
`;

/** Drifting seeded dust particles. */
export const dust: AssetFactory = (ctx, params) => {
  const { THREE, rng } = ctx;
  const count = Math.round(num(params, "count", 800));
  const pos = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  const size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos.set([rng.range(-10, 10), rng.range(-10, 10), rng.range(-10, 10)], i * 3);
    vel.set([rng.range(-1, 1), rng.range(-0.4, 0.4), rng.range(-1, 1)], i * 3);
    size[i] = rng.range(0.5, 1.5);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aVel", new THREE.BufferAttribute(vel, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  const uniforms = {
    uTime: { value: 0 }, uSpeed: { value: 0.15 }, uSpread: { value: 6 }, uSize: { value: 2 }, uScale: { value: 1 },
    uColor: { value: new THREE.Color() },
  };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, uniforms, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  points.frustumCulled = false;
  let p = params;
  const apply = () => {
    uniforms.uSpeed.value = num(p, "speed", 0.15);
    uniforms.uSpread.value = num(p, "spread", 6);
    uniforms.uSize.value = num(p, "size", 2);
    uniforms.uColor.value.set(str(p, "color", "#9fd8ff"));
  };
  apply();
  return {
    root: points,
    update(t, env) {
      uniforms.uTime.value = t;
      uniforms.uScale.value = env.pxScale;
    },
    setParams(next) {
      if (next.count !== p.count) return false;
      p = next;
      apply();
      return true;
    },
    dispose: () => disposeTree(points),
  };
};
