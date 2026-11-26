import type * as THREE from "three";
import { ATMO_FRAG, ATMO_VERT, CLOUD_FRAG, EARTH_FRAG, EARTH_VERT } from "../scenes/earthDemo";
import { NOISE_GLSL } from "../shaders/noise";
import { disposeTree, flag, num, str, type AssetFactory } from "./types";

const DEG = Math.PI / 180;

/** Procedural Earth: tilt group → spin (surface) + cloud layer + atmosphere. */
export const earth: AssetFactory = (ctx, params) => {
  const { THREE, rng } = ctx;
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);
  const spin = new THREE.Group();
  tilt.add(spin);
  const seedOffset = new THREE.Vector3(rng.range(-50, 50), rng.range(-50, 50), rng.range(-50, 50));
  const sunDir = new THREE.Vector3(1, 0, 0);
  const segs = ctx.quality === "final" ? 160 : 96;

  const earthMat = new THREE.ShaderMaterial({
    vertexShader: EARTH_VERT, fragmentShader: EARTH_FRAG,
    uniforms: { uSunDir: { value: sunDir }, uSeedOffset: { value: seedOffset }, uCity: { value: 1 } },
  });
  spin.add(new THREE.Mesh(new THREE.SphereGeometry(1, segs, Math.round(segs * 0.75)), earthMat));

  const cloudPivot = new THREE.Group();
  tilt.add(cloudPivot);
  const cloudMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.012, segs, Math.round(segs * 0.75)),
    new THREE.ShaderMaterial({
      vertexShader: EARTH_VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthWrite: false,
      uniforms: { uSunDir: { value: sunDir }, uSeedOffset: { value: seedOffset } },
    }),
  );
  cloudPivot.add(cloudMesh);

  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(1.09, 96, 72),
    new THREE.ShaderMaterial({
      vertexShader: ATMO_VERT, fragmentShader: ATMO_FRAG, side: THREE.BackSide, blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, uniforms: { uSunDir: { value: sunDir } },
    }),
  );
  root.add(atmo);

  let p = params;
  const apply = () => {
    tilt.rotation.z = num(p, "tilt", 23.4) * DEG;
    cloudMesh.visible = flag(p, "clouds", true);
    atmo.visible = flag(p, "atmosphere", true);
    earthMat.uniforms.uCity!.value = flag(p, "cityLights", true) ? 1 : 0;
  };
  apply();

  return {
    root,
    update(t, env) {
      sunDir.copy(env.sunDir);
      spin.rotation.y = t * num(p, "spinSpeed", 0.22);
      cloudPivot.rotation.y = t * num(p, "cloudSpeed", 0.26);
    },
    setParams(next) { p = next; apply(); return true; },
    dispose: () => disposeTree(root),
  };
};

const PLANET_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSeedOffset;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uRough;
varying vec3 vObjPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
${NOISE_GLSL}
void main() {
  vec3 p = normalize(vObjPos);
  float n = fbm(p * uRough + uSeedOffset);
  float crater = smoothstep(0.55, 0.75, snoise(p * uRough * 2.5 + uSeedOffset.zxy));
  vec3 col = mix(uColorB, uColorA, smoothstep(-0.35, 0.45, n));
  col *= 1.0 - 0.25 * crater;
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndl = dot(N, normalize(uSunDir));
  vec3 lit = col * (0.03 + 1.1 * max(ndl, 0.0));
  lit += col * pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.25 * smoothstep(-0.2, 0.3, ndl);
  gl_FragColor = vec4(lit, 1.0);
}
`;

/** Procedural rocky planet / moon. */
export const planet: AssetFactory = (ctx, params) => {
  const { THREE, rng } = ctx;
  const root = new THREE.Group();
  const spin = new THREE.Group();
  root.add(spin);
  const sunDir = new THREE.Vector3(1, 0, 0);
  const uniforms = {
    uSunDir: { value: sunDir },
    uSeedOffset: { value: new THREE.Vector3(rng.range(-50, 50), rng.range(-50, 50), rng.range(-50, 50)) },
    uColorA: { value: new THREE.Color() },
    uColorB: { value: new THREE.Color() },
    uRough: { value: 3 },
  };
  const segs = ctx.quality === "final" ? 128 : 80;
  spin.add(new THREE.Mesh(new THREE.SphereGeometry(1, segs, Math.round(segs * 0.75)),
    new THREE.ShaderMaterial({ vertexShader: EARTH_VERT, fragmentShader: PLANET_FRAG, uniforms })));
  let p = params;
  const apply = () => {
    uniforms.uColorA.value.set(str(p, "colorA", "#8a7f74"));
    uniforms.uColorB.value.set(str(p, "colorB", "#3e3934"));
    uniforms.uRough.value = num(p, "roughness", 3);
  };
  apply();
  return {
    root,
    update(t, env) {
      sunDir.copy(env.sunDir);
      spin.rotation.y = t * num(p, "spinSpeed", 0.15);
    },
    setParams(next) { p = next; apply(); return true; },
    dispose: () => disposeTree(root),
  };
};

/** Standard-material primitives (lit by the scene's sun + ambient light). */
function primitive(make: (THREE_: typeof THREE, p: Record<string, unknown>) => THREE.BufferGeometry, rebuildKeys: string[] = []): AssetFactory {
  return (ctx, params) => {
    const { THREE } = ctx;
    const root = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(make(THREE, params), mat);
    root.add(mesh);
    let p = params;
    const apply = () => {
      mat.color.set(str(p, "color", "#2ec4d6"));
      mat.metalness = num(p, "metalness", 0.1);
      mat.roughness = num(p, "roughness", 0.5);
      mat.wireframe = flag(p, "wireframe", false);
    };
    apply();
    return {
      root,
      update() {},
      setParams(next) {
        if (rebuildKeys.some((k) => next[k] !== p[k])) return false;
        p = next;
        apply();
        return true;
      },
      dispose: () => disposeTree(root),
    };
  };
}

export const sphere = primitive((T) => new T.SphereGeometry(1, 64, 48));
export const box = primitive((T) => new T.BoxGeometry(1.4, 1.4, 1.4));
export const torus = primitive((T, p) => new T.TorusGeometry(1, typeof p.tube === "number" ? p.tube : 0.3, 32, 128), ["tube"]);

/** Thin glowing ring (orbit path). Lies in the XY plane; rotate X 90° for a flat orbit. */
export const ring: AssetFactory = (ctx, params) => {
  const { THREE } = ctx;
  const root = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const geo = new THREE.TorusGeometry(num(params, "radius", 2), num(params, "thickness", 0.01), 8, 256);
  root.add(new THREE.Mesh(geo, mat));
  let p = params;
  const apply = () => {
    mat.color.set(str(p, "color", "#2ec4d6"));
    mat.opacity = num(p, "opacity", 0.8);
  };
  apply();
  return {
    root,
    update() {},
    setParams(next) {
      if (next.radius !== p.radius || next.thickness !== p.thickness) return false;
      p = next;
      apply();
      return true;
    },
    dispose: () => disposeTree(root),
  };
};
