export const BASE = "/TripShots";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function errorFrom(status: number, text: string): ApiError {
  let body: { code?: string; message?: string } = {};
  try {
    body = JSON.parse(text);
  } catch {}
  return new ApiError(status, body.code ?? "network", body.message ?? "The connection was interrupted.");
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/${path}`, { cache: "no-store", ...init });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(0, "network", "No connection. Check your internet and try again.");
  }
  if (!res.ok) throw errorFrom(res.status, await res.text().catch(() => ""));
  return res.json();
}

export const previewUrl = (id: string, width: 480 | 2048) => `${BASE}/api/preview/${id}?w=${width}`;
export const mediaUrl = (id: string) => `${BASE}/api/media/${id}`;

export function formatSize(bytes: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
  if (bytes < 1e9) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${(bytes / 1e9).toFixed(2)} GB`;
}

export const formatTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export function formatDay(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });
}
