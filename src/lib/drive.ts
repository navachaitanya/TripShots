import "server-only";
import type { Folder, Item, ItemPage } from "./types";

// GOOGLE_API_BASE is only set for local testing against scripts/mock-drive.mjs.
const TEST_BASE = process.env.GOOGLE_API_BASE;
const API = TEST_BASE ?? "https://www.googleapis.com";
const TOKEN_URL = TEST_BASE ? `${TEST_BASE}/token` : "https://oauth2.googleapis.com/token";

const FILE_FIELDS = "id,name,mimeType,size,createdTime,appProperties,thumbnailLink,parents,trashed";
const FOLDER_TYPE = "application/vnd.google-apps.folder";

export class DriveError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime: string;
  appProperties?: Record<string, string>;
  thumbnailLink?: string;
  parents?: string[];
  trashed?: boolean;
};

function rootFolderId(): string {
  const value = process.env.DRIVE_ROOT_FOLDER?.trim() ?? "";
  return value.match(/\/folders\/([\w-]+)/)?.[1] ?? value.split("?")[0];
}

function assertConfigured() {
  const ok =
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REFRESH_TOKEN && rootFolderId();
  if (!ok) throw new DriveError(503, "not_configured", "Google Drive is not connected yet.");
}

let token: { value: string; expires: number } | null = null;
let pendingToken: Promise<string> | null = null;

async function accessToken(): Promise<string> {
  assertConfigured();
  if (token && token.expires > Date.now()) return token.value;
  pendingToken ??= (async () => {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      cache: "no-store",
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        refresh_token: process.env.GOOGLE_REFRESH_TOKEN!,
        grant_type: "refresh_token",
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error("Google token refresh failed:", res.status, body.error);
      if (body.error === "invalid_grant") {
        throw new DriveError(503, "drive_auth", "The Google Drive connection has expired. The owner needs to connect it again.");
      }
      throw new DriveError(502, "drive_unavailable", "Google Drive is not responding.");
    }
    token = { value: body.access_token, expires: Date.now() + (body.expires_in - 120) * 1000 };
    return token.value;
  })().finally(() => {
    pendingToken = null;
  });
  return pendingToken;
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${await accessToken()}`);
  return fetch(url, { ...init, headers, cache: "no-store" });
}

export async function toDriveError(res: Response): Promise<DriveError> {
  const body = await res.json().catch(() => null);
  const reason: string = body?.error?.errors?.[0]?.reason ?? "";
  console.error("Google Drive error:", res.status, reason, body?.error?.message ?? "");
  if (reason === "storageQuotaExceeded") return new DriveError(507, "drive_full", "The Google Drive storage is full.");
  if (res.status === 404) return new DriveError(404, "not_found", "Not found in Google Drive.");
  return new DriveError(502, "drive_unavailable", "Google Drive could not complete the request.");
}

async function getJson<T>(path: string, params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ supportsAllDrives: "true", ...params });
  const res = await call(`${API}/drive/v3/${path}?${query}`);
  if (!res.ok) throw await toDriveError(res);
  return res.json();
}

const list = (params: Record<string, string>) =>
  getJson<{ files: DriveFile[]; nextPageToken?: string }>("files", { includeItemsFromAllDrives: "true", ...params });

const quote = (value: string) => `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

// ---- Folders ----

let folderCache: { at: number; folders: Folder[] } | null = null;

export async function listFolders(maxAgeMs = 20_000): Promise<Folder[]> {
  assertConfigured();
  if (folderCache && Date.now() - folderCache.at < maxAgeMs) return folderCache.folders;
  const folders: Folder[] = [];
  let pageToken = "";
  do {
    const page = await list({
      q: `${quote(rootFolderId())} in parents and mimeType = '${FOLDER_TYPE}' and trashed = false`,
      fields: "nextPageToken,files(id,name)",
      orderBy: "name_natural",
      pageSize: "200",
      ...(pageToken && { pageToken }),
    });
    folders.push(...page.files.map(({ id, name }) => ({ id, name })));
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);
  folderCache = { at: Date.now(), folders };
  return folders;
}

/** Only direct subfolders of the shared root are reachable; the token itself can see the whole Drive. */
export async function requireFolder(id: string): Promise<Folder> {
  const find = (folders: Folder[]) => folders.find((f) => f.id === id);
  const folder = find(await listFolders(60_000)) ?? find(await listFolders(3_000));
  if (!folder) throw new DriveError(404, "folder_missing", "This trip folder no longer exists.");
  return folder;
}

// ---- Items ----

const metaCache = new Map<string, { at: number; file: DriveFile }>();

function remember(file: DriveFile) {
  metaCache.delete(file.id);
  metaCache.set(file.id, { at: Date.now(), file });
  if (metaCache.size > 5000) metaCache.delete(metaCache.keys().next().value!);
}

const isMedia = (type: string) => /^(image|video)\//.test(type) && !type.startsWith("image/svg");

export function toItem(file: DriveFile): Item {
  return {
    id: file.id,
    name: file.name,
    kind: file.mimeType.startsWith("video/") ? "video" : "photo",
    mimeType: file.mimeType,
    size: Number(file.size ?? 0),
    uploadedAt: file.createdTime,
    uploader: file.appProperties?.uploader ?? null,
  };
}

export async function listItems(folderId: string, pageToken: string | null): Promise<ItemPage> {
  await requireFolder(folderId);
  const page = await list({
    q: `${quote(folderId)} in parents and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')`,
    fields: `nextPageToken,files(${FILE_FIELDS})`,
    orderBy: "createdTime desc",
    pageSize: "60",
    ...(pageToken && { pageToken }),
  });
  const files = page.files.filter((f) => isMedia(f.mimeType));
  files.forEach(remember);
  return { items: files.map(toItem), nextPageToken: page.nextPageToken ?? null };
}

/** File metadata, after checking the file is a photo or video inside one of the trip folders. */
export async function requireFile(id: string): Promise<DriveFile> {
  if (!/^[\w-]{5,200}$/.test(id)) throw new DriveError(404, "not_found", "File not found.");
  const cached = metaCache.get(id);
  let file = cached && Date.now() - cached.at < 10 * 60_000 ? cached.file : null;
  if (!file) {
    file = await getJson<DriveFile>(`files/${id}`, { fields: FILE_FIELDS });
    remember(file);
  }
  const parent = file.parents?.[0];
  if (file.trashed || !parent || !isMedia(file.mimeType)) throw new DriveError(404, "not_found", "File not found.");
  await requireFolder(parent);
  return file;
}

export function fetchContent(id: string, range: string | null, signal: AbortSignal) {
  return call(`${API}/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, {
    signal,
    headers: range ? { Range: range } : {},
  });
}

export async function fetchThumbnail(file: DriveFile, width: number, signal: AbortSignal): Promise<Response | null> {
  if (!file.thumbnailLink) {
    // Drive needs a moment to create thumbnails, so look again on the next request.
    metaCache.delete(file.id);
    return null;
  }
  const url = new URL(file.thumbnailLink.replace(/=s\d+(-[\w-]+)?$/, `=s${width}`));
  // The access token must only ever go to Google.
  const trusted = /(^|\.)(googleusercontent|google)\.com$/.test(url.hostname) || (TEST_BASE && url.href.startsWith(TEST_BASE));
  if (!trusted) return null;
  const res = await call(url.href, { signal });
  if (!res.ok) {
    metaCache.delete(file.id);
    return null;
  }
  return res;
}

// ---- Uploads ----

export async function findDuplicate(folderId: string, name: string, size: number): Promise<Item | null> {
  const { files } = await list({
    q: `${quote(folderId)} in parents and trashed = false and name = ${quote(name)}`,
    fields: `files(${FILE_FIELDS})`,
    pageSize: "100",
  });
  const match = files.find((f) => Number(f.size) === size && isMedia(f.mimeType));
  return match ? toItem(match) : null;
}

export async function createUploadSession(input: {
  folderId: string;
  name: string;
  size: number;
  type: string;
  uploader: string;
  lastModified: number | null;
}): Promise<string> {
  const query = new URLSearchParams({ uploadType: "resumable", supportsAllDrives: "true", fields: FILE_FIELDS });
  const res = await call(`${API}/upload/drive/v3/files?${query}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": input.type,
      "X-Upload-Content-Length": String(input.size),
    },
    body: JSON.stringify({
      name: input.name,
      parents: [input.folderId],
      mimeType: input.type,
      appProperties: { uploader: input.uploader },
      ...(input.lastModified && { modifiedTime: new Date(input.lastModified).toISOString() }),
    }),
  });
  const location = res.headers.get("location");
  if (!res.ok || !location) throw await toDriveError(res);
  return location;
}

export type UploadState = { done: true; item: Item } | { done: false; received: number };

/** Sends one chunk, or asks how much Drive has when `chunk` is null. */
export async function putChunk(uri: string, contentRange: string, chunk: ArrayBuffer | null): Promise<UploadState> {
  const res = await fetch(uri, {
    method: "PUT",
    headers: { "Content-Range": contentRange },
    body: chunk ?? new Uint8Array(0),
    redirect: "manual",
    cache: "no-store",
  });
  if (res.status === 308) {
    const range = res.headers.get("range")?.match(/-(\d+)$/);
    return { done: false, received: range ? Number(range[1]) + 1 : 0 };
  }
  if (res.ok) {
    const file: DriveFile = await res.json();
    remember(file);
    return { done: true, item: toItem(file) };
  }
  const error = await toDriveError(res);
  if (error.code === "drive_full" || res.status >= 500 || res.status === 429) throw error;
  throw new DriveError(410, "session_expired", "The upload session ended and has to start again.");
}
