import "server-only";
import { linkTicket } from "./access";
import { dateInName, extensionOf, numberInName, type Sort } from "./sort";
import type { Folder, Item, ItemPage, Trip } from "./types";

// GOOGLE_API_BASE is only set for local testing against scripts/mock-drive.mjs.
const TEST_BASE = process.env.GOOGLE_API_BASE;
const API = TEST_BASE ?? "https://www.googleapis.com";
const TOKEN_URL = TEST_BASE ? `${TEST_BASE}/token` : "https://oauth2.googleapis.com/token";

const FILE_FIELDS = "id,name,mimeType,size,createdTime,modifiedTime,appProperties,thumbnailLink,parents,trashed,sha256Checksum";
const FOLDER_TYPE = "application/vnd.google-apps.folder";

export class DriveError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime: string;
  modifiedTime?: string;
  appProperties?: Record<string, string>;
  thumbnailLink?: string;
  parents?: string[];
  trashed?: boolean;
  sha256Checksum?: string;
  imageMediaMetadata?: { time?: string };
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

const MAX_PEOPLE = 100;
const MAX_TRIPS = 200;
let tripCache: { at: number; trips: Trip[] } | null = null;
// Drive can take a moment to list a new folder, so new ones are added to the list for a while.
// `tripId` is null for a trip.
const justCreated = new Map<string, { at: number; tripId: string | null; folder: Folder }>();

async function subfolders(parents: string[]): Promise<DriveFile[]> {
  const found: DriveFile[] = [];
  // A query has a length limit, so ask about a few parents at a time.
  for (let i = 0; i < parents.length; i += 40) {
    let pageToken = "";
    do {
      const page = await list({
        q: `(${inParents(parents.slice(i, i + 40))}) and mimeType = '${FOLDER_TYPE}' and trashed = false`,
        fields: "nextPageToken,files(id,name,parents)",
        orderBy: "name_natural",
        pageSize: "200",
        ...(pageToken && { pageToken }),
      });
      found.push(...page.files);
      pageToken = page.nextPageToken ?? "";
    } while (pageToken);
  }
  return found;
}

const inParents = (ids: string[]) => ids.map((id) => `${quote(id)} in parents`).join(" or ");
const byName = (a: Folder, b: Folder) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
export const sameName = (a: string, b: string) => byName({ id: "", name: a }, { id: "", name: b }) === 0;

export async function listTrips(maxAgeMs = 20_000): Promise<Trip[]> {
  assertConfigured();
  if (tripCache && Date.now() - tripCache.at < maxAgeMs) return tripCache.trips;
  const trips: Trip[] = (await subfolders([rootFolderId()])).map(({ id, name }) => ({ id, name, people: [] }));
  for (const [id, { at, tripId, folder }] of justCreated) {
    if (tripId === null && Date.now() - at <= 60_000 && !trips.some((t) => t.id === id)) trips.push({ ...folder, people: [] });
  }
  trips.sort(byName);
  for (const { id, name, parents } of await subfolders(trips.map((t) => t.id))) {
    trips.find((t) => parents?.includes(t.id))?.people.push({ id, name });
  }
  for (const [id, { at, tripId, folder }] of justCreated) {
    if (Date.now() - at > 60_000) justCreated.delete(id);
    const trip = trips.find((t) => t.id === tripId);
    if (trip && !trip.people.some((p) => p.id === id)) trip.people.push(folder);
  }
  trips.forEach((t) => t.people.sort(byName));
  tripCache = { at: Date.now(), trips };
  return trips;
}

export type Place = { trip: Trip; person: Folder | null };

function findPlace(trips: Trip[], id: string): Place | null {
  for (const trip of trips) {
    if (trip.id === id) return { trip, person: null };
    const person = trip.people.find((p) => p.id === id);
    if (person) return { trip, person };
  }
  return null;
}

/** Only trips and the folders of people in them are reachable; the token itself can see the whole Drive. */
export async function requirePlace(id: string): Promise<Place> {
  const place = findPlace(await listTrips(60_000), id) ?? findPlace(await listTrips(3_000), id);
  if (!place) throw new DriveError(404, "folder_missing", "This folder no longer exists.");
  return place;
}

let creating: Promise<unknown> = Promise.resolve();

/** Creates a person's folder in a trip, or returns the one that already has that name. */
export function createPerson(tripId: string, name: string): Promise<{ folder: Folder; created: boolean }> {
  // One at a time, because Drive itself allows two folders with the same name.
  const result = creating.then(async () => {
    const { trip, person } = await requirePlace(tripId);
    if (person) throw new DriveError(400, "bad_request", "Folders can only be created inside a trip.");
    const fresh = (await listTrips(0)).find((t) => t.id === trip.id) ?? trip;
    const same = fresh.people.find((p) => sameName(p.name, name));
    if (same) return { folder: same, created: false };
    if (fresh.people.length >= MAX_PEOPLE) throw new DriveError(400, "too_many", "This trip has too many folders. Ask the owner to add yours.");
    const folder = await createFolder(name, trip.id);
    justCreated.set(folder.id, { at: Date.now(), tripId: trip.id, folder });
    fresh.people.push(folder);
    fresh.people.sort(byName);
    return { folder, created: true };
  });
  creating = result.catch(() => {});
  return result;
}

async function createFolder(name: string, parent: string): Promise<Folder> {
  const res = await call(`${API}/drive/v3/files?supportsAllDrives=true&fields=id,name`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({ name, mimeType: FOLDER_TYPE, parents: [parent] }),
  });
  if (!res.ok) throw await toDriveError(res);
  const created: DriveFile = await res.json();
  return { id: created.id, name: created.name };
}

export function createTrip(name: string): Promise<Trip> {
  const result = creating.then(async () => {
    const trips = await listTrips(0);
    if (trips.some((t) => sameName(t.name, name))) throw new DriveError(400, "exists", "There is already a trip with this name.");
    if (trips.length >= MAX_TRIPS) throw new DriveError(400, "too_many", "There are too many trips.");
    const folder = await createFolder(name, rootFolderId());
    justCreated.set(folder.id, { at: Date.now(), tripId: null, folder });
    const trip = { ...folder, people: [] };
    trips.push(trip);
    trips.sort(byName);
    return trip;
  });
  creating = result.catch(() => {});
  return result;
}

/** Gives a trip or a person's folder another name. Returns the old one. */
export function renameFolder(id: string, name: string): Promise<string> {
  const result = creating.then(async () => {
    const place = findPlace(await listTrips(0), id);
    if (!place) throw new DriveError(404, "folder_missing", "This folder no longer exists.");
    const { trip, person } = place;
    const old = (person ?? trip).name;
    if (old === name) return old;
    const beside = person ? trip.people : await listTrips();
    if (beside.some((f) => f.id !== id && sameName(f.name, name))) throw new DriveError(400, "exists", person ? "There is already a folder with this name in the trip." : "There is already a trip with this name.");
    const res = await call(`${API}/drive/v3/files/${id}?supportsAllDrives=true&fields=id,name`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw await toDriveError(res);
    // Shown at once, because Drive's lists can be a moment behind.
    (person ?? trip).name = name;
    const recent = justCreated.get(id);
    if (recent) recent.folder.name = name;
    (person ? trip.people : await listTrips()).sort(byName);
    storedCache = null;
    return old;
  });
  creating = result.catch(() => {});
  return result;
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
  const place = file.parents?.[0] && tripCache ? findPlace(tripCache.trips, file.parents[0]) : null;
  return {
    id: file.id,
    name: file.name,
    kind: file.mimeType.startsWith("video/") ? "video" : "photo",
    mimeType: file.mimeType,
    size: Number(file.size ?? 0),
    uploadedAt: file.createdTime,
    uploader: place?.person?.name ?? file.appProperties?.uploader ?? null,
    folderId: file.parents?.[0] ?? null,
    ticket: linkTicket(file.id),
  };
}

export async function listItems(parents: string[], pageToken: string | null): Promise<ItemPage> {
  const page = await list({
    q: `(${inParents(parents)}) and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')`,
    fields: `nextPageToken,files(${FILE_FIELDS})`,
    orderBy: "createdTime desc",
    pageSize: "60",
    ...(pageToken && { pageToken }),
  });
  const files = page.files.filter((f) => isMedia(f.mimeType));
  files.forEach(remember);
  return { items: files.map(toItem), nextPageToken: page.nextPageToken ?? null };
}

const SORTED_MS = 60_000;
const PAGE = 60;
const sortedCache = new Map<string, { at: number; files: Promise<DriveFile[]> }>();

/** When it was taken, as local time: from the camera data, else the file name, else the date of the file itself. */
function takenAt(file: DriveFile, zone: number): string {
  const camera = file.imageMediaMetadata?.time?.match(/^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d:\d\d:\d\d)/);
  if (camera && camera[1] > "1970") return `${camera[1]}-${camera[2]}-${camera[3]}T${camera[4]}`;
  return dateInName(file.name) ?? new Date(Date.parse(file.modifiedTime ?? file.createdTime) - zone * 60_000).toISOString().slice(0, 19);
}

/** Everything in a folder in the wanted order, one page at a time. Drive itself cannot sort like this. */
export async function listSorted(parents: string[], sort: Sort, after: string | null, zone: number): Promise<ItemPage> {
  const key = parents.join();
  let cached = sortedCache.get(key);
  if (!cached || Date.now() - cached.at > SORTED_MS) {
    cached = { at: Date.now(), files: listFolderFiles(parents, `${FILE_FIELDS},imageMediaMetadata/time`) };
    for (const [old, { at }] of sortedCache) if (Date.now() - at > SORTED_MS) sortedCache.delete(old);
    sortedCache.set(key, cached);
    cached.files.catch(() => sortedCache.delete(key));
  }
  const files = await cached.files;

  const names = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const keyOf: Record<Sort["by"], (f: DriveFile) => string | number | null> = {
    added: (f) => f.createdTime,
    taken: (f) => takenAt(f, zone),
    namedate: (f) => dateInName(f.name),
    name: () => null,
    number: (f) => numberInName(f.name),
    size: (f) => Number(f.size ?? 0),
    type: (f) => `${f.mimeType.startsWith("video/") ? 1 : 0}${extensionOf(f.name)}`,
  };
  const turn = sort.dir === "asc" ? 1 : -1;
  const rows = files.map((file) => ({ file, key: keyOf[sort.by](file) }));
  rows.sort((a, b) => {
    // Files without the date or number come last in both directions.
    if ((a.key === null) !== (b.key === null)) return a.key === null ? 1 : -1;
    const order = a.key === null || a.key === b.key ? 0 : a.key < b.key! ? -1 : 1;
    // Equal ones follow by name, which only turns around when the name is what is sorted by.
    return order * turn || names.compare(a.file.name, b.file.name) * (sort.by === "name" ? turn : 1) || a.file.id.localeCompare(b.file.id);
  });

  // Continues after the last shown file, so new uploads in between do not shift the pages.
  const from = after ? rows.findIndex((r) => r.file.id === after) + 1 : 0;
  const page = rows.slice(from, from + PAGE);
  page.forEach(({ file }) => remember(file));
  const dated = sort.by === "taken" || sort.by === "namedate";
  return {
    items: page.map(({ file, key }) => ({ ...toItem(file), ...(dated && key !== null && { date: String(key) }) })),
    nextPageToken: from + PAGE < rows.length ? page.at(-1)!.file.id : null,
  };
}

/** All photos and videos that are directly in these folders. */
export async function listFolderFiles(folders: string[], fields = "id,name,mimeType,size,createdTime,modifiedTime,parents,sha256Checksum"): Promise<DriveFile[]> {
  const files: DriveFile[] = [];
  for (let i = 0; i < folders.length; i += 40) {
    let pageToken = "";
    do {
      const page = await list({
        q: `(${inParents(folders.slice(i, i + 40))}) and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')`,
        fields: `nextPageToken,files(${fields})`,
        pageSize: "1000",
        ...(pageToken && { pageToken }),
      });
      files.push(...page.files.filter((f) => isMedia(f.mimeType) && f.parents?.[0]));
      pageToken = page.nextPageToken ?? "";
    } while (pageToken);
  }
  return files;
}

export type StoredFile = { id: string; folderId: string; video: boolean; size: number; uploadedAt: string };
const toStored = (f: DriveFile): StoredFile => ({ id: f.id, folderId: f.parents![0], video: f.mimeType.startsWith("video/"), size: Number(f.size ?? 0), uploadedAt: f.createdTime });
type Stored = { at: number; trips: Trip[]; files: StoredFile[] };
let storedCache: Stored | null = null;
let storedPending: Promise<Stored> | null = null;

/** Every photo and video in all trips, for the totals on the admin page. */
export async function listStoredFiles(fresh: boolean): Promise<Stored> {
  if (storedCache && Date.now() - storedCache.at < (fresh ? 3_000 : 60_000)) return storedCache;
  storedPending ??= (async () => {
    const trips = await listTrips(3_000);
    const folders = trips.flatMap((t) => [t.id, ...t.people.map((p) => p.id)]);
    const files = (await listFolderFiles(folders)).map(toStored);
    return (storedCache = { at: Date.now(), trips, files });
  })().finally(() => {
    storedPending = null;
  });
  return storedPending;
}

/** File metadata, after checking the file is a photo or video inside one of the trips. */
let space: { at: number; value: { used: number; limit: number | null } | null } | null = null;

/** How full the owner's Google account is. An extra, so null when Google does not say. */
export async function driveSpace() {
  if (space && Date.now() - space.at < 5 * 60_000) return space.value;
  const value = await call(`${API}/drive/v3/about?fields=storageQuota(limit,usage)`, { signal: AbortSignal.timeout(5000) }).then(
    async (res) => {
      const quota = res.ok ? (await res.json()).storageQuota : null;
      return quota?.usage ? { used: Number(quota.usage), limit: quota.limit ? Number(quota.limit) : null } : null;
    },
  ).catch(() => null);
  space = { at: Date.now(), value };
  return value;
}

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
  await requirePlace(parent);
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

type Known = { id: string; name: string; size: number; sha: string | null; at: number };
type FolderIndex = { at: number; files: Map<string, Known> };
const INDEX_MS = 120_000;
const folderIndexes = new Map<string, FolderIndex>();
const indexing = new Map<string, Promise<FolderIndex>>();
const toKnown = (f: DriveFile): Known => ({ id: f.id, name: f.name, size: Number(f.size ?? 0), sha: f.sha256Checksum ?? null, at: Date.now() });

/** Names, sizes and checksums of everything in a folder. Read once for many uploads. */
async function folderIndex(folderId: string): Promise<FolderIndex> {
  const old = folderIndexes.get(folderId);
  if (old && Date.now() - old.at < INDEX_MS) return old;
  let pending = indexing.get(folderId);
  if (!pending) {
    pending = listFolderFiles([folderId]).then((files) => {
      const index: FolderIndex = { at: Date.now(), files: new Map(files.map((f) => [f.id, toKnown(f)])) };
      // Drive can take a moment to list new files, so keep the ones that were just uploaded.
      for (const known of old?.files.values() ?? []) if (!index.files.has(known.id) && Date.now() - known.at < INDEX_MS) index.files.set(known.id, known);
      folderIndexes.set(folderId, index);
      return index;
    }).finally(() => indexing.delete(folderId));
    indexing.set(folderId, pending);
  }
  return pending;
}

// Names of uploads that are on their way, so two of them cannot get the same one.
const reserved = new Map<string, Map<string, { key: string; until: number }>>();

/** The original name, or with -1, -2 and so on when another file in the folder has it. */
function reserveName(folderId: string, index: FolderIndex, name: string, key: string, ignoreId?: string): string {
  const held = reserved.get(folderId) ?? new Map<string, { key: string; until: number }>();
  reserved.set(folderId, held);
  for (const [other, { until }] of held) if (until < Date.now()) held.delete(other);
  const used = new Set([...index.files.values()].filter((f) => f.id !== ignoreId).map((f) => f.name.toLowerCase()));
  const dot = name.lastIndexOf(".");
  const split = dot > 0 ? dot : name.length;
  let result = name;
  for (let n = 1; used.has(result.toLowerCase()) || (held.get(result.toLowerCase())?.key ?? key) !== key; n++) result = `${name.slice(0, split)}-${n}${name.slice(split)}`;
  held.set(result.toLowerCase(), { key, until: Date.now() + 86_400_000 });
  return result;
}

export type Placement = { needsChecksum: true } | { duplicate: Item } | { replaced: Item } | { name: string };

/**
 * Decides where a new file goes. A file is a duplicate when its contents are the same as one in the folder.
 * "replace" gives that file the new name. The contents are identical, so nothing is lost and nothing is sent again.
 */
export async function placeUpload(input: { folderId: string; name: string; size: number; sha: string | null; key: string; onDuplicate: "keep" | "replace" | null }): Promise<Placement> {
  const { folderId, name, size, sha, key, onDuplicate } = input;
  const index = await folderIndex(folderId);
  if (onDuplicate !== "keep") {
    const sameSize = [...index.files.values()].filter((f) => f.size === size);
    if (sameSize.length && !sha) return { needsChecksum: true };
    for (const known of sameSize) {
      if (known.sha ? known.sha !== sha : known.name !== name) continue;
      // It may have been deleted or moved in Drive since the list was read.
      const file = await getJson<DriveFile>(`files/${known.id}`, { fields: FILE_FIELDS }).catch((error) => {
        if (error instanceof DriveError && error.status === 404) return null;
        throw error;
      });
      if (!file || file.trashed || !file.parents?.includes(folderId)) {
        index.files.delete(known.id);
        continue;
      }
      if (!onDuplicate) return { duplicate: toItem(file) };
      if (file.name === name) return { replaced: toItem(file) };
      const res = await call(`${API}/drive/v3/files/${file.id}?${new URLSearchParams({ supportsAllDrives: "true", fields: FILE_FIELDS })}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ name: reserveName(folderId, index, name, key, file.id) }),
      });
      if (!res.ok) throw await toDriveError(res);
      const renamed: DriveFile = await res.json();
      remember(renamed);
      index.files.set(renamed.id, toKnown(renamed));
      return { replaced: toItem(renamed) };
    }
  }
  return { name: reserveName(folderId, index, name, key) };
}

export async function createUploadSession(input: {
  folderId: string;
  name: string;
  originalName: string;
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
      // Drive keeps this next to the name, also when the name had to change.
      originalFilename: input.originalName,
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
    sortedCache.clear();
    // Counts new uploads at once, without asking Drive for everything again.
    if (file.parents?.[0] && storedCache && !storedCache.files.some((f) => f.id === file.id)) storedCache.files.push(toStored(file));
    if (file.parents?.[0]) folderIndexes.get(file.parents[0])?.files.set(file.id, toKnown(file));
    return { done: true, item: toItem(file) };
  }
  const error = await toDriveError(res);
  if (error.code === "drive_full" || res.status >= 500 || res.status === 429) throw error;
  throw new DriveError(410, "session_expired", "The upload session ended and has to start again.");
}
