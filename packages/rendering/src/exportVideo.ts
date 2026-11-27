import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { frameSize, type ExportRequest } from "@pms/shared";
import { buildAudioMix, type AudioInput } from "./audioMix";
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
  hasAudio: boolean;
}

/** What to render: render.html query (scene or project), total length, and audio clips. */
export interface ExportTarget {
  query: string;
  duration: number;
  audio?: AudioInput[];
}

/**
 * Frame-accurate export: for every frame i, the timeline is evaluated at exactly
 * t = i / fps in a headless browser, captured as PNG and piped into FFmpeg
 * together with the mixed audio. Nothing depends on real time.
 */
export async function exportVideo(
  req: ExportRequest,
  opts: { webUrl: string; outputPath: string; target: ExportTarget; onProgress?: (p: ExportProgress) => void; signal?: AbortSignal },
): Promise<ExportResult> {
  const { width, height } = frameSize(req.resolution, req.aspect);
  const totalFrames = Math.max(1, Math.round(opts.target.duration * req.fps));
  const ff = ffmpegInfo();
  if (!ff.found) throw new Error("FFmpeg not found on PATH.");
  const enc = encoderArgs(req.encoder, req.quality, ff.nvenc, { codec: req.codec, rateControl: req.rateControl, crf: req.crf, bitrateMbps: req.bitrateMbps });
  const audio = buildAudioMix(opts.target.audio ?? [], totalFrames / req.fps);

  mkdirSync(dirname(opts.outputPath), { recursive: true });
  const browser = await launchRenderBrowser();
  const pipe = startFfmpeg(req.fps, enc.args, opts.outputPath, audio, { bitrate: req.audioBitrate, rate: req.audioRate });
  try {
    const { page, gpu } = await openRenderPage(browser, { webUrl: opts.webUrl, query: `${opts.target.query}&w=${width}&h=${height}` });
    for (let i = 0; i < totalFrames; i++) {
      if (opts.signal?.aborted) throw new Error("Export cancelled");
      await pipe.write(await renderFrame(page, i / req.fps));
      opts.onProgress?.({ frame: i + 1, totalFrames, phase: "rendering" });
    }
    opts.onProgress?.({ frame: totalFrames, totalFrames, phase: "encoding" });
    await pipe.finish();
    return { outputPath: opts.outputPath, encoderUsed: enc.name, gpuRenderer: gpu, frames: totalFrames, hasAudio: !!audio };
  } catch (e) {
    pipe.kill();
    throw e;
  } finally {
    await browser.close();
  }
}
