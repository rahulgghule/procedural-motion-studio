import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { projectFile } from "./store";

export const AUDIO_EXT = new Set([".mp3", ".wav", ".m4a", ".aac", ".ogg", ".opus", ".flac"]);
const PEAKS = 600;

export function probeDuration(path: string): number {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], { encoding: "utf8" });
  const d = Number(r.stdout.trim());
  if (r.status !== 0 || !Number.isFinite(d) || d <= 0) throw new Error("Not a readable audio file");
  return d;
}

/** Waveform peaks (0–1) for the timeline, from a 2 kHz mono decode. */
export function computePeaks(path: string): number[] {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", path, "-ac", "1", "-ar", "2000", "-f", "s16le", "-"], { maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0 || !r.stdout?.length) return [];
  const samples = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, Math.floor(r.stdout.length / 2));
  const per = Math.max(1, Math.floor(samples.length / PEAKS));
  const out: number[] = [];
  let max = 1;
  for (let i = 0; i < samples.length; i += per) {
    let m = 0;
    for (let j = i; j < Math.min(i + per, samples.length); j++) m = Math.max(m, Math.abs(samples[j]!));
    out.push(m);
    max = Math.max(max, m);
  }
  return out.map((v) => Math.round((v / max) * 1000) / 1000);
}

/** Saves an uploaded audio file into the project's audio/ folder (unique, safe name). */
export function saveAudio(projectId: string, originalName: string, data: Buffer) {
  const ext = extname(originalName).toLowerCase();
  if (!AUDIO_EXT.has(ext)) throw new Error(`Unsupported audio type ${ext || "(none)"}. Use mp3, wav, m4a, aac, ogg, opus or flac.`);
  const stem = originalName.slice(0, -ext.length).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "audio";
  const dir = projectFile(projectId, "audio");
  mkdirSync(dir, { recursive: true });
  let name = `${stem}${ext}`;
  for (let i = 2; existsSync(join(dir, name)); i++) name = `${stem}-${i}${ext}`;
  const full = join(dir, name);
  writeFileSync(full, data);
  try {
    const duration = probeDuration(full);
    return { file: `audio/${name}`, name: originalName.slice(0, 120), duration, peaks: computePeaks(full) };
  } catch (e) {
    throw new Error(`${(e as Error).message}: ${originalName}`);
  }
}
