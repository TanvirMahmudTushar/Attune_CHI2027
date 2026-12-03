/**
 * Tiny fetch wrapper for the Attune API. Errors follow RFC 9457 (problem+json).
 *
 * By default the browser calls the same origin and Next.js rewrites `/v1/*` to the API
 * (see next.config.ts). Set NEXT_PUBLIC_ATTUNE_API to call a deployed API directly instead.
 */

const BASE = (process.env.NEXT_PUBLIC_ATTUNE_API ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly title: string,
    readonly detail: string,
  ) {
    super(detail || title);
    this.name = "ApiError";
  }

  /** True when the request never reached the server (offline, DNS, CORS...). */
  get offline(): boolean {
    return this.status === 0;
  }
}

export function apiUrl(path: string): string {
  return `${BASE}${path}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body && !(init.body instanceof Blob) ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, "Offline", "Attune could not reach the server. Your saved plan still works.");
  }
  if (!res.ok) {
    let title = res.statusText || "Error";
    let detail = "";
    try {
      const body = (await res.json()) as { title?: string; detail?: string };
      title = body.title ?? title;
      detail = typeof body.detail === "string" ? body.detail : "";
    } catch {
      /* not JSON */
    }
    if (res.status === 429) detail = "Too many requests. Please wait a minute and try again.";
    if (res.status >= 500) detail = "The server had a problem. Please try again in a moment.";
    throw new ApiError(res.status, title, detail);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal }),
  post: <T>(path: string, body: unknown, signal?: AbortSignal) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body), signal }),
  /** Sends a file as the raw request body (e.g. a PDF to explain) and reads the JSON reply. */
  upload: <T>(path: string, file: Blob, signal?: AbortSignal) =>
    request<T>(path, { method: "POST", body: file, signal, headers: { "Content-Type": file.type || "application/pdf" } }),
  del: (path: string) => request<void>(path, { method: "DELETE" }).catch((err) => {
    if (!(err instanceof ApiError && err.status === 404)) throw err;
  }),
  /** POST that returns a file (e.g. the .ics calendar). */
  async postBlob(path: string, body: unknown): Promise<Blob> {
    let res: Response;
    try {
      res = await fetch(apiUrl(path), {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
      });
    } catch {
      throw new ApiError(0, "Offline", "You are offline. Try again when you are connected.");
    }
    if (!res.ok) throw new ApiError(res.status, res.statusText, "Could not create the file.");
    return res.blob();
  },
};

export function qs(params: Record<string, string | number | undefined | null | string[]>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) v.forEach((x) => sp.append(k, x));
    else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}
