import type { ExportJob, ExportRequest, HealthStatus, ProjectState, ProjectSummary, SceneDoc } from "@pms/shared";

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

export interface UploadedAudio {
  file: string;
  name: string;
  duration: number;
  peaks: number[];
}

export const api = {
  health: () => call<HealthStatus>("/api/health"),
  startExport: (req: ExportRequest) => call<ExportJob>("/api/export", { method: "POST", body: JSON.stringify(req) }),
  exportJob: (id: string) => call<ExportJob>(`/api/export/${id}`),
  openFolder: (path: string) => call<{ ok: true }>("/api/open-folder", { method: "POST", body: JSON.stringify({ path }) }),

  listProjects: () => call<ProjectSummary[]>("/api/projects"),
  createProject: (name: string) => call<ProjectState>("/api/projects", { method: "POST", body: JSON.stringify({ name }) }),
  getProject: (id: string) => call<ProjectState>(`/api/projects/${encodeURIComponent(id)}`),
  saveProject: (s: ProjectState) =>
    call<{ ok: true; updatedAt: string }>(`/api/projects/${encodeURIComponent(s.project.id)}`, { method: "PUT", body: JSON.stringify(s) }),
  sceneHistory: (id: string, sceneId: string) => call<{ file: string; savedAt: string }[]>(`/api/projects/${id}/scenes/${sceneId}/history`),
  sceneSnapshot: (id: string, sceneId: string, file: string) => call<SceneDoc>(`/api/projects/${id}/scenes/${sceneId}/history/${file}`),
  uploadAudio: (projectId: string, file: File) =>
    call<UploadedAudio>(`/api/projects/${encodeURIComponent(projectId)}/audio`, {
      method: "POST", body: file, headers: { "content-type": "application/octet-stream", "x-filename": encodeURIComponent(file.name) },
    }),
  fileUrl: (projectId: string, rel: string) => `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(rel)}`,
};
