/** HH:MM:SS:FF timecode. */
export function timecode(t: number, fps: number): string {
  const totalFrames = Math.floor(t * fps + 1e-6);
  const ff = totalFrames % fps;
  const s = Math.floor(totalFrames / fps);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}:${p(ff)}`;
}

export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}
