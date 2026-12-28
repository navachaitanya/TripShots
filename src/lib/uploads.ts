import { useSyncExternalStore } from "react";
import { api, ApiError, BASE, errorFrom } from "./client";
import { mediaType } from "./media-types";
import type { Folder, Item } from "./types";

// Drive needs chunks in multiples of 256 KB.
const CHUNK = 8 * 1024 * 1024;
const PARALLEL = 2;
const MAX_TRIES = 8;

export type Upload = {
  key: number;
  file: File;
  folder: Folder;
  uploader: string;
  status: "waiting" | "uploading" | "retrying" | "done" | "duplicate" | "failed";
  sent: number;
  error?: string;
  finishedAt?: string;
};

type UploadState = { done: true; item: Item } | { done: false; received: number };

let uploads: Upload[] = [];
let nextKey = 1;
let active = 0;
const tickets = new Map<number, string>();
const listeners = new Set<() => void>();
const doneListeners = new Set<(folderId: string, item: Item) => void>();
let wakeLock: WakeLockSentinel | null = null;

const EMPTY: Upload[] = [];
const isOpen = (u: Upload) => u.status === "waiting" || u.status === "uploading" || u.status === "retrying";

function update(key: number, patch: Partial<Upload>) {
  uploads = uploads.map((u) => (u.key === key ? { ...u, ...patch } : u));
  listeners.forEach((fn) => fn());
}

export function useUploads(): Upload[] {
  return useSyncExternalStore(
    (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    () => uploads,
    () => EMPTY,
  );
}

export function onUploaded(fn: (folderId: string, item: Item) => void) {
  doneListeners.add(fn);
  return () => void doneListeners.delete(fn);
}

export function addFiles(files: File[], folder: Folder, uploader: string) {
  const same = (u: Upload, f: File) =>
    u.folder.id === folder.id && u.status !== "failed" && u.file.name === f.name && u.file.size === f.size && u.file.lastModified === f.lastModified;
  const added = files
    .filter((file) => !uploads.some((u) => same(u, file)))
    .map((file): Upload => {
      const error = file.size === 0 ? "This file is empty." : mediaType(file.name, file.type) ? undefined : "Only photos and videos can be added.";
      return { key: nextKey++, file, folder, uploader, status: error ? "failed" : "waiting", sent: 0, error };
    });
  uploads = [...uploads, ...added];
  listeners.forEach((fn) => fn());
  pump();
}

export function retryFailed(key?: number) {
  uploads = uploads.map((u) =>
    u.status === "failed" && (key === undefined || u.key === key) && u.file.size > 0 && mediaType(u.file.name, u.file.type)
      ? { ...u, status: "waiting", error: undefined }
      : u,
  );
  listeners.forEach((fn) => fn());
  pump();
}

export function clearFinished() {
  uploads = uploads.filter((u) => u.status !== "done" && u.status !== "duplicate");
  listeners.forEach((fn) => fn());
}

function warnBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
}

/** Phones pause pages when the screen turns off, so keep it on while files are being sent. */
async function keepAwake() {
  if (!uploads.some(isOpen)) {
    window.removeEventListener("beforeunload", warnBeforeLeaving);
    wakeLock?.release().catch(() => {});
    wakeLock = null;
    return;
  }
  window.addEventListener("beforeunload", warnBeforeLeaving);
  if (document.visibilityState === "visible" && (!wakeLock || wakeLock.released)) {
    wakeLock = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
    if (!uploads.some(isOpen)) keepAwake();
  }
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", keepAwake);

function pump() {
  while (active < PARALLEL) {
    const next = uploads.find((u) => u.status === "waiting");
    if (!next) break;
    active++;
    update(next.key, { status: "uploading" });
    run(next).finally(() => {
      active--;
      pump();
    });
  }
  keepAwake();
}

/** Waits before a retry, but continues at once when the connection or the page comes back. */
function pause(ms: number) {
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      window.removeEventListener("online", finish);
      document.removeEventListener("visibilitychange", onVisible);
      resolve();
    };
    const onVisible = () => document.visibilityState === "visible" && finish();
    // While offline, wait for the connection instead of using up the retries.
    const timer = setTimeout(() => (navigator.onLine ? finish() : undefined), ms);
    window.addEventListener("online", finish);
    document.addEventListener("visibilitychange", onVisible);
  });
}

function sendChunk(ticket: string, offset: number, body: ArrayBuffer, onProgress: (bytes: number) => void) {
  return new Promise<UploadState>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let stall: ReturnType<typeof setTimeout>;
    // A dropped connection does not always end the request, so end it here and resume later.
    const abort = () => xhr.abort();
    window.addEventListener("offline", abort);
    const settle = () => {
      clearTimeout(stall);
      window.removeEventListener("offline", abort);
    };
    const watch = () => {
      clearTimeout(stall);
      stall = setTimeout(abort, 60_000);
    };
    const fail = () => {
      settle();
      reject(new ApiError(0, "network", "The connection was interrupted."));
    };
    xhr.open("PUT", `${BASE}/api/uploads`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("x-upload-ticket", ticket);
    xhr.setRequestHeader("x-upload-offset", String(offset));
    xhr.upload.onprogress = (e) => {
      watch();
      onProgress(e.loaded);
    };
    xhr.onload = () => {
      settle();
      if (xhr.status !== 200) return reject(errorFrom(xhr.status, xhr.responseText));
      try {
        resolve(JSON.parse(xhr.responseText));
      } catch {
        fail();
      }
    };
    xhr.onerror = xhr.onabort = fail;
    watch();
    xhr.send(body);
  });
}

async function run({ key, file, folder, uploader }: Upload) {
  let tries = 0;
  let offset: number | null = tickets.has(key) ? null : 0;

  const complete = (item: Item, status: "done" | "duplicate") => {
    tickets.delete(key);
    update(key, { status, sent: file.size, finishedAt: item.uploadedAt, error: undefined });
    if (status === "done") doneListeners.forEach((fn) => fn(folder.id, item));
  };

  while (true) {
    try {
      let ticket = tickets.get(key);
      if (!ticket) {
        const started = await api<{ ticket: string } | { duplicate: Item }>("uploads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ folderId: folder.id, name: file.name, size: file.size, type: file.type, lastModified: file.lastModified, uploader }),
        });
        if ("duplicate" in started) return complete(started.duplicate, "duplicate");
        ticket = started.ticket;
        tickets.set(key, ticket);
        offset = 0;
      }
      if (offset === null) {
        const state = await api<UploadState>("uploads", { headers: { "x-upload-ticket": ticket } });
        if (state.done) return complete(state.item, "done");
        offset = state.received;
      }
      const from: number = offset;
      const chunk = await file.slice(from, from + CHUNK).arrayBuffer().catch(() => {
        throw new ApiError(400, "unreadable", "Your device could not read this file. Choose it again.");
      });
      update(key, { status: "uploading", sent: from });
      const state = await sendChunk(ticket, from, chunk, (bytes) => update(key, { sent: from + Math.min(bytes, chunk.byteLength) }));
      if (state.done) return complete(state.item, "done");
      if (state.received > from) tries = 0;
      else if (++tries >= MAX_TRIES) throw new ApiError(400, "stuck", "Google Drive did not accept this file. Try again later.");
      offset = state.received;
    } catch (cause) {
      const error = cause instanceof ApiError ? cause : new ApiError(0, "network", "The connection was interrupted.");
      const expired = error.code === "session_expired";
      if (expired) tickets.delete(key);
      const temporary = expired || error.status === 0 || error.status === 408 || error.status === 429 || (error.status >= 500 && !["drive_full", "not_configured", "drive_auth"].includes(error.code));
      if (!temporary || ++tries >= MAX_TRIES) {
        return update(key, { status: "failed", error: error.message });
      }
      offset = null;
      update(key, { status: "retrying" });
      await pause(Math.min(30_000, 1000 * 2 ** (tries - 1)) * (0.75 + Math.random() / 2));
    }
  }
}
