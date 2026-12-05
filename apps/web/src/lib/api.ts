import {
  ApiError,
  AskResponse,
  HealthResponse,
  HumanizerStatus,
  JobDetail,
  JobSummary,
  KbDetail,
  KbDocumentInfo,
  KbSummary,
  LoginResponse,
  type QuestionInput,
  SessionResponse,
  UploadDocumentResponse,
  UploadResponse,
} from "@study/shared";
import { z } from "zod";
import { API_URL } from "@/env";
import { clearToken, getToken, goToLogin } from "@/lib/auth";

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function authHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function handleUnauthorized(status: number): void {
  if (status !== 401) return;
  clearToken();
  goToLogin();
}

async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    cache: "no-store",
    ...init,
    headers: { ...authHeaders(), ...init?.headers },
  });
  const body: unknown = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (!path.startsWith("/auth/login")) handleUnauthorized(res.status);
    throw new ApiRequestError(apiErrorMessage(body, res.status), res.status);
  }
  return schema.parse(body);
}

function jsonBody(data: unknown, method = "POST"): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) };
}

function apiErrorMessage(body: unknown, status: number): string {
  const parsed = ApiError.safeParse(body);
  return parsed.success ? [parsed.data.message].flat().join("; ") : `Request failed (${status})`;
}

const PARALLEL_UPLOADS = 2;
const UPLOAD_ATTEMPTS = 3;

function putOnce(url: string, file: File, onProgress: (loaded: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`${file.name}: upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error(`${file.name}: upload was interrupted. Check your connection and try again.`));
    xhr.send(file);
  });
}

async function putFile(url: string, file: File, onProgress: (loaded: number) => void): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      onProgress(0);
      return await putOnce(url, file, onProgress);
    } catch (err) {
      if (attempt >= UPLOAD_ATTEMPTS) throw err;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

async function createJob(kbId: string, files: File[], onProgress: (fraction: number) => void): Promise<JobDetail> {
  const { uploads } = await request(
    "/uploads",
    UploadResponse,
    jsonBody({ files: files.map((file) => ({ name: file.name, size: file.size })) }),
  );
  const items = files.map((file, index) => {
    const ticket = uploads[index];
    if (!ticket) throw new Error("The API sent an unexpected response");
    return { file, ticket };
  });

  const total = files.reduce((sum, file) => sum + file.size, 0);
  const loaded = files.map(() => 0);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      const item = items[index] as (typeof items)[number];
      await putFile(item.ticket.url, item.file, (bytes) => {
        loaded[index] = bytes;
        onProgress(loaded.reduce((sum, n) => sum + n, 0) / total);
      });
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL_UPLOADS, items.length) }, worker));

  return request(
    "/jobs",
    JobDetail,
    jsonBody({ kbId, files: items.map(({ file, ticket }) => ({ key: ticket.key, name: file.name })) }),
  );
}

export const api = {
  health: async () => {
    const res = await fetch(`${API_URL}/health`, { cache: "no-store" });
    return HealthResponse.parse(await res.json());
  },
  login: (password: string) => request("/auth/login", LoginResponse, jsonBody({ password })),
  session: () => request("/auth/session", SessionResponse),
  listKbs: () => request("/kb", z.array(KbSummary)),
  createKb: (name: string) => request("/kb", KbSummary, jsonBody({ name })),
  getKb: (id: string) => request(`/kb/${id}`, KbDetail),
  uploadDocument: (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request(`/kb/${id}/documents`, UploadDocumentResponse, { method: "POST", body: form });
  },
  retryDocument: (id: string, docId: string) =>
    request(`/kb/${id}/documents/${docId}/retry`, KbDocumentInfo, { method: "POST" }),
  deleteDocument: (id: string, docId: string) =>
    request(`/kb/${id}/documents/${docId}`, z.null(), { method: "DELETE" }),
  ask: (id: string, question: string) => request(`/kb/${id}/ask`, AskResponse, jsonBody({ question })),
  humanizer: () => request("/humanizer", HumanizerStatus),
  listJobs: () => request("/jobs", z.array(JobSummary)),
  getJob: (id: string) => request(`/jobs/${id}`, JobDetail),
  createJob,
  saveQuestions: (id: string, questions: QuestionInput[]) =>
    request(`/jobs/${id}/questions`, JobDetail, jsonBody({ questions }, "PATCH")),
  approveJob: (id: string) => request(`/jobs/${id}/approve`, JobDetail, { method: "POST" }),
  retryJob: (id: string) => request(`/jobs/${id}/retry`, JobDetail, { method: "POST" }),
  setHumanized: (answerId: string, humanized: string) =>
    request(`/answers/${answerId}/humanized`, JobDetail, jsonBody({ humanized }, "PATCH")),
  jobEventsUrl: (id: string) => {
    const token = getToken();
    return `${API_URL}/jobs/${id}/events${token ? `?token=${encodeURIComponent(token)}` : ""}`;
  },
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiRequestError) return err.message;
  if (err instanceof TypeError) return "Could not reach the API. Is it running?";
  return err instanceof Error ? err.message : String(err);
}
