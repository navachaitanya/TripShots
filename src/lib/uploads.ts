import { useSyncExternalStore } from "react";
import { checksum } from "./checksum";
import { api, ApiError, BASE, errorFrom } from "./client";
import { mediaType } from "./media-types";
import type { Folder, Item } from "./types";
import { allUploads, forgetUpload, hasRoom, PIECE, readStored, saveUpload, storePiece } from "./vault";

// Drive needs chunks in multiples of 256 KB.
const CHUNK = 8 * 1024 * 1024;
const PARALLEL = 2;
const MAX_TRIES = 8;
const READ_TRIES = 4;
const KEEP_MS = 7 * 86_400_000;

export type DuplicateChoice = "skip" | "replace" | "keep";

export type Upload = {
  key: string;
  /** The name the file had on the device. */
  name: string;
  size: number;
  type: string;
  lastModified: number;
  /** null after a reload, when only the copy in the browser's storage is left */
  file: File | null;
  folder: Folder;
  trip: Folder;
  status: "waiting" | "checking" | "uploading" | "retrying" | "asking" | "done" | "skipped" | "replaced" | "failed";
  sent: number;
  /** The whole file is in the browser's storage. */
  stored: boolean;
  error?: string;
  /** The device no longer lets the page read the file, so it has to be chosen again. */
  needsFile?: boolean;
  /** Would work with another try, for example after a lost connection. */
  temporary?: boolean;
  sha?: string;
  /** The identical file that is already in the folder. */
  existing?: string;
  choice?: DuplicateChoice;
  /** The name in Drive, when another file already had the original name. */
  storedAs?: string;
  finishedAt?: string;
};

type UploadState = { done: true; item: Item } | { done: false; received: number };

let uploads: Upload[] = [];
let active = 0;
const tickets = new Map<string, string>();
/** The answer for all duplicates, until the queue is empty. */
let forAll: DuplicateChoice | null = null;
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
/** Tells the tabs apart, so two open tabs do not send the same file. */
const tab = typeof window === "undefined" ? "" : newKey();
const listeners = new Set<() => void>();
const doneListeners = new Set<(folderId: string, item: Item) => void>();
let wakeLock: WakeLockSentinel | null = null;

const EMPTY: Upload[] = [];
const isOpen = (u: Upload) => ["waiting", "checking", "uploading", "retrying"].includes(u.status);
const current = (key: string) => uploads.find((u) => u.key === key);

function update(key: string, patch: Partial<Upload>) {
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

function changed() {
  listeners.forEach((fn) => fn());
  pump();
  stash();
}

const remember = (u: Upload) =>
  saveUpload({ key: u.key, tab, name: u.name, size: u.size, type: u.type, lastModified: u.lastModified, folder: u.folder, trip: { id: u.trip.id, name: u.trip.name }, ticket: tickets.get(u.key), complete: u.stored, addedAt: Date.now() });

export function addFiles(files: File[], folder: Folder, trip: Folder) {
  const added: Upload[] = [];
  for (const file of files) {
    // A file that could not be read any more continues where it stopped, once it is chosen again.
    const lost = uploads.find((u) => u.needsFile && u.size === file.size && (u.name === file.name || u.lastModified === file.lastModified));
    if (lost) {
      uploads = uploads.map((u) => (u === lost ? { ...u, file, status: "waiting", needsFile: false, error: undefined } : u));
      continue;
    }
    const queued = (u: Upload) => (isOpen(u) || u.status === "asking") && u.folder.id === folder.id && u.name === file.name && u.size === file.size && u.lastModified === file.lastModified;
    if (uploads.some(queued)) continue;
    const error = file.size === 0 ? "This file is empty." : mediaType(file.name, file.type) ? undefined : "Only photos and videos can be added.";
    added.push({ key: newKey(), name: file.name, size: file.size, type: file.type, lastModified: file.lastModified, file, folder, trip, status: error ? "failed" : "waiting", sent: 0, stored: false, error });
  }
  uploads = [...uploads, ...added];
  changed();
}

export const canRetry = (u: Upload) => u.status === "failed" && !u.needsFile && u.size > 0 && mediaType(u.name, u.type) !== null;

function retry(which: (u: Upload) => boolean) {
  if (!uploads.some((u) => canRetry(u) && which(u))) return;
  uploads = uploads.map((u) => (canRetry(u) && which(u) ? { ...u, status: "waiting", error: undefined, temporary: false } : u));
  changed();
}
export const retryFailed = (key?: string) => retry((u) => key === undefined || u.key === key);

/** Takes a file out of the list. Nothing in Drive changes. */
export function removeUpload(key: string) {
  uploads = uploads.filter((u) => u.key !== key || !(u.status === "failed" || u.status === "waiting"));
  if (!current(key)) {
    tickets.delete(key);
    forgetUpload(key);
  }
  changed();
}

export function clearFinished() {
  uploads = uploads.filter((u) => !isFinished(u));
  listeners.forEach((fn) => fn());
}

export const isFinished = (u: Upload) => u.status === "done" || u.status === "skipped" || u.status === "replaced";

/** Answers the question about one identical file, or about all of them. */
export function answerDuplicate(key: string, choice: DuplicateChoice, all: boolean) {
  if (all) forAll = choice;
  uploads = uploads.map((u) => (u.status === "asking" && (all || u.key === key) ? { ...u, choice, status: "waiting" } : u));
  changed();
}

// ---- Copies in the browser's storage ----

let stashing = false;

/** Copies the chosen files one after another. This is much faster than uploading them. */
async function stash() {
  if (stashing) return;
  stashing = true;
  const tried = new Set<string>();
  try {
    for (;;) {
      const next = uploads.find((u) => isOpen(u) && !u.stored && u.file && !tried.has(u.key));
      if (!next?.file) break;
      tried.add(next.key);
      if (!(await hasRoom(next.size)) || !(await remember(next))) continue;
      try {
        for (let index = 0; index * PIECE < next.size && current(next.key); index++) {
          const data = await next.file.slice(index * PIECE, (index + 1) * PIECE).arrayBuffer();
          if (data.byteLength !== Math.min(PIECE, next.size - index * PIECE)) throw new Error("incomplete");
          await storePiece(next.key, index, data);
        }
        const now = current(next.key);
        if (now && !isFinished(now)) {
          update(next.key, { stored: true });
          await remember({ ...now, stored: true });
        } else await forgetUpload(next.key);
      } catch {
        // The upload itself reads the file again and says so when that is not possible.
      }
    }
  } finally {
    stashing = false;
  }
}

async function read(key: string, from: number, to: number): Promise<ArrayBuffer> {
  const saved = await readStored(key, from, to);
  if (saved) return saved;
  try {
    const data = await current(key)?.file?.slice(from, to).arrayBuffer();
    if (data?.byteLength === to - from) return data;
  } catch {}
  throw new ApiError(0, "unreadable", "Your device closed this file. Choose it again to continue.");
}

const isHeld = async (name: string) => (await navigator.locks.query()).held?.some((lock) => lock.name === name) ?? false;
let restored = false;

/** Continues uploads that were interrupted when the page was closed or reloaded. */
export async function resumeUploads(): Promise<void> {
  if (restored) return;
  restored = true;
  const locks = navigator.locks;
  const work = async () => {
    for (const old of await allUploads()) {
      if (old.tab === tab || current(old.key) || (locks && (await isHeld(`tripshots-tab-${old.tab}`)))) continue;
      if (Date.now() - old.addedAt > KEEP_MS) {
        await forgetUpload(old.key);
        continue;
      }
      if (old.ticket) tickets.set(old.key, old.ticket);
      const upload: Upload = {
        key: old.key, name: old.name, size: old.size, type: old.type, lastModified: old.lastModified, folder: old.folder, trip: old.trip, file: null, sent: 0, stored: old.complete,
        ...(old.complete ? { status: "waiting" } : { status: "failed", needsFile: true, error: "The page was closed before this file was saved. Choose it again to continue." }),
      };
      await remember(upload);
      uploads = [...uploads, upload];
    }
  };
  if (locks) {
    // Held for as long as this tab is open.
    locks.request(`tripshots-tab-${tab}`, () => new Promise(() => {})).catch(() => {});
    await locks.request("tripshots-restore", work).catch(() => {});
  } else await work().catch(() => {});
  changed();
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

/** After unlocking the phone or getting the connection back, everything that only needs another try goes on by itself. */
function comeBack() {
  keepAwake();
  if (document.visibilityState !== "visible" || !navigator.onLine) return;
  retry((u) => Boolean(u.temporary));
  stash();
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", comeBack);
  window.addEventListener("online", comeBack);
}

function pump() {
  while (active < PARALLEL) {
    const next = uploads.find((u) => u.status === "waiting");
    if (!next) break;
    active++;
    update(next.key, { status: "checking" });
    run(next).finally(() => {
      active--;
      pump();
    });
  }
  if (!uploads.some((u) => isOpen(u) || u.status === "asking")) forAll = null;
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

type Started = { ticket: string; name: string } | { needsChecksum: true } | { duplicate: Item } | { replaced: Item };

async function run({ key, name, size, type, lastModified, folder }: Upload) {
  let tries = 0, readTries = 0;
  let offset: number | null = tickets.has(key) ? null : 0;

  const finish = (status: "done" | "skipped" | "replaced", item: Item | null) => {
    tickets.delete(key);
    update(key, { status, sent: size, file: null, finishedAt: item?.uploadedAt, storedAs: item && item.name !== name ? item.name : undefined, error: undefined });
    forgetUpload(key);
    if (status === "done" && item) doneListeners.forEach((fn) => fn(folder.id, item));
  };

  while (true) {
    try {
      let ticket = tickets.get(key);
      if (!ticket) {
        const now = current(key);
        if (!now) return;
        const choice = now.choice ?? forAll;
        if (now.existing && choice === "skip") return finish("skipped", null);
        const started = await api<Started>("uploads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ folderId: folder.id, name, size, type, lastModified, key, sha: now.sha, onDuplicate: choice }),
        });
        if ("needsChecksum" in started) {
          update(key, { status: "checking", sha: await checksum(size, (from, to) => read(key, from, to)) });
          continue;
        }
        if ("duplicate" in started) {
          update(key, { existing: started.duplicate.name });
          if (choice === "skip") return finish("skipped", null);
          return update(key, { status: "asking" });
        }
        if ("replaced" in started) return finish("replaced", started.replaced);
        ticket = started.ticket;
        tickets.set(key, ticket);
        const saved = current(key);
        if (saved) remember(saved);
        offset = 0;
      }
      if (offset === null) {
        const state = await api<UploadState>("uploads", { headers: { "x-upload-ticket": ticket } });
        if (state.done) return finish("done", state.item);
        offset = state.received;
      }
      const from: number = offset;
      const chunk = await read(key, from, Math.min(size, from + CHUNK));
      update(key, { status: "uploading", sent: from });
      const state = await sendChunk(ticket, from, chunk, (bytes) => update(key, { sent: from + Math.min(bytes, chunk.byteLength) }));
      if (state.done) return finish("done", state.item);
      if (state.received > from) tries = readTries = 0;
      else if (++tries >= MAX_TRIES) throw new ApiError(400, "stuck", "Google Drive did not accept this file. Try again later.");
      offset = state.received;
    } catch (cause) {
      const error = cause instanceof ApiError ? cause : new ApiError(0, "network", "The connection was interrupted.");
      if (!current(key)) return;
      if (error.code === "session_expired") tickets.delete(key);
      const temporary = error.code === "session_expired" || error.status === 0 || error.status === 408 || error.status === 429 || (error.status >= 500 && !["drive_full", "not_configured", "drive_auth"].includes(error.code));
      // A locked phone or a lost connection is not the fault of the file, so it does not use up the tries.
      const away = document.visibilityState === "hidden" || !navigator.onLine;
      if (error.code === "unreadable") {
        if (!away && ++readTries >= READ_TRIES) return update(key, { status: "failed", needsFile: true, error: error.message });
      } else if (!temporary || (!away && ++tries >= MAX_TRIES)) {
        return update(key, { status: "failed", error: error.message, temporary });
      }
      offset = tickets.has(key) ? null : 0;
      update(key, { status: "retrying" });
      await pause((away ? 15_000 : Math.min(30_000, 1000 * 2 ** Math.max(0, tries + readTries - 1))) * (0.75 + Math.random() / 2));
    }
  }
}
