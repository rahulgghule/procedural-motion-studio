import { useEffect, useRef } from "react";
import type { ProjectState } from "@pms/shared";
import { api } from "../api/client";

/**
 * Plays the timeline's audio clips in sync with preview playback (Web Audio).
 * Restarts from the current time whenever playback starts or the clips change.
 */
export function useAudioPreview(state: ProjectState | null, time: number, playing: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const buffers = useRef(new Map<string, AudioBuffer | "loading" | "error">());
  const sources = useRef<AudioBufferSourceNode[]>([]);
  const timeRef = useRef(time);
  timeRef.current = time;
  const projectId = state?.project.id;
  const clips = state?.project.audio;

  const ctx = () => (ctxRef.current ??= new AudioContext());

  // Decode audio files once.
  useEffect(() => {
    if (!projectId || !clips) return;
    for (const c of clips) {
      const url = api.fileUrl(projectId, c.file);
      if (buffers.current.has(url)) continue;
      buffers.current.set(url, "loading");
      fetch(url)
        .then((r) => r.arrayBuffer())
        .then((b) => ctx().decodeAudioData(b))
        .then((buf) => buffers.current.set(url, buf))
        .catch(() => buffers.current.set(url, "error"));
    }
  }, [projectId, clips]);

  useEffect(() => {
    const stop = () => {
      for (const s of sources.current) { try { s.stop(); } catch { /* already stopped */ } }
      sources.current = [];
    };
    stop();
    if (!playing || !projectId || !clips?.length) return stop;
    const ac = ctx();
    void ac.resume();
    const t0 = timeRef.current;
    const now = ac.currentTime + 0.03;
    for (const c of clips) {
      const buf = buffers.current.get(api.fileUrl(projectId, c.file));
      if (!(buf instanceof AudioBuffer)) continue;
      if (t0 >= c.start + c.duration) continue;
      const into = Math.max(0, t0 - c.start);
      const startAt = now + Math.max(0, c.start - t0);
      const len = c.duration - into;
      const g = ac.createGain();
      const v = c.volume;
      if (c.fadeIn > into) {
        g.gain.setValueAtTime(v * (into / c.fadeIn), startAt);
        g.gain.linearRampToValueAtTime(v, startAt + (c.fadeIn - into));
      } else g.gain.setValueAtTime(v, startAt);
      if (c.fadeOut > 0) {
        const fo = Math.max(0, len - c.fadeOut);
        g.gain.setValueAtTime(v, startAt + fo);
        g.gain.linearRampToValueAtTime(0, startAt + len);
      }
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.connect(g).connect(ac.destination);
      src.start(startAt, c.offset + into, len);
      sources.current.push(src);
    }
    return stop;
  }, [playing, projectId, clips]);
}
