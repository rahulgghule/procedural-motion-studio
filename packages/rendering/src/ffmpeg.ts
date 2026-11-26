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

/** Builds encoder arguments. NVENC uses the RTX GPU; CPU uses libx264. */
export function encoderArgs(choice: EncoderChoice, quality: QualityPreset, nvencAvailable: boolean) {
  const useNvenc = choice === "nvenc" || (choice === "auto" && nvencAvailable);
  if (useNvenc) {
    const cq = { draft: 28, standard: 21, high: 17 }[quality];
    return {
      name: "h264_nvenc",
      args: ["-c:v", "h264_nvenc", "-preset", "p5", "-tune", "hq", "-rc", "vbr", "-cq", String(cq), "-b:v", "0"],
    };
  }
  const crf = { draft: 26, standard: 20, high: 16 }[quality];
  return { name: "libx264", args: ["-c:v", "libx264", "-preset", "medium", "-crf", String(crf)] };
}

export interface FfmpegPipe {
  write(frame: Buffer): Promise<void>;
  finish(): Promise<void>;
  kill(): void;
}

/** Starts FFmpeg reading PNG frames from stdin, optionally mixing audio inputs (see audioMix.ts). */
export function startFfmpeg(fps: number, encArgs: string[], outputPath: string, audio?: { inputs: string[]; filter: string } | null): FfmpegPipe {
  const args = [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "image2pipe", "-framerate", String(fps), "-c:v", "png", "-i", "-",
    ...(audio ? audio.inputs.flatMap((p) => ["-i", p]) : []),
    ...(audio ? ["-filter_complex", audio.filter, "-map", "0:v", "-map", "[aout]"] : []),
    ...encArgs,
    "-pix_fmt", "yuv420p", "-r", String(fps),
    ...(audio ? ["-c:a", "aac", "-b:a", "192k"] : []),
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
