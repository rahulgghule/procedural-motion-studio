import { describe, expect, it } from "vitest";
import { newProjectState, sceneLayout, type ProjectState } from "@pms/shared";
import {
  addClip, addObject, addScene, deleteKey, deleteScene, duplicateObject, duplicateScene, moveKey, moveObjectLayer, moveScene,
  setCamera, setCameraLens, setCameraMotion, setKeyEase, setMotionParams, setObjectSpace, setSceneDuration, setTransform, toggleCameraKey, toggleKey,
  trimClipEnd, trimClipStart, updateClip,
} from "./ops";

const fresh = (): ProjectState => newProjectState("p", "P");
const first = (s: ProjectState) => s.project.scenes[0]!;

describe("scene ops", () => {
  it("adds, duplicates, reorders and protects the last scene", () => {
    let s = fresh();
    const a = addScene(s, "blank");
    s = a.state;
    const b = duplicateScene(s, a.id);
    s = b.state;
    expect(s.project.scenes).toHaveLength(3);
    expect(s.scenes[b.id]!.objects).toHaveLength(0);
    s = moveScene(s, b.id, 0);
    expect(s.project.scenes[0]).toBe(b.id);
    s = deleteScene(deleteScene(s, a.id), b.id);
    expect(deleteScene(s, first(s))).toBe(s);
  });
  it("duration changes move later scenes", () => {
    let s = addScene(fresh(), "blank").state;
    s = setSceneDuration(s, first(s), 3);
    expect(sceneLayout(s)[1]!.start).toBe(3);
    expect(setSceneDuration(s, first(s), 0.01).scenes[first(s)]!.duration).toBe(0.5);
  });
  it("duplicated scenes get new object ids", () => {
    const s = fresh();
    const d = duplicateScene(s, first(s));
    expect(d.state.scenes[d.id]!.objects[0]!.id).not.toBe(s.scenes[first(s)]!.objects[0]!.id);
  });
});

describe("transform and keyframes", () => {
  it("edits the base value when not animated, a key when animated (auto-key)", () => {
    let s = fresh();
    const sid = first(s);
    const { state, id } = addObject(s, sid, "sphere");
    s = setTransform(state, sid, id, "position", [1, 2, 3], 2);
    expect(s.scenes[sid]!.objects.find((o) => o.id === id)!.transform.position).toEqual([1, 2, 3]);
    s = toggleKey(s, sid, id, "position", 0); // key at 0 = current value
    s = setTransform(s, sid, id, "position", [5, 0, 0], 4); // animated now → new key at 4
    const o = s.scenes[sid]!.objects.find((x) => x.id === id)!;
    expect(o.tracks.position!.map((k) => k.t)).toEqual([0, 4]);
    expect(o.tracks.position![1]!.v).toEqual([5, 0, 0]);
  });
  it("toggling the last key off keeps the current value as base", () => {
    let s = fresh();
    const sid = first(s);
    const id = s.scenes[sid]!.objects[0]!.id;
    s = toggleKey(s, sid, id, "rotation", 1);
    s = toggleKey(s, sid, id, "rotation", 1);
    expect(s.scenes[sid]!.objects[0]!.tracks.rotation).toBeUndefined();
  });
  it("moves keys (re-sorted, clamped to scene), sets ease, deletes", () => {
    let s = fresh();
    const sid = first(s);
    s = toggleCameraKey(s, sid, "position", 0); // key at 0
    s = setCamera(s, sid, "position", [1, 1, 4], 8); // auto-key at 8
    const owner = { kind: "camera" as const, prop: "position" as const };
    const m = moveKey(s, sid, owner, 0, 99);
    expect(m.index).toBe(0);
    expect(m.state.scenes[sid]!.camera.tracks.position!.map((k) => k.t)).toEqual([8]); // moved onto the other key → replaced
    s = setKeyEase(s, sid, owner, 0, "step");
    expect(s.scenes[sid]!.camera.tracks.position![0]!.ease).toBe("step");
    s = deleteKey(deleteKey(s, sid, owner, 0), sid, owner, 0);
    expect(s.scenes[sid]!.camera.tracks.position).toBeUndefined();
    s = setCamera(s, sid, "position", [0, 0, 9], 0);
    expect(s.scenes[sid]!.camera.position).toEqual([0, 0, 9]);
  });
  it("duplicating an object offsets it and drops animation", () => {
    const s = fresh();
    const sid = first(s);
    const id = s.scenes[sid]!.objects[0]!.id;
    const d = duplicateObject(s, sid, id);
    const copy = d.state.scenes[sid]!.objects[1]!;
    expect(copy.transform.position[0]).toBe(0.5);
    expect(copy.tracks).toEqual({});
  });
});

describe("v0.3 layer and camera ops", () => {
  it("switching space resets the transform; layers reorder", () => {
    let s = fresh();
    const sid = first(s);
    const a = addObject(s, sid, "text", "obj-a", { params: { text: "Hi" }, library: { id: "title-x", version: "1.0.0" } });
    s = setTransform(a.state, sid, "obj-a", "position", [100, 50, 0], 0);
    let o = s.scenes[sid]!.objects.find((x) => x.id === "obj-a")!;
    expect([o.space, o.params.text, o.library?.id]).toEqual(["screen", "Hi", "title-x"]);
    s = setObjectSpace(s, sid, "obj-a", "world");
    o = s.scenes[sid]!.objects.find((x) => x.id === "obj-a")!;
    expect(o.transform.position).toEqual([0, 0, 0]);
    s = moveObjectLayer(s, sid, "obj-a", 0);
    expect(s.scenes[sid]!.objects[0]!.id).toBe("obj-a");
  });
  it("camera motion spans the scene by default; params clamp; lens clamps", () => {
    let s = fresh();
    const sid = first(s);
    s = setCameraMotion(s, sid, "orbit");
    expect(s.scenes[sid]!.camera.motion).toMatchObject({ asset: "orbit", params: { start: 0, duration: 8 } });
    s = setMotionParams(s, sid, { start: 99 });
    expect(s.scenes[sid]!.camera.motion!.params.start).toBe(8);
    s = setCameraLens(s, sid, { fov: 500, roll: 15 });
    expect([s.scenes[sid]!.camera.fov, s.scenes[sid]!.camera.roll]).toEqual([120, 15]);
    expect(setCameraMotion(s, sid, null).scenes[sid]!.camera.motion).toBeNull();
  });
});

describe("audio ops", () => {
  const src = { file: "audio/a.mp3", name: "a.mp3", duration: 10, peaks: [] };
  it("trims the start (moves offset) and the end (limited by the file)", () => {
    const a = addClip(fresh(), src, "voice", 2);
    let s = trimClipStart(a.state, a.id, 3.5);
    let c = s.project.audio[0]!;
    expect([c.start, c.offset, c.duration]).toEqual([3.5, 1.5, 8.5]);
    s = trimClipStart(s, a.id, 0); // can't go before the file start
    c = s.project.audio[0]!;
    expect([c.start, c.offset]).toEqual([2, 0]);
    s = trimClipEnd(s, a.id, 50);
    expect(s.project.audio[0]!.duration).toBe(10);
  });
  it("clamps volume and fades", () => {
    const a = addClip(fresh(), src, "music", 0);
    const c = updateClip(a.state, a.id, { volume: 9, fadeIn: 99 }).project.audio[0]!;
    expect(c.volume).toBe(2);
    expect(c.fadeIn).toBe(10);
  });
});
