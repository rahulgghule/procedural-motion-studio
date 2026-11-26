import type { ExportJob, ExportRequest, HealthStatus } from "@pms/shared";

/** All calls go to the local Fastify server through the Vite /api proxy. */
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  return body as T;
}

export const api = {
  health: () => call<HealthStatus>("/api/health"),
  startExport: (req: ExportRequest) => call<ExportJob>("/api/export", { method: "POST", body: JSON.stringify(req) }),
  exportJob: (id: string) => call<ExportJob>(`/api/export/${id}`),
  openFolder: (path: string) => call<{ ok: true }>("/api/open-folder", { method: "POST", body: JSON.stringify({ path }) }),
};
