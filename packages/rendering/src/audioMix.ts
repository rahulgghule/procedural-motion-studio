/** One audio clip placed on the export timeline. */
export interface AudioInput {
  path: string;
  start: number;
  offset: number;
  duration: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

const f3 = (n: number) => Math.max(0, n).toFixed(3);

/**
 * FFmpeg filter graph that trims, levels, fades and positions every clip, then
 * mixes them into one track exactly `total` seconds long. Audio inputs are
 * numbered from 1 (input 0 is the video frame pipe). Returns null if no clip
 * falls inside the timeline.
 */
export function buildAudioMix(clips: AudioInput[], total: number): { inputs: string[]; filter: string } | null {
  const valid = clips.filter((c) => c.start < total && c.duration > 0);
  if (!valid.length) return null;
  const chains = valid.map((c, i) => {
    const dur = Math.min(c.duration, total - c.start);
    const f = [`atrim=start=${f3(c.offset)}:duration=${f3(dur)}`, "asetpts=PTS-STARTPTS", `volume=${c.volume.toFixed(3)}`];
    const fi = Math.min(c.fadeIn, dur);
    const fo = Math.min(c.fadeOut, dur);
    if (fi > 0) f.push(`afade=t=in:st=0:d=${f3(fi)}`);
    if (fo > 0) f.push(`afade=t=out:st=${f3(dur - fo)}:d=${f3(fo)}`);
    const ms = Math.round(c.start * 1000);
    if (ms > 0) f.push(`adelay=${ms}:all=1`);
    return `[${i + 1}:a]${f.join(",")}[a${i}]`;
  });
  const labels = valid.map((_, i) => `[a${i}]`).join("");
  const mix = `${labels}amix=inputs=${valid.length}:normalize=0:dropout_transition=0,apad=whole_dur=${f3(total)},atrim=duration=${f3(total)}[aout]`;
  return { inputs: valid.map((c) => c.path), filter: [...chains, mix].join(";") };
}
