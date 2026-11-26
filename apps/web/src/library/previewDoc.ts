import { SCENE_TEMPLATES, defaultParams, getAssetDef, makeObject, type Params, type SceneDoc } from "@pms/shared";

/**
 * A small stand-alone scene that shows one code asset with given params.
 * Used by the Asset preview panel, Asset Review and thumbnail rendering.
 * `still` = settled look for thumbnails (no appear/fade/draw-on delay).
 * `bg` = background to show behind the asset (the user's preview background choice);
 * ignored when the asset itself is a background.
 */
export function previewDoc(base: string, params: Params = {}, still = false, bg?: SceneDoc["background"] | null): { doc: SceneDoc; loop: number; thumbAt: number } {
  const def = getAssetDef(base);
  const doc = SCENE_TEMPLATES.blank!.build("Preview");
  doc.id = "preview";
  doc.background = { asset: "solid", params: { color: "#0b0c10" }, locked: true };
  doc.camera = { position: [0, 0.4, 3.6], target: [0, 0, 0], fov: 35, roll: 0, tracks: {}, motion: null };
  const p = { ...defaultParams(base), ...params };
  let loop = 12;
  let thumbAt = 2;
  if (!def) return { doc, loop, thumbAt };

  if (def.category === "object" && def.space === "screen") {
    const settled: Params = still ? { appear: 0, fadeIn: 0, fadeOut: 0, drawOn: 0 } : { fadeOut: 0 };
    const obj = makeObject(base, def.name, { id: "preview", params: { ...p, ...settled } });
    if (base === "line") obj.transform.position = [-(Number(p.length) || 360) / 2, 0, 0];
    doc.objects = [obj];
    doc.duration = loop = 4;
  } else if (def.category === "object") {
    const ring = base === "ring";
    const s = ring ? 0.45 : 1;
    const spins = base !== "earth" && base !== "planet";
    const tilt = ring ? 1.2 : base === "robot" ? 0 : 0.3;
    if (base === "robot") doc.camera.position = [0, 0.3, 4.6];
    doc.objects = [makeObject(base, def.name, {
      id: "preview", params: p,
      transform: { position: [0, 0, 0], rotation: [tilt, 0, 0], scale: [s, s, s] },
      tracks: spins ? { rotation: [
        { t: 0, v: [tilt, 0, 0], ease: "linear" }, { t: 12, v: [tilt, Math.PI * 2, 0], ease: "linear" },
      ] } : {},
    })];
  } else if (def.category === "background") {
    doc.background = { asset: base, params: p, locked: false };
    doc.camera.tracks = { target: [{ t: 0, v: [0, 0, 0], ease: "linear" }, { t: 12, v: [2, 0.4, 0], ease: "linear" }] };
  } else if (def.category === "particles") {
    doc.particles = { enabled: true, asset: base, params: p };
  } else if (def.category === "camera") {
    // Camera moves are shown on the demo robot (not symmetric, so orbit/shake/zoom read clearly).
    doc.background = { asset: "solid", params: { color: "#15161c" }, locked: true };
    doc.objects = [makeObject("robot", "Demo robot", { id: "preview" })];
    doc.camera.position = [0, 0.3, 4.6];
    const start = Number(p.start) || 0;
    const dur = Number(p.duration) || 4;
    doc.duration = loop = Math.max(2, start + dur + 0.5);
    thumbAt = start + dur * 0.7;
    doc.camera.motion = { asset: base, params: p };
  }
  if (bg && def.category !== "background") doc.background = structuredClone(bg);
  doc.duration = Math.max(doc.duration, loop);
  return { doc, loop, thumbAt };
}
