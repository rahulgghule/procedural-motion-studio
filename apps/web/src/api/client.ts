import type {
  FeedbackItem, JobLogEntry, DryRun, Plan, Theme, AiStop, AgentJob, CodeAssetRecord, AiModel, AiModelInput, AiRunRequest, AiRunResult, AiSettings, AiUsageRow, AiUsageSummary, Benchmark, ExportJob, ExportRequest, HealthStatus,
  LibraryAsset, ModelStatus, Params, ProjectState, ProjectSummary, SceneDoc,
} from "@pms/shared";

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

/** One saved AI chat message (plan/chat.json). */
export interface ChatLine { role: "user" | "assistant"; content: string; meta?: string; error?: boolean; actions?: string[]; at?: number; jobId?: string }

export interface UploadedAudio {
  file: string;
  name: string;
  duration: number;
  peaks: number[];
}

export const api = {
  feedbackList: () => call<FeedbackItem[]>("/api/feedback"),
  feedbackAdd: (f: Omit<FeedbackItem, "id" | "createdAt" | "status">) => call<FeedbackItem>("/api/feedback", { method: "POST", body: JSON.stringify(f) }),
  feedbackStatus: (id: string, status: "open" | "fixed") => call<FeedbackItem>(`/api/feedback/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  feedbackDelete: (id: string) => call<{ ok: true }>(`/api/feedback/${encodeURIComponent(id)}`, { method: "DELETE" }),
  aiCreateAsset: (b: { request: string; baseAssetId?: string; overrides?: { master?: string; creative?: string }; approved?: boolean; projectId?: string }) =>
    call<AgentJob>("/api/ai/create-asset", { method: "POST", body: JSON.stringify(b) }),
  aiEditScene: (b: { instruction: string; scene: SceneDoc; allowedAssets: string[]; overrides?: { master?: string }; approved?: boolean; projectId?: string }) =>
    call<{ ok: true; part: "background" | "camera" | "lighting" | "particles" | "objects"; value: unknown; why: string; notes: string[] } | { ok: false; stop?: AiStop & { role: "master" }; error?: string }>("/api/ai/edit-scene", { method: "POST", body: JSON.stringify(b) }),
  aiAgent: (b: { state: ProjectState; history: { role: "user" | "assistant"; content: string }[]; message: string; projectId?: string; themeTags?: string[];
    focus: { kind: string; sceneId?: string; objectId?: string; layer?: string; label?: string } }) => call<AgentJob>("/api/ai/agent", { method: "POST", body: JSON.stringify(b) }),
  chatHistory: (projectId: string) => call<{ messages: ChatLine[] }>(`/api/projects/${encodeURIComponent(projectId)}/chat`),
  saveChatHistory: (projectId: string, messages: ChatLine[]) => call<{ ok: true }>(`/api/projects/${encodeURIComponent(projectId)}/chat`, { method: "PUT", body: JSON.stringify({ messages }) }),
  planGet: (projectId: string) => call<Plan>(`/api/projects/${encodeURIComponent(projectId)}/plan`),
  planSave: (projectId: string, plan: Plan) => call<{ ok: true }>(`/api/projects/${encodeURIComponent(projectId)}/plan`, { method: "PUT", body: JSON.stringify(plan) }),
  aiPlanShots: (b: { plan: Plan; theme: Theme; projectId?: string }) => call<AgentJob>("/api/ai/plan-shots", { method: "POST", body: JSON.stringify(b) }),
  aiDryRun: (b: { plan: Plan; theme: Theme }) => call<DryRun>("/api/ai/dry-run", { method: "POST", body: JSON.stringify(b) }),
  aiBuild: (b: { plan: Plan; theme: Theme; state: ProjectState; replace: boolean; projectId?: string }) => call<AgentJob>("/api/ai/build", { method: "POST", body: JSON.stringify(b) }),
  aiCancelJob: (id: string) => call<{ ok: true }>(`/api/ai/jobs/${encodeURIComponent(id)}/cancel`, { method: "POST", body: "{}" }),
  aiJobLog: (id: string) => call<{ log: JobLogEntry[] }>(`/api/ai/jobs/${encodeURIComponent(id)}/log`),
  aiJob: (id: string) => call<AgentJob>(`/api/ai/jobs/${encodeURIComponent(id)}`),
  libraryCode: (id: string) => call<CodeAssetRecord & { name: string }>(`/api/library/${encodeURIComponent(id)}/code`),
  libraryPhash: (id: string, phash: string) => call<{ ok: true }>(`/api/library/${encodeURIComponent(id)}/phash`, { method: "PUT", body: JSON.stringify({ phash }) }),
  // ---- AI model router (v0.4). Keys are write-only: the server never returns them. ----
  aiModels: () => call<AiModel[]>("/api/ai/models"),
  aiCreateModel: (m: AiModelInput) => call<AiModel>("/api/ai/models", { method: "POST", body: JSON.stringify(m) }),
  aiUpdateModel: (id: string, m: AiModelInput) => call<AiModel>(`/api/ai/models/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(m) }),
  aiDeleteModel: (id: string) => call<{ ok: true }>(`/api/ai/models/${encodeURIComponent(id)}`, { method: "DELETE" }),
  aiSetKey: (id: string, apiKey: string) => call<{ ok: true; hasKey: boolean }>(`/api/ai/models/${encodeURIComponent(id)}/key`, { method: "PUT", body: JSON.stringify({ apiKey }) }),
  aiProviderModels: (b: { provider: string; baseUrl: string; apiKey?: string; fromModel?: string }) =>
    call<{ models: { id: string; name: string; context: number | null; priceIn: number | null; priceOut: number | null; free: boolean }[] }>("/api/ai/provider-models", { method: "POST", body: JSON.stringify(b) }),
  aiCopyKey: (id: string, fromModel: string) => call<{ ok: true; hasKey: boolean }>(`/api/ai/models/${encodeURIComponent(id)}/key`, { method: "PUT", body: JSON.stringify({ fromModel }) }),
  aiTest: (id: string) => call<ModelStatus>(`/api/ai/models/${encodeURIComponent(id)}/test`, { method: "POST", body: "{}" }),
  aiBenchmark: (id: string) => call<Benchmark>(`/api/ai/models/${encodeURIComponent(id)}/benchmark`, { method: "POST", body: "{}" }),
  aiOllamaModels: (baseUrl?: string) => call<{ models: { name: string; size: number }[]; error?: string }>(`/api/ai/ollama/models${baseUrl ? `?baseUrl=${encodeURIComponent(baseUrl)}` : ""}`),
  aiOllamaPull: (name: string, baseUrl?: string) => call<{ ok: true }>("/api/ai/ollama/pull", { method: "POST", body: JSON.stringify({ name, baseUrl }) }),
  aiSettings: () => call<AiSettings>("/api/ai/settings"),
  aiSaveSettings: (s: AiSettings) => call<AiSettings>("/api/ai/settings", { method: "PUT", body: JSON.stringify(s) }),
  aiRun: (r: AiRunRequest) => call<AiRunResult>("/api/ai/run", { method: "POST", body: JSON.stringify(r) }),
  aiUsageSummary: () => call<AiUsageSummary>("/api/ai/usage/summary"),
  aiUsage: (limit = 100) => call<AiUsageRow[]>(`/api/ai/usage?limit=${limit}`),

  health: () => call<HealthStatus>("/api/health"),
  startExport: (req: ExportRequest) => call<ExportJob>("/api/export", { method: "POST", body: JSON.stringify(req) }),
  exportJob: (id: string) => call<ExportJob>(`/api/export/${id}`),
  renderJobs: (limit = 50) => call<ExportJob[]>(`/api/render/jobs?limit=${limit}`),
  cancelExport: (id: string) => call<{ ok: true }>(`/api/export/${encodeURIComponent(id)}/cancel`, { method: "POST", body: "{}" }),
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
  /** Opens the Windows folder picker on this PC; null if cancelled. */
  pickFolder: (initial?: string) => call<{ path: string | null }>("/api/system/pick-folder", { method: "POST", body: JSON.stringify({ initial }) }),

  // ---- asset library ----
  library: (q: { status?: string; q?: string; category?: string } = {}) =>
    call<LibraryAsset[]>(`/api/library?${new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][])}`),
  libraryCreate: (a: { name: string; base: string; params: Params; description?: string; tags?: string[]; parentId?: string | null; source?: "user" | "promoted" }) =>
    call<LibraryAsset>("/api/library", { method: "POST", body: JSON.stringify(a) }),
  libraryUpdate: (id: string, patch: Partial<Pick<LibraryAsset, "name" | "description" | "category" | "subcategory" | "tags" | "params" | "rating" | "reviewNotes">>) =>
    call<LibraryAsset>(`/api/library/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  libraryReview: (id: string, r: { action: "approve" | "reject" | "request_changes"; rating?: number | null; reason?: string; as?: "new" | "version" | "variant"; parentId?: string | null }) =>
    call<LibraryAsset>(`/api/library/${id}/review`, { method: "POST", body: JSON.stringify(r) }),
  libraryBatchReview: (ids: string[], action: "approve" | "reject", reason?: string) =>
    call<LibraryAsset[]>("/api/library/batch-review", { method: "POST", body: JSON.stringify({ ids, action, reason }) }),
  libraryThumbnail: (id: string, png: Blob) =>
    call<{ ok: true }>(`/api/library/${id}/thumbnail`, { method: "PUT", body: png, headers: { "content-type": "image/png" } }),
  thumbnailUrl: (id: string, v?: string) => `/api/library/${id}/thumbnail${v ? `?v=${encodeURIComponent(v)}` : ""}`,
};
