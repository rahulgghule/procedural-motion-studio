import type { ExportJob } from "@pms/shared";

/** "45 s", "3 min 10 s", "1 h 5 min". */
export function formatLeft(sec: number): string {
  const s = Math.max(1, Math.round(sec));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ""}`.trim();
  return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
}

/**
 * Estimated time left for an export, from the frames rendered so far (rendering is the slow part;
 * the final encode adds a few seconds). Null until there is enough data for a fair estimate.
 */
export function exportEta(job: ExportJob | null | undefined, now = Date.now()): string | null {
  if (!job) return null;
  if (job.status === "encoding") return "finishing";
  if (job.status !== "rendering" || job.frame < 3) return job.status === "queued" || job.status === "rendering" ? "estimating…" : null;
  const elapsed = (now - job.startedAt) / 1000;
  if (elapsed <= 0) return "estimating…";
  const fps = job.frame / elapsed;
  const left = (job.totalFrames - job.frame) / fps + 2; // +2 s for the final encode
  return `about ${formatLeft(left)} left`;
}
