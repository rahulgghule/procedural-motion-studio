import { describe, expect, it } from "vitest";
import { ASSETS } from "./assets";
import { rankAssets } from "./retrieval";
import { BUILTIN_THEMES, ThemeSchema, applyTheme } from "./theme";
import { PlanSchema, ShotSchema } from "./plan";
import { SCENE_TEMPLATES, makeObject } from "./templates";
import type { LibraryAsset } from "./types";

const lib: LibraryAsset[] = ASSETS.map((d) => ({
  id: d.id, name: d.name, description: d.description, category: d.category === "object" && d.space === "screen" ? "2d" : d.category, subcategory: "",
  tags: d.tags, base: d.id, params: {}, version: d.version, parentId: null, source: "builtin", status: "approved", rating: null, reviewNotes: "",
  rejectionReason: "", thumbnail: false, createdAt: "", updatedAt: "",
}));
const top = (text: string, category?: string) => rankAssets({ text, category }, lib, 1)[0];

describe("asset retrieval", () => {
  it("picks the right built-in for plain needs", () => {
    expect(top("star field", "background")?.id).toBe("starfield");
    expect(top("Moon", "object")?.id).toBe("planet");
    expect(top("slow dolly in", "camera")?.id).toBe("dolly");
    expect(top("slow pan right", "camera")?.id).toBe("pan");
    expect(top("Earth", "object")?.id).toBe("earth");
  });
  it("an unrelated need has low relevance (counts as missing)", () => {
    expect(top("Sun", "object")!.relevance).toBeLessThan(0.3);
  });
  it("excludes assets already used", () => {
    expect(rankAssets({ text: "Earth", category: "object", exclude: ["earth"] }, lib, 1)[0]?.id).not.toBe("earth");
  });
});

describe("themes and plans", () => {
  it("built-in themes are valid", () => { for (const t of BUILTIN_THEMES) expect(ThemeSchema.safeParse(t).success).toBe(true); });
  it("applyTheme restyles background, titles and camera, but not locked layers", () => {
    const s = SCENE_TEMPLATES.blank!.build("T");
    s.objects = [makeObject("text", "A", { id: "a" }), makeObject("text", "B", { id: "b", locked: true, params: { color: "#123456" } })];
    const t = BUILTIN_THEMES.find((x) => x.id === "neon-tech")!;
    const out = applyTheme(s, t);
    expect(out.background.asset).toBe("nebula");
    expect(out.objects[0]!.params.color).toBe(t.palette.text);
    expect(out.objects[1]!.params.color).toBe("#123456");
    expect(out.camera.motion?.asset).toBe("orbit");
    expect(s.background.asset).not.toBe("nebula"); // input untouched
  });
  it("plans and shots fill defaults and coerce numbers", () => {
    expect(PlanSchema.parse({}).themeId).toBe("cinematic-space");
    expect(ShotSchema.parse({ title: "A", seconds: "6" }).seconds).toBe(6);
  });
});
