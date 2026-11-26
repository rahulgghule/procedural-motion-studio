import { describe, expect, it } from "vitest";
import { buildAudioMix } from "./audioMix";

const clip = { path: "a.mp3", start: 0, offset: 0, duration: 4, volume: 1, fadeIn: 0, fadeOut: 0 };

describe("audio mix", () => {
  it("returns null when nothing is on the timeline", () => {
    expect(buildAudioMix([], 10)).toBeNull();
    expect(buildAudioMix([{ ...clip, start: 12 }], 10)).toBeNull();
  });
  it("trims, fades, delays and mixes to the exact total", () => {
    const m = buildAudioMix([clip, { ...clip, path: "b.wav", start: 2.5, offset: 1, duration: 20, volume: 0.5, fadeIn: 1, fadeOut: 2 }], 10)!;
    expect(m.inputs).toEqual(["a.mp3", "b.wav"]);
    expect(m.filter).toContain("[1:a]atrim=start=0.000:duration=4.000");
    expect(m.filter).toContain("[2:a]atrim=start=1.000:duration=7.500"); // clipped to the 10 s timeline
    expect(m.filter).toContain("afade=t=out:st=5.500:d=2.000");
    expect(m.filter).toContain("adelay=2500:all=1");
    expect(m.filter).toContain("amix=inputs=2");
    expect(m.filter).toMatch(/atrim=duration=10\.000\[aout\]$/);
  });
});
