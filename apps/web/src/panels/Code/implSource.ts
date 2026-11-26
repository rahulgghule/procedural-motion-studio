import objectsSrc from "../../../../../packages/engine/src/assets/objects.ts?raw";
import robotSrc from "../../../../../packages/engine/src/assets/robot.ts?raw";
import screen2dSrc from "../../../../../packages/engine/src/assets/screen2d.ts?raw";
import backgroundsSrc from "../../../../../packages/engine/src/assets/backgrounds.ts?raw";
import particlesSrc from "../../../../../packages/engine/src/assets/particles.ts?raw";
import cameraSrc from "../../../../../packages/shared/src/scene/cameraMotion.ts?raw";

/**
 * The real implementation code of each code asset, cut out of the engine source files
 * (bundled as text). Shown in the Source code tab next to the generated scene code.
 */
const FILES: { path: string; src: string }[] = [
  { path: "packages/engine/src/assets/objects.ts", src: objectsSrc },
  { path: "packages/engine/src/assets/robot.ts", src: robotSrc },
  { path: "packages/engine/src/assets/screen2d.ts", src: screen2dSrc },
  { path: "packages/engine/src/assets/backgrounds.ts", src: backgroundsSrc },
  { path: "packages/engine/src/assets/particles.ts", src: particlesSrc },
];

interface Block { name: string; text: string }
const START = /^(?:export\s+)?(?:const|function|let|class)\s+([A-Za-z_$][\w$]*)/;

/** Split a module into its top-level declarations (each with the comment above it). */
function blocks(src: string): { imports: string; list: Block[] } {
  const lines = src.split(/\r?\n/);
  const starts: { i: number; name: string }[] = [];
  lines.forEach((l, i) => { const m = START.exec(l); if (m) starts.push({ i, name: m[1]! }); });
  const list: Block[] = starts.map((s, k) => {
    let from = s.i;
    while (from > 0 && /^\s*(\/\*\*|\*|\/\/)/.test(lines[from - 1]!)) from--;
    let to = k + 1 < starts.length ? starts[k + 1]!.i : lines.length;
    while (to > s.i + 1 && /^\s*(\/\*\*|\*|\/\/|$)/.test(lines[to - 1]!)) to--;
    return { name: s.name, text: lines.slice(from, to).join("\n") };
  });
  const imports = lines.filter((l) => l.startsWith("import ")).join("\n");
  return { imports, list };
}

/** The declaration named `name`, plus the top-level helpers it uses (in source order). */
function extract(src: string, name: string): string | null {
  const { imports, list } = blocks(src);
  if (!list.some((b) => b.name === name)) return null;
  const need = new Set<string>([name]);
  for (let pass = 0; pass < 4; pass++) {
    for (const b of list) {
      if (!need.has(b.name)) continue;
      for (const o of list) if (!need.has(o.name) && new RegExp("\\b" + o.name.replace(/\$/g, "\\$") + "\\b").test(b.text)) need.add(o.name);
    }
  }
  return [imports, ...list.filter((b) => need.has(b.name)).map((b) => b.text)].filter(Boolean).join("\n\n");
}

function cameraCase(asset: string): string | null {
  const lines = cameraSrc.split(/\r?\n/);
  const i = lines.findIndex((l) => l.trim().startsWith(`case "${asset}"`));
  if (i < 0) return null;
  const indent = lines[i]!.length - lines[i]!.trimStart().length;
  let j = i + 1;
  while (j < lines.length) {
    const l = lines[j]!;
    const ind = l.length - l.trimStart().length;
    if (l.trim() && ind <= indent && /^(case |default|\})/.test(l.trim())) break;
    j++;
  }
  const progress = extract(cameraSrc, "motionProgress") ?? "";
  return `${progress}\n\n// Inside applyCameraMotion(motion, t, pose): e = motionProgress(params, t), dir/right/up = camera axes.\nswitch (motion.asset) {\n${lines.slice(i, j).join("\n")}\n}`;
}

export function implementationSource(asset: string, category: string): { path: string; code: string } | null {
  if (category === "camera") {
    const code = cameraCase(asset);
    return code ? { path: "packages/shared/src/scene/cameraMotion.ts", code } : null;
  }
  for (const f of FILES) {
    const code = extract(f.src, asset);
    if (code) return { path: f.path, code };
  }
  return null;
}
