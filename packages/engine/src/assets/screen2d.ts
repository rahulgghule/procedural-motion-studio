import type { Params } from "@pms/shared";
import { flag, num, str, type AssetCtx, type AssetEnv, type AssetFactory, type AssetInstance } from "./types";

/**
 * 2D layers (screen space). Units are pixels of a 1080-px-tall frame, origin at
 * the frame centre, +y up. They are drawn in a separate pass with an
 * orthographic camera, so camera moves never distort them. All animation
 * (appear, fades, draw-on) is computed from t in code.
 */

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Opacity from the shared timing params at time t. */
export function layerAlpha(p: Params, t: number, duration: number): number {
  const appear = num(p, "appear", 0);
  if (t < appear) return 0;
  const fi = num(p, "fadeIn", 0);
  const fo = num(p, "fadeOut", 0);
  const a = fi > 0 ? clamp01((t - appear) / fi) : 1;
  const b = fo > 0 ? clamp01((duration - t) / fo) : 1;
  return num(p, "opacity", 1) * a * b;
}

/**
 * A plane showing a canvas drawing, redrawn at output resolution (pxScale) so
 * text and outlines stay crisp in 4K. `draw` returns the drawing size in px.
 */
function canvasLayer(
  ctx: AssetCtx,
  params: Params,
  draw: (g: CanvasRenderingContext2D, p: Params, s: number, measureOnly: boolean) => { w: number; h: number; ox: number; oy: number },
): AssetInstance {
  const { THREE } = ctx;
  const root = new THREE.Group();
  const canvas = document.createElement("canvas");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  root.add(mesh);
  let p = params;
  let scale = 0;

  const redraw = (s: number) => {
    scale = s;
    const g = canvas.getContext("2d")!;
    const m = draw(g, p, s, true);
    canvas.width = Math.max(2, Math.ceil(m.w * s));
    canvas.height = Math.max(2, Math.ceil(m.h * s));
    draw(g, p, s, false);
    tex.needsUpdate = true;
    mesh.scale.set(m.w, m.h, 1);
    mesh.position.set(m.ox, m.oy, 0);
  };
  redraw(1);
  // Redraw once web fonts are ready (text drawn before that uses a fallback font).
  void document.fonts?.ready.then(() => redraw(scale || 1));

  return {
    root,
    update(t: number, env: AssetEnv) {
      const s = Math.max(1, env.pxScale);
      if (Math.abs(s - scale) > 1e-3) redraw(s);
      mat.opacity = layerAlpha(p, t, env.duration);
      mesh.visible = mat.opacity > 0.001;
    },
    setParams(next) { p = next; redraw(scale || 1); return true; },
    dispose() { tex.dispose(); mat.dispose(); mesh.geometry.dispose(); },
  };
}

const FONT = '"Inter", "Segoe UI", system-ui, sans-serif';

export const text: AssetFactory = (ctx, params) =>
  canvasLayer(ctx, params, (g, p, s, measureOnly) => {
    const size = num(p, "size", 72);
    const weight = flag(p, "bold", true) ? 700 : 400;
    const content = str(p, "text", "Your title") || " ";
    const lines = content.split("\n");
    const ls = num(p, "letterSpacing", 0);
    const font = `${weight} ${size * s}px ${FONT}`;
    g.font = font;
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${ls * s}px`;
    const lineH = size * 1.25;
    const widths = lines.map((l) => g.measureText(l).width / s);
    const pad = size * 0.25;
    const w = Math.max(...widths, 1) + pad * 2;
    const h = lineH * lines.length + pad;
    const align = str(p, "align", "center");
    const ox = align === "left" ? w / 2 - pad : align === "right" ? -w / 2 + pad : 0;
    if (!measureOnly) {
      g.clearRect(0, 0, g.canvas.width, g.canvas.height);
      g.font = font;
      (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${ls * s}px`;
      g.fillStyle = str(p, "color", "#ffffff");
      g.textBaseline = "middle";
      g.textAlign = align as CanvasTextAlign;
      const x = align === "left" ? pad * s : align === "right" ? (w - pad) * s : (w / 2) * s;
      lines.forEach((l, i) => g.fillText(l, x, (pad / 2 + lineH * (i + 0.5)) * s));
    }
    return { w, h, ox, oy: 0 };
  });

function shapeLayer(kind: "rect" | "circle"): AssetFactory {
  return (ctx, params) =>
    canvasLayer(ctx, params, (g, p, s, measureOnly) => {
      const sw = num(p, "strokeWidth", 2);
      const w0 = kind === "rect" ? num(p, "width", 420) : num(p, "radius", 80) * 2;
      const h0 = kind === "rect" ? num(p, "height", 120) : w0;
      const w = w0 + sw * 2 + 4;
      const h = h0 + sw * 2 + 4;
      if (!measureOnly) {
        g.clearRect(0, 0, g.canvas.width, g.canvas.height);
        g.save();
        g.scale(s, s);
        g.beginPath();
        if (kind === "rect") g.roundRect(sw + 2, sw + 2, w0, h0, Math.min(num(p, "radius", 16), w0 / 2, h0 / 2));
        else g.arc(w / 2, h / 2, w0 / 2, 0, Math.PI * 2);
        g.globalAlpha = num(p, "fillOpacity", 0.85);
        g.fillStyle = str(p, "fill", "#16171a");
        g.fill();
        if (sw > 0) {
          g.globalAlpha = 1;
          g.lineWidth = sw;
          g.strokeStyle = str(p, "stroke", "#2ec4d6");
          g.stroke();
        }
        g.restore();
      }
      return { w, h, ox: 0, oy: 0 };
    });
}

export const rect = shapeLayer("rect");
export const circle = shapeLayer("circle");

/** Line that draws on from its origin along +x, with an optional arrow head. */
export const line: AssetFactory = (ctx, params) => {
  const { THREE } = ctx;
  const root = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  const headShape = new THREE.Shape();
  headShape.moveTo(0, 0.5); headShape.lineTo(1, 0); headShape.lineTo(0, -0.5); headShape.closePath();
  const head = new THREE.Mesh(new THREE.ShapeGeometry(headShape), mat);
  root.add(bar, head);
  let p = params;
  const apply = () => mat.color.set(str(p, "color", "#ffffff"));
  apply();
  return {
    root,
    update(t, env) {
      const appear = num(p, "appear", 0);
      const drawOn = num(p, "drawOn", 0.8);
      const k = drawOn > 0 ? 1 - (1 - clamp01((t - appear) / drawOn)) ** 3 : t >= appear ? 1 : 0;
      const len = num(p, "length", 360) * k;
      const th = num(p, "thickness", 4);
      const hasHead = flag(p, "arrow", true);
      const hs = th * 4;
      const body = Math.max(0.001, hasHead ? Math.max(0, len - hs) : len);
      bar.scale.set(body, th, 1);
      bar.position.set(body / 2, 0, 0);
      head.visible = hasHead && len > 0.5;
      head.scale.set(hs, hs, 1);
      head.position.set(body, 0, 0);
      mat.opacity = layerAlpha(p, t, env.duration);
      root.visible = mat.opacity > 0.001 && len > 0.001;
    },
    setParams(next) { p = next; apply(); return true; },
    dispose() { mat.dispose(); bar.geometry.dispose(); head.geometry.dispose(); },
  };
};
