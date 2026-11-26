import { describe, expect, it } from "vitest";
import { componentName, literal, projectCodeFiles, sceneFilePath, sceneModule } from "./codegen";
import { SCENE_TEMPLATES, newProjectState } from "./templates";
import { clipAudioToWindow, sceneLayout, sceneRangeWindow } from "./timeline";

function threeScenes() {
  const s = newProjectState("p", "P");
  for (const name of ["Two", "Three"]) {
    const sc = SCENE_TEMPLATES.blank!.build(name);
    s.scenes[sc.id] = sc;
    s.project.scenes.push(sc.id);
  }
  return s;
}

describe("source code view", () => {
  it("project entry imports every scene module in timeline order", () => {
    const s = threeScenes();
    const [entry, ...scenes] = projectCodeFiles(s);
    expect(entry!.path).toBe("project.ts");
    expect(scenes.map((f) => f.path)).toEqual(s.project.scenes.map((id) => sceneFilePath(s, id)));
    expect(scenes[0]!.path).toMatch(/^scenes\/01-/);
    const imports = entry!.code.split("\n").filter((l) => l.startsWith("import ") && l.includes("./scenes/"));
    expect(imports).toHaveLength(3);
    expect(entry!.code).toContain("defineProject(");
  });
  it("a scene module imports the code assets it uses and lists its layers", () => {
    const s = newProjectState("p", "P");
    const id = s.project.scenes[0]!;
    const m = sceneModule(s, id);
    const sc = s.scenes[id]!;
    for (const o of sc.objects) {
      expect(m.code).toContain(`import { ${componentName(o.asset)} } from "@extral/assets/${o.asset}"`);
      expect(m.code).toContain(`id: "${o.id}"`);
    }
    expect(m.code).toContain(`background: ${componentName(sc.background.asset)}(`);
    if (sc.camera.motion) expect(m.code).toContain(`motion: ${componentName(sc.camera.motion.asset)}(`);
    // Balanced brackets = well-formed module text.
    for (const [a, b] of [["(", ")"], ["{", "}"], ["[", "]"]] as const) expect(m.code.split(a).length).toBe(m.code.split(b).length);
  });
  it("literals: identifiers unquoted, numbers rounded, short values inline", () => {
    expect(literal({ a: 1.234567, "b-c": [1, 2] })).toBe('{ a: 1.2346, "b-c": [1, 2] }');
    expect(componentName("starfield")).toBe("Starfield");
  });
});

describe("export ranges", () => {
  it("windows a scene range on the timeline (clamped, order-safe)", () => {
    const s = threeScenes();
    const layout = sceneLayout(s);
    const w = sceneRangeWindow(layout, 2, 1)!;
    expect(w.ids).toEqual(s.project.scenes.slice(1, 3));
    expect(w.start).toBe(layout[1]!.start);
    expect(w.end).toBe(layout[2]!.end);
    expect(sceneRangeWindow(layout, 9, 9)!.ids).toEqual([s.project.scenes[2]]);
  });
  it("re-times audio to the window: drops, trims in, shifts", () => {
    const clips = [
      { start: 0, offset: 0, duration: 4, fadeIn: 1 }, // before the window
      { start: 3, offset: 0.5, duration: 6, fadeIn: 1.5 }, // starts before, runs into it
      { start: 7, offset: 0, duration: 2, fadeIn: 0 }, // inside
      { start: 12, offset: 0, duration: 2, fadeIn: 0 }, // after
    ];
    expect(clipAudioToWindow(clips, 4, 10)).toEqual([
      { start: 0, offset: 1.5, duration: 5, fadeIn: 0.5 },
      { start: 3, offset: 0, duration: 2, fadeIn: 0 },
    ]);
  });
});
