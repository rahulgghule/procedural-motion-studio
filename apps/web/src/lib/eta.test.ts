import { describe, expect, it } from "vitest";
import type { ExportJob } from "@pms/shared";
import { exportEta, formatLeft } from "./eta";

const job = (p: Partial<ExportJob>): ExportJob => ({ id: "j", request: {} as ExportJob["request"], status: "rendering", frame: 0, totalFrames: 300, startedAt: 0, ...p });

describe("export time left", () => {
  it("formats seconds, minutes and hours", () => {
    expect(formatLeft(20)).toBe("20 s");
    expect(formatLeft(190)).toBe("3 min 10 s");
    expect(formatLeft(3900)).toBe("1 h 5 min");
  });
  it("estimates from the frame rate so far (+2 s encode)", () => {
    // 100 of 300 frames in 10 s → 10 fps → 200 frames left = 20 s (+2 s)
    expect(exportEta(job({ frame: 100, startedAt: 0 }), 10_000)).toBe("about 22 s left");
  });
  it("waits for data, then says finishing while encoding", () => {
    expect(exportEta(job({ frame: 1 }), 1000)).toBe("estimating…");
    expect(exportEta(job({ status: "encoding", frame: 300 }), 9000)).toBe("finishing");
    expect(exportEta(job({ status: "done" }), 9000)).toBeNull();
  });
});
