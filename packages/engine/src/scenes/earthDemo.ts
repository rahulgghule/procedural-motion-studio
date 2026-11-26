import type { SceneModule } from "../types";
import { NOISE_GLSL } from "../shaders/noise";

/**
 * v0.1 test scene: procedural Earth (oceans, continents, ice, city lights,
 * clouds, atmosphere) spinning in a seeded star field with a slow camera dolly.
 * No texture files: everything is generated from the seed, so it is license-free
 * and fully reproducible.
 */

const AXIAL_TILT = (23.4 * Math.PI) / 180;
const SPIN_SPEED = 0.22; // rad/s
const CLOUD_SPEED = 0.26; // rad/s (clouds drift slightly faster than the ground)
const DOLLY_SECONDS = 10;

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** Pure state at time t. Unit-tested for determinism. */
export function earthDemoState(t: number) {
  const d = smooth(t / DOLLY_SECONDS);
  return {
    earthRotationY: t * SPIN_SPEED,
    cloudRotationY: t * CLOUD_SPEED,
    cameraZ: 4.7 - 0.8 * d,
    cameraY: 0.35 - 0.25 * d,
    cameraX: -0.15 + 0.3 * d,
  };
}

export const EARTH_VERT = /* glsl */ `
varying vec3 vObjPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
void main() {
  vObjPos = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const EARTH_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform float uCity;
uniform vec3 uSeedOffset;
varying vec3 vObjPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
${NOISE_GLSL}
void main() {
  vec3 p = normalize(vObjPos);
  float h = fbm(p * 1.7 + uSeedOffset) + 0.15 * fbm(p * 6.0 + uSeedOffset * 1.3);
  float lat = abs(p.y);
  float sea = 0.03;

  vec3 deep = vec3(0.015, 0.07, 0.19);
  vec3 shallow = vec3(0.03, 0.22, 0.40);
  vec3 ocean = mix(deep, shallow, smoothstep(-0.30, sea, h));

  float dry = smoothstep(-0.1, 0.45, snoise(p * 2.4 + uSeedOffset.zxy)) * (1.0 - smoothstep(0.42, 0.68, lat));
  vec3 land = mix(vec3(0.10, 0.30, 0.09), vec3(0.60, 0.50, 0.30), dry * 0.85);
  land = mix(land, vec3(0.40, 0.34, 0.28), smoothstep(0.26, 0.48, h));
  float isLand = smoothstep(sea, sea + 0.015, h);
  vec3 col = mix(ocean, land, isLand);

  float ice = smoothstep(0.74, 0.82, lat + h * 0.08);
  col = mix(col, vec3(0.90, 0.94, 0.98), ice);

  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndl = dot(N, L);
  float day = smoothstep(-0.12, 0.22, ndl);

  vec3 lit = col * (0.025 + 1.15 * max(ndl, 0.0));
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 70.0) * (1.0 - isLand) * (1.0 - ice);
  lit += vec3(1.0, 0.94, 0.82) * spec * 0.55 * day;

  float cityMask = smoothstep(0.55, 0.78, snoise(p * 42.0 + uSeedOffset));
  float cityRegion = smoothstep(0.0, 0.35, fbm(p * 3.0 + uSeedOffset.yzx) + 0.15);
  float city = cityMask * cityRegion * isLand * (1.0 - ice);
  lit += vec3(1.0, 0.70, 0.32) * city * (1.0 - day) * 0.85 * uCity;

  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  lit += vec3(0.25, 0.52, 1.0) * rim * (0.15 + 0.6 * day);

  gl_FragColor = vec4(lit, 1.0);
}
`;

export const CLOUD_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSeedOffset;
varying vec3 vObjPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
${NOISE_GLSL}
void main() {
  vec3 p = normalize(vObjPos);
  float c = fbm(p * 2.8 + uSeedOffset * 0.7 + vec3(3.1, 0.0, 1.7));
  float a = smoothstep(0.02, 0.42, c) * 0.85;
  vec3 N = normalize(vWorldNormal);
  float ndl = dot(N, normalize(uSunDir));
  float light = 0.03 + 1.05 * max(ndl, 0.0);
  float vis = 0.12 + 0.88 * smoothstep(-0.25, 0.25, ndl);
  gl_FragColor = vec4(vec3(light), a * vis);
}
`;

export const ATMO_VERT = /* glsl */ `
varying vec3 vViewNormal;
varying vec3 vViewPos;
varying vec3 vWorldNormal;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  vViewNormal = normalize(normalMatrix * normal);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * mv;
}
`;

/** Back faces of a slightly larger sphere: 0 at the outer edge, brightest at Earth's limb. */
export const ATMO_FRAG = /* glsl */ `
uniform vec3 uSunDir;
varying vec3 vViewNormal;
varying vec3 vViewPos;
varying vec3 vWorldNormal;
void main() {
  float facing = dot(normalize(-vViewPos), normalize(vViewNormal));
  float k = clamp(-facing / 0.42, 0.0, 1.0);
  float intensity = pow(k, 1.8);
  float sunSide = 0.25 + 0.75 * clamp(dot(vWorldNormal, normalize(uSunDir)) + 0.45, 0.0, 1.0);
  gl_FragColor = vec4(vec3(0.30, 0.58, 1.0) * intensity * sunSide * 1.25, 1.0);
}
`;

export const STAR_VERT = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute float aBright;
attribute vec3 aTint;
uniform float uTime;
uniform float uScale;
varying vec3 vColor;
void main() {
  float tw = 0.72 + 0.28 * sin(uTime * (0.6 + aPhase * 1.8) + aPhase * 6.2831);
  vColor = aTint * aBright * tw;
  gl_PointSize = aSize * uScale;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const STAR_FRAG = /* glsl */ `
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor * a, 1.0);
}
`;

export const earthDemo: SceneModule = {
  id: "earth-demo",
  name: "Earth demo",
  duration: 10,
  setup(ctx) {
    const { THREE, scene, camera, rng } = ctx;
    const sunDir = new THREE.Vector3(-1.0, 0.25, 0.75).normalize();
    const seedRng = rng.fork("earth");
    const seedOffset = new THREE.Vector3(seedRng.range(-50, 50), seedRng.range(-50, 50), seedRng.range(-50, 50));

    // Earth group: tilt is fixed, spin is applied to the inner group.
    const tilt = new THREE.Group();
    tilt.rotation.z = AXIAL_TILT;
    scene.add(tilt);
    const spin = new THREE.Group();
    tilt.add(spin);

    const segs = ctx.quality === "final" ? 160 : 96;
    const earthGeo = new THREE.SphereGeometry(1, segs, Math.round(segs * 0.75));
    const earthMat = new THREE.ShaderMaterial({
      vertexShader: EARTH_VERT,
      fragmentShader: EARTH_FRAG,
      uniforms: { uSunDir: { value: sunDir }, uSeedOffset: { value: seedOffset }, uCity: { value: 1 } },
    });
    spin.add(new THREE.Mesh(earthGeo, earthMat));

    const cloudPivot = new THREE.Group();
    tilt.add(cloudPivot);
    const cloudGeo = new THREE.SphereGeometry(1.012, segs, Math.round(segs * 0.75));
    const cloudMat = new THREE.ShaderMaterial({
      vertexShader: EARTH_VERT,
      fragmentShader: CLOUD_FRAG,
      uniforms: { uSunDir: { value: sunDir }, uSeedOffset: { value: seedOffset } },
      transparent: true,
      depthWrite: false,
    });
    cloudPivot.add(new THREE.Mesh(cloudGeo, cloudMat));

    const atmoGeo = new THREE.SphereGeometry(1.09, 96, 72);
    const atmoMat = new THREE.ShaderMaterial({
      vertexShader: ATMO_VERT,
      fragmentShader: ATMO_FRAG,
      uniforms: { uSunDir: { value: sunDir } },
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    scene.add(new THREE.Mesh(atmoGeo, atmoMat));

    // Seeded star field on a far shell.
    const starRng = rng.fork("stars");
    const count = ctx.quality === "final" ? 4500 : 3000;
    const pos = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const phase = new Float32Array(count);
    const bright = new Float32Array(count);
    const tint = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = starRng.next() * 2 - 1;
      const th = starRng.next() * Math.PI * 2;
      const r = starRng.range(300, 600);
      const s = Math.sqrt(1 - u * u);
      pos[i * 3] = r * s * Math.cos(th);
      pos[i * 3 + 1] = r * u;
      pos[i * 3 + 2] = r * s * Math.sin(th);
      const big = starRng.next() < 0.04;
      size[i] = big ? starRng.range(2.6, 4.2) : starRng.range(1.0, 2.2);
      phase[i] = starRng.next();
      bright[i] = big ? starRng.range(0.8, 1.0) : starRng.range(0.25, 0.75);
      const warm = starRng.next();
      tint[i * 3] = warm > 0.7 ? 1.0 : 0.85;
      tint[i * 3 + 1] = 0.9;
      tint[i * 3 + 2] = warm < 0.3 ? 1.0 : 0.85;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    starGeo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    starGeo.setAttribute("aBright", new THREE.BufferAttribute(bright, 1));
    starGeo.setAttribute("aTint", new THREE.BufferAttribute(tint, 3));
    const starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      // Point size scales with output height so 4K export looks like the 1080p preview.
      uniforms: { uTime: { value: 0 }, uScale: { value: ctx.height / 1080 } },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    return {
      evaluate(t) {
        const s = earthDemoState(t);
        spin.rotation.y = s.earthRotationY;
        cloudPivot.rotation.y = s.cloudRotationY;
        camera.position.set(s.cameraX, s.cameraY, s.cameraZ);
        camera.lookAt(0, 0, 0);
        starMat.uniforms.uTime!.value = t;
      },
      resize(_w, h) {
        starMat.uniforms.uScale!.value = h / 1080;
      },
      dispose() {
        [earthGeo, cloudGeo, atmoGeo, starGeo].forEach((g) => g.dispose());
        [earthMat, cloudMat, atmoMat, starMat].forEach((m) => m.dispose());
      },
    };
  },
};
