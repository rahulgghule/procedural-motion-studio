import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { frameSize, type ExportRequest } from "@pms/shared";
import { launchRenderBrowser, openRenderPage, renderFrame } from "./browser";
import { encoderArgs, ffmpegInfo, startFfmpeg } from "./ffmpeg";

export interface ExportProgress {
  frame: number;
  totalFrames: number;
  phase: "rendering" | "encoding";
}

export interface ExportResult {
  outputPath: string;
  encoderUsed: string;
  gpuRenderer: string;
  frames: number;
}

/**
 * Frame-accurate export: for every frame i, the scene is evaluated at exactly
 * t = i / fps in a headless browser, captured as PNG and piped into FFmpeg.
 * Nothing depends on real time, so a slow PC gives the same video as a fast one.
 */
export async function exportVideo(
  req: ExportRequest,
  opts: { webUrl: string; outputPath: string; onProgress?: (p: ExportProgress) => void; signal?: AbortSignal },
): Promise<ExportResult> {
  const { width, height } = frameSize(req.resolution, req.aspect);
  const totalFrames = Math.max(1, Math.round(req.duration * req.fps));
  const ff = ffmpegInfo();
  if (!ff.found) throw new Error("FFmpeg not found on PATH.");
  const enc = encoderArgs(req.encoder, req.quality, ff.nvenc.includes("h264_nvenc"));

  mkdirSync(dirname(opts.outputPath), { recursive: true });
  const browser = await launchRenderBrowser();
  const pipe = startFfmpeg(req.fps, enc.args, opts.outputPath);
  try {
    const { page, gpu } = await openRenderPage(browser, {
      webUrl: opts.webUrl, sceneId: req.sceneId, width, height, seed: req.seed,
    });
    for (let i = 0; i < totalFrames; i++) {
      if (opts.signal?.aborted) throw new Error("Export cancelled");
      const png = await renderFrame(page, i / req.fps);
      await pipe.write(png);
      opts.onProgress?.({ frame: i + 1, totalFrames, phase: "rendering" });
    }
    opts.onProgress?.({ frame: totalFrames, totalFrames, phase: "encoding" });
    await pipe.finish();
    return { outputPath: opts.outputPath, encoderUsed: enc.name, gpuRenderer: gpu, frames: totalFrames };
  } catch (e) {
    pipe.kill();
    throw e;
  } finally {
    await browser.close();
  }
}
