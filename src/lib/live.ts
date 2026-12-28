import "server-only";
import { statfs } from "node:fs/promises";
import type { NextRequest } from "next/server";
import { driveSpace } from "./drive";
import { copiesInWork } from "./playable";
import { currentPresence, databaseSize, recentEvents, visitorId, visitorNames } from "./social";
import { DATA_DIR } from "./store";
import type { LiveView } from "./types";

/** What goes through the server at this moment. Kept in memory only, so a restart starts empty. */
type Sending = { visitor: string | null; folder: string; name: string; size: number; received: number; at: number };
type Fetching = { visitor: string | null; name: string; files: number; size: number; sent: number; at: number };
type Sample = { at: number; bytes: number; up: boolean; owner: string };

const RATE_MS = 30_000;
const STALLED_MS = 60_000;
const FORGET_MS = 10 * 60_000;
const shared = globalThis as typeof globalThis & { tripshotsLive?: { sending: Map<string, Sending>; fetching: Map<object, Fetching>; samples: Sample[] } };
const live = (): NonNullable<typeof shared.tripshotsLive> => (shared.tripshotsLive ??= { sending: new Map(), fetching: new Map(), samples: [] });

function sample(bytes: number, up: boolean, owner: string) {
  const { samples } = live();
  const now = Date.now();
  while (samples.length && samples[0].at < now - RATE_MS) samples.shift();
  // Small pieces of the same second are added up, so the list stays short.
  const last = samples.findLast((s) => s.up === up && s.owner === owner);
  if (last && now - last.at < 1000) last.bytes += bytes;
  else samples.push({ at: now, bytes, up, owner });
}

const ownerOf = (visitor: string | null, folder: string) => visitor ?? `folder:${folder}`;

/** Called with every piece of an upload. `received` is null when the file is complete. */
export function noteSending(req: NextRequest, file: { uri: string; size: number; name?: string; folder?: string }, received: number | null, bytes = 0) {
  const { sending } = live();
  const visitor = visitorId(req);
  const folder = file.folder ?? "";
  if (bytes) sample(bytes, true, ownerOf(visitor, folder));
  if (received === null) sending.delete(file.uri);
  else sending.set(file.uri, { visitor, folder, name: file.name ?? "A file", size: file.size, received, at: Date.now() });
}

/** Passes a file on unchanged and counts its bytes. With `download`, it is listed until it ends. */
export function counted(req: NextRequest, body: ReadableStream<Uint8Array>, download: { name: string; files: number; size: number } | null): ReadableStream<Uint8Array> {
  const { fetching } = live();
  const visitor = visitorId(req);
  const key = {};
  const entry: Fetching | null = download && { ...download, visitor, sent: 0, at: Date.now() };
  if (entry) fetching.set(key, entry);
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          fetching.delete(key);
          return controller.close();
        }
        sample(value.byteLength, false, visitor ?? "");
        if (entry) Object.assign(entry, { sent: entry.sent + value.byteLength, at: Date.now() });
        controller.enqueue(value);
      } catch (error) {
        fetching.delete(key);
        controller.error(error);
      }
    },
    cancel(reason) {
      fetching.delete(key);
      return reader.cancel(reason);
    },
  });
}

const rateOf = (up: boolean, owner?: string) =>
  Math.round(live().samples.filter((s) => s.up === up && s.at > Date.now() - RATE_MS && (owner === undefined || s.owner === owner)).reduce((sum, s) => sum + s.bytes, 0) / (RATE_MS / 1000));

/** Who would be interrupted by an update. Phones that stopped sending do not count. */
export async function workload(): Promise<LiveView["workload"]> {
  const { sending, fetching } = live();
  const recent = ({ at }: { at: number }) => Date.now() - at < STALLED_MS;
  const online = currentPresence();
  const bytesLeft = new Map<string, number>();
  for (const s of sending.values()) if (recent(s)) { const owner = ownerOf(s.visitor, s.folder); bytesLeft.set(owner, (bytesLeft.get(owner) ?? 0) + s.size - s.received); }
  // The page knows about the files that still wait for their turn.
  for (const [id, p] of online) if (p.left) bytesLeft.set(id, p.bytesLeft);
  const seconds = [...bytesLeft].map(([owner, bytes]) => (rateOf(true, owner) ? bytes / rateOf(true, owner) : null));
  return {
    uploading: bytesLeft.size,
    downloading: [...fetching.values()].filter(recent).length,
    playing: [...online.values()].filter((p) => p.playing).length,
    // Everyone uploads at the same time, so the slowest one decides.
    secondsLeft: seconds.some((s) => s === null) ? null : Math.round(Math.max(0, ...(seconds as number[]))),
  };
}

export async function liveView(): Promise<LiveView> {
  const now = Date.now();
  const { sending, fetching } = live();
  for (const map of [sending, fetching] as Map<unknown, { at: number }>[]) for (const [key, entry] of map) if (now - entry.at > FORGET_MS) map.delete(key);
  const online = currentPresence();
  const ids = [...online.keys(), ...[...sending.values(), ...fetching.values()].flatMap((s) => s.visitor ?? [])];
  const [whoIs, events, database, disk, drive] = await Promise.all([
    visitorNames(ids), recentEvents().catch(() => []), databaseSize(),
    statfs(DATA_DIR).then((d) => ({ free: d.bavail * d.bsize, total: d.blocks * d.bsize }), () => null),
    driveSpace(),
  ]);

  const uploads = new Map<string, LiveView["uploads"][number]>();
  const uploader = (owner: string, visitor: string | null, folder: string) => {
    let row = uploads.get(owner);
    if (!row) uploads.set(owner, (row = { name: (visitor && whoIs(visitor).name) || folder || null, device: visitor ? whoIs(visitor).device : "", total: 0, left: 0, failed: 0, bytesLeft: 0, rate: rateOf(true, owner), files: [] }));
    return row;
  };
  for (const [id, p] of online) if (p.left || p.failed) Object.assign(uploader(id, id, ""), { total: p.total, left: p.left, failed: p.failed, bytesLeft: p.bytesLeft });
  for (const s of sending.values()) uploader(ownerOf(s.visitor, s.folder), s.visitor, s.folder).files.push({ name: s.name, size: s.size, received: s.received, stalled: now - s.at > STALLED_MS });

  return {
    online: online.size,
    workload: await workload(),
    up: rateOf(true),
    down: rateOf(false),
    uploads: [...uploads.values()],
    watching: [...online].flatMap(([id, p]) => (p.item ? [{ ...whoIs(id), file: p.item.name, kind: p.item.kind, playing: p.playing }] : [])),
    downloads: [...fetching.values()].map(({ visitor, name, files, size, sent }) => ({ name: visitor ? whoIs(visitor).name : null, device: visitor ? whoIs(visitor).device : "", file: name, files, size, sent })),
    copies: copiesInWork(),
    events,
    database,
    disk,
    drive,
  };
}
