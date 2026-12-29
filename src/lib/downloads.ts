import "server-only";
import { randomBytes } from "node:crypto";
import { DriveError, fetchContent, listFolderFiles, requireFile, requirePlace, toDriveError, type DriveFile } from "./drive";
import { isClosed, REFUSED } from "./download-rules";
import { foldersIn, HIDDEN, reaches, type Limit } from "./folder-access";
import type { DownloadPlan } from "./types";
import type { ZipEntry } from "./zip";

/** Small enough to start again after a problem, and for the storage of a phone. */
const PART_BYTES = 2e9;
const PLAN_MS = 24 * 3_600_000;
const MAX_PLANS = 100;
export const MAX_SELECTED = 2000;

type StoredFile = { id: string; path: string; size: number; modified: number };
type Plan = { at: number; name: string; folders: string[]; parts: StoredFile[][] };
const shared = globalThis as typeof globalThis & { tripshotsDownloads?: Map<string, Plan> };
const plans = (): Map<string, Plan> => (shared.tripshotsDownloads ??= new Map());

/** Names that every system can unpack. */
function safe(name: string): string {
  const cleaned = name.replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu, "_").replace(/[. ]+$/, "").trim();
  return cleaned || "Unnamed";
}

/** Two files in one folder can have the same name in Drive, but not on a disk. */
function unique(path: string, used: Set<string>): string {
  const dot = path.lastIndexOf(".");
  const split = dot > path.lastIndexOf("/") + 1 ? dot : path.length;
  let result = path;
  for (let n = 1; used.has(result.toLowerCase()); n++) result = `${path.slice(0, split)}-${n}${path.slice(split)}`;
  used.add(result.toLowerCase());
  return result;
}

/** Works out what goes into which ZIP file. Without `ids` it is everything in the folder. Files in closed folders are left out. */
export async function planDownload(folderId: string, ids: string[] | null, closed: Set<string>, limit: Limit): Promise<DownloadPlan> {
  const place = await requirePlace(folderId);
  const { trip, person } = place;
  if (!foldersIn(place, limit).length || (person && !reaches(limit, place))) throw HIDDEN();
  let files: DriveFile[] = [];
  if (ids) {
    const distinct = [...new Set(ids)];
    for (let i = 0; i < distinct.length; i += 10) files.push(...(await Promise.all(distinct.slice(i, i + 10).map(requireFile))));
    if (limit) for (const file of files) if (!reaches(limit, await requirePlace(file.parents![0]))) throw new DriveError(404, "not_found", "File not found.");
  } else {
    files.push(...(await listFolderFiles(foldersIn(place, limit))));
  }
  if (!files.length) throw new DriveError(404, "empty", "There is nothing to download here yet.");
  const found = files.length;
  if (closed.size) {
    const open = await Promise.all(files.map(async (f) => !isClosed(closed, await requirePlace(f.parents![0]))));
    files = files.filter((_, i) => open[i]);
    if (!files.length) throw REFUSED();
  }

  const folderOf = new Map(trip.people.map((p) => [p.id, safe(p.name)]));
  const used = new Set<string>();
  const entries = files
    .map((file) => ({ file, path: [safe(trip.name), folderOf.get(file.parents?.[0] ?? ""), safe(file.name)].filter(Boolean).join("/") }))
    .sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }) || a.file.id.localeCompare(b.file.id))
    .map(({ file, path }) => ({ id: file.id, path: unique(path, used), size: Number(file.size ?? 0), modified: Date.parse(file.modifiedTime ?? file.createdTime) }));

  const parts: StoredFile[][] = [[]];
  let bytes = 0;
  for (const entry of entries) {
    if (bytes && bytes + entry.size > PART_BYTES) {
      parts.push([]);
      bytes = 0;
    }
    parts.at(-1)!.push(entry);
    bytes += entry.size;
  }

  const all = plans();
  for (const [id, plan] of all) if (Date.now() - plan.at > PLAN_MS || all.size >= MAX_PLANS) all.delete(id);
  const id = randomBytes(18).toString("base64url");
  const name = [trip.name, person?.name, ids && "selected"].filter(Boolean).join(" - ");
  all.set(id, { at: Date.now(), name: safe(name), folders: [...new Set(files.map((f) => f.parents![0]))], parts });
  return { id, skipped: found - files.length, parts: parts.map((part) => ({ files: part.length, bytes: part.reduce((sum, f) => sum + f.size, 0) })) };
}

export async function openPart(id: string, number: number, closed: Set<string>, limit: Limit): Promise<{ name: string; entries: ZipEntry[] }> {
  const plan = plans().get(id);
  const part = plan?.parts[number - 1];
  if (!plan || !part) throw new DriveError(410, "expired", "This download has expired. Go back to TripShots and start it again.");
  // Downloads can be turned off after this one was prepared.
  if (closed.size) for (const folder of plan.folders) if (isClosed(closed, await requirePlace(folder))) throw REFUSED();
  if (limit) for (const folder of plan.folders) if (!reaches(limit, await requirePlace(folder))) throw HIDDEN();
  const entries = part.map(({ id: fileId, path, size, modified }) => ({
    path,
    size,
    modified: new Date(modified),
    open: async (from: number, signal: AbortSignal) => {
      const res = await fetchContent(fileId, from ? `bytes=${from}-` : null, signal);
      if (!res.ok || !res.body) throw await toDriveError(res);
      if (from && res.status !== 206) {
        await res.body.cancel();
        throw new Error("Google Drive did not continue the file");
      }
      return res.body;
    },
  }));
  return { name: `${plan.name}${plan.parts.length > 1 ? ` - part ${number} of ${plan.parts.length}` : ""}.zip`, entries };
}
