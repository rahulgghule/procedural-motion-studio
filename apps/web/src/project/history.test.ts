import { describe, expect, it } from "vitest";
import { newProjectState } from "@pms/shared";
import { historyReducer, initialHistory } from "./history";
import { setProjectName } from "./ops";

const loaded = historyReducer(initialHistory, { type: "load", state: newProjectState("p", "Start") });
const rename = (name: string, key?: string, now = 0) => ({ type: "apply" as const, fn: (s: Parameters<typeof setProjectName>[0]) => setProjectName(s, name), key, now });

describe("undo history", () => {
  it("loads clean, edits make it dirty, save marks clean", () => {
    expect(loaded.version).toBe(loaded.savedVersion);
    const h = historyReducer(loaded, rename("A"));
    expect(h.version).not.toBe(h.savedVersion);
    expect(historyReducer(h, { type: "saved", version: h.version }).savedVersion).toBe(h.version);
  });
  it("undo and redo walk the history; a new edit clears redo", () => {
    let h = historyReducer(historyReducer(loaded, rename("A")), rename("B"));
    h = historyReducer(h, { type: "undo" });
    expect(h.present!.project.name).toBe("A");
    h = historyReducer(h, { type: "redo" });
    expect(h.present!.project.name).toBe("B");
    h = historyReducer(historyReducer(h, { type: "undo" }), rename("C"));
    expect(h.future).toHaveLength(0);
  });
  it("coalesces rapid edits with the same key into one undo step", () => {
    let h = historyReducer(loaded, rename("A", "drag", 1000));
    h = historyReducer(h, rename("B", "drag", 1200));
    h = historyReducer(h, rename("C", "drag", 1400));
    expect(h.past).toHaveLength(1);
    h = historyReducer(h, rename("D", "drag", 5000)); // too late → new step
    expect(h.past).toHaveLength(2);
    expect(historyReducer(h, { type: "undo" }).present!.project.name).toBe("C");
  });
  it("no-op edits don't create history", () => {
    const h = historyReducer(loaded, { type: "apply", fn: (s) => s, now: 0 });
    expect(h).toBe(loaded);
  });
});
