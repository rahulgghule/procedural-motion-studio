import { spawn, spawnSync } from "node:child_process";

export type EncoderChoice = "auto" | "nvenc" | "cpu";
export type QualityPreset = "draft" | "standard" | "high";

export function ffmpegInfo(): { found: boolean; version?: string; nvenc: string[] } {
  const v = spawnSync("ffmpeg", ["-hide_banner", "-version"], { encoding: "utf8" });
  if (v.error || v.status !== 0) return { found: false, nvenc: [] };
  const version = v.stdout.split("\n")[0]?.replace("ffmpeg version ", "").split(" ")[0];
  const enc = spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" });
  const nvenc = ["h264_nvenc", "hevc_nvenc", "av1_nvenc"].filter((e) => enc.stdout.includes(e));
  return { found: true, version, nvenc };
}

export interface RateOptions { codec?: "h264" | "h265"; rateControl?: "preset" | "crf" | "bitrate"; crf?: number; bitrateMbps?: number }

/**
 * Builds encoder arguments. NVENC uses the RTX GPU (h264_nvenc / hevc_nvenc); CPU uses libx264 / libx265.
 * Rate control: a quality preset, a fixed CRF/CQ value, or a target bitrate (VBR with a 1.5× peak).
 */
export function encoderArgs(choice: EncoderChoice, quality: QualityPreset, nvencAvailable: boolean | string[], rate: RateOptions = {}) {
  const codec = rate.codec ?? "h264";
  const list = Array.isArray(nvencAvailable) ? nvencAvailable : nvencAvailable ? ["h264_nvenc", "hevc_nvenc"] : [];
  const gpuName = codec === "h265" ? "hevc_nvenc" : "h264_nvenc";
  const useNvenc = choice === "nvenc" || (choice === "auto" && list.includes(gpuName));
  const tag = codec === "h265" ? ["-tag:v", "hvc1"] : [];
  const kbps = rate.bitrateMbps ? Math.round(rate.bitrateMbps * 1000) : 0;
  if (useNvenc) {
    const cq = rate.rateControl === "crf" && rate.crf !== undefined ? rate.crf : { draft: 28, standard: 21, high: 17 }[quality];
    const rc = rate.rateControl === "bitrate" && kbps
      ? ["-rc", "vbr", "-b:v", `${kbps}k`, "-maxrate", `${Math.round(kbps * 1.5)}k`, "-bufsize", `${kbps * 2}k`]
      : ["-rc", "vbr", "-cq", String(cq), "-b:v", "0"];
    return { name: gpuName, args: ["-c:v", gpuName, "-preset", "p5", "-tune", "hq", ...rc, ...tag] };
  }
  const cpuName = codec === "h265" ? "libx265" : "libx264";
  const crf = rate.rateControl === "crf" && rate.crf !== undefined ? rate.crf : codec === "h265" ? { draft: 30, standard: 24, high: 20 }[quality] : { draft: 26, standard: 20, high: 16 }[quality];
  const rc = rate.rateControl === "bitrate" && kbps ? ["-b:v", `${kbps}k`, "-maxrate", `${Math.round(kbps * 1.5)}k`, "-bufsize", `${kbps * 2}k`] : ["-crf", String(crf)];
  return { name: cpuName, args: ["-c:v", cpuName, "-preset", "medium", ...rc, ...tag] };
}

export interface FfmpegPipe {
  write(frame: Buffer): Promise<void>;
  finish(): Promise<void>;
  kill(): void;
}

/** Starts FFmpeg reading PNG frames from stdin, optionally mixing audio inputs (see audioMix.ts). */
export function startFfmpeg(fps: number, encArgs: string[], outputPath: string, audio?: { inputs: string[]; filter: string } | null, audioOpts: { bitrate?: number; rate?: number } = {}): FfmpegPipe {
  const args = [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "image2pipe", "-framerate", String(fps), "-c:v", "png", "-i", "-",
    ...(audio ? audio.inputs.flatMap((p) => ["-i", p]) : []),
    ...(audio ? ["-filter_complex", audio.filter, "-map", "0:v", "-map", "[aout]"] : []),
    ...encArgs,
    "-pix_fmt", "yuv420p", "-r", String(fps),
    ...(audio ? ["-c:a", "aac", "-b:a", `${audioOpts.bitrate ?? 192}k`, "-ar", String(audioOpts.rate ?? 48000)] : []),
    "-movflags", "+faststart",
    outputPath,
  ];
  const proc = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  proc.stderr.on("data", (d) => (stderr += String(d)));
  const exited = new Promise<void>((resolve, reject) => {
    proc.on("error", reject);
    proc.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg exited ${code}: ${stderr.trim()}`))));
  });
  return {
    async write(frame) {
      if (!proc.stdin.write(frame)) await new Promise<void>((r) => proc.stdin.once("drain", () => r()));
    },
    async finish() {
      proc.stdin.end();
      await exited;
    },
    kill() {
      proc.kill("SIGKILL");
    },
  };
}
