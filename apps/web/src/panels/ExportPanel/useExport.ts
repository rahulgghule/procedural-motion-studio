import { useCallback, useEffect, useRef, useState } from "react";
import type { ExportJob, ExportRequest } from "@pms/shared";
import { api } from "../../api/client";

/** Starts an export job on the server and polls its progress. */
export function useExport() {
  const [job, setJob] = useState<ExportJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const busy = !!job && (job.status === "queued" || job.status === "rendering" || job.status === "encoding");

  const start = useCallback(async (req: ExportRequest) => {
    setError(null);
    try {
      setJob(await api.startExport(req));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!job || !busy) return;
    timer.current = window.setTimeout(async () => {
      try {
        setJob(await api.exportJob(job.id));
      } catch (e) {
        setError((e as Error).message);
      }
    }, 400);
    return () => window.clearTimeout(timer.current);
  }, [job, busy]);

  return { job, busy, error, start };
}
