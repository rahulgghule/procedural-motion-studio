import { describe, expect, it } from "vitest";
import {
  MAX_PANELS, allPanels, canCollapse, closePanel, countPanels, resizePair, setPanelType, splitPanel,
  toggleCollapse, validateLayout, type LayoutNode,
} from "./layoutTree";
import { DEFAULT_PRESET, LAYOUT_PRESETS } from "./presets";
import { addSaved, parseSaved, removeSaved } from "./savedLayouts";

let k = 0;
const gen = (p: string) => `${p}${k++}`;
const base = (): LayoutNode => ({
  kind: "split", id: "root", dir: "column", sizes: [0.7, 0.3],
  children: [
    { kind: "split", id: "top", dir: "row", sizes: [0.75, 0.25], children: [
      { kind: "panel", id: "v", type: "viewport" },
      { kind: "panel", id: "e", type: "export" },
    ] },
    { kind: "panel", id: "t", type: "timeline" },
  ],
});
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe("layout tree", () => {
  it("duplicates a panel beside itself in the same direction (no nesting)", () => {
    const l = splitPanel(base(), "v", "row", gen);
    expect(countPanels(l)).toBe(4);
    const top = (l as any).children[0];
    expect(top.children.map((c: any) => c.type)).toEqual(["viewport", "viewport", "export"]);
    expect(sum(top.sizes)).toBeCloseTo(1);
  });

  it("nests a new split when the direction differs", () => {
    const l = splitPanel(base(), "e", "column", gen);
    const top = (l as any).children[0];
    expect(top.children[1].kind).toBe("split");
    expect(top.children[1].dir).toBe("column");
    expect(top.children[1].children.map((c: any) => c.type)).toEqual(["export", "export"]);
  });

  it("allows two timelines", () => {
    const l = splitPanel(base(), "t", "column", gen);
    expect(allPanels(l).filter((p) => p.type === "timeline")).toHaveLength(2);
  });

  it(`stops at ${MAX_PANELS} panels`, () => {
    let l = base();
    for (let i = 0; i < 10; i++) l = splitPanel(l, allPanels(l)[0]!.id, i % 2 ? "row" : "column", gen);
    expect(countPanels(l)).toBe(MAX_PANELS);
  });

  it("closing gives the space to siblings and unwraps single-child splits", () => {
    const l = closePanel(base(), "e");
    expect(countPanels(l)).toBe(2);
    expect((l as any).children[0]).toMatchObject({ kind: "panel", id: "v" });
  });

  it("never closes the last panel", () => {
    const one: LayoutNode = { kind: "panel", id: "only", type: "viewport" };
    expect(closePanel(one, "only")).toBe(one);
  });

  it("changes panel type", () => {
    const l = setPanelType(base(), "e", "timeline");
    expect(allPanels(l).find((p) => p.id === "e")!.type).toBe("timeline");
  });

  it("collapses only if a sibling stays expanded", () => {
    let l = toggleCollapse(base(), "e");
    expect(allPanels(l).find((p) => p.id === "e")!.collapsed).toBe(true);
    expect(canCollapse(l, "v")).toBe(false);
    expect(toggleCollapse(l, "v")).toBe(l);
    l = toggleCollapse(l, "e");
    expect(allPanels(l).find((p) => p.id === "e")!.collapsed).toBe(false);
  });

  it("resizing keeps the pair total and a minimum size", () => {
    const l = resizePair(base(), "top", 0, 0.99) as any;
    expect(sum(l.children[0].sizes)).toBeCloseTo(1);
    expect(l.children[0].sizes[1]).toBeGreaterThan(0.05);
  });

  it("validates stored layouts", () => {
    expect(validateLayout(base())).not.toBeNull();
    expect(validateLayout({ kind: "panel", id: "x", type: "nope" })).toBeNull();
    expect(validateLayout({ kind: "split", id: "s", dir: "row", sizes: [1], children: [] })).toBeNull();
    expect(validateLayout("junk")).toBeNull();
  });

  it("all presets are valid and within the panel limit", () => {
    for (const p of Object.values(LAYOUT_PRESETS)) expect(validateLayout(p.build())).not.toBeNull();
  });

  it("the default preset shows all six panel types", () => {
    const types = allPanels(LAYOUT_PRESETS[DEFAULT_PRESET]!.build()).map((p) => p.type).sort();
    expect(types).toEqual(["assets", "export", "properties", "scene", "timeline", "viewport"]);
  });
});

describe("saved layouts", () => {
  it("saves a deep copy, newest first, and replaces same-name entries", () => {
    const l = base();
    let list = addSaved([], "My edit", l, new Date(1));
    list = addSaved(list, "Other", l, new Date(2));
    list = addSaved(list, "my EDIT", splitPanel(l, "t", "row", gen), new Date(3));
    expect(list.map((x) => x.name)).toEqual(["my EDIT", "Other"]);
    expect(countPanels(list[0]!.layout)).toBe(4);
    (l as any).children[1].type = "ai";
    expect(allPanels(list[1]!.layout).some((p) => p.type === "ai")).toBe(false);
  });
  it("ignores empty names and drops invalid stored entries", () => {
    expect(addSaved([], "   ", base())).toEqual([]);
    const parsed = parseSaved([{ id: "a", name: "ok", layout: base() }, { id: "b", name: "bad", layout: { kind: "x" } }, "junk"]);
    expect(parsed.map((x) => x.name)).toEqual(["ok"]);
  });
  it("removes by id", () => {
    const list = addSaved([], "A", base());
    expect(removeSaved(list, list[0]!.id)).toEqual([]);
  });
});
