import { describe, expect, it } from "vitest";
import { encoderArgs } from "./ffmpeg";

describe("encoder settings", () => {
  it("H.265 on the GPU with CRF and the hvc1 tag", () => {
    const e = encoderArgs("auto", "standard", ["h264_nvenc", "hevc_nvenc"], { codec: "h265", rateControl: "crf", crf: 24 });
    expect(e.name).toBe("hevc_nvenc");
    expect(e.args.join(" ")).toContain("-cq 24");
    expect(e.args.join(" ")).toContain("-tag:v hvc1");
  });
  it("bitrate mode on the CPU", () => {
    const e = encoderArgs("cpu", "high", [], { codec: "h264", rateControl: "bitrate", bitrateMbps: 10 });
    expect(e.name).toBe("libx264");
    expect(e.args.join(" ")).toContain("-b:v 10000k");
  });
  it("auto falls back to the CPU when the GPU codec is missing", () => {
    expect(encoderArgs("auto", "standard", ["h264_nvenc"], { codec: "h265" }).name).toBe("libx265");
  });
});
