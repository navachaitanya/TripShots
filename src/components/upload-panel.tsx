"use client";

import { useEffect, useRef, useState } from "react";
import { Check, CircleAlert, Copy, Film, FolderHeart, FolderOpen, FolderPlus, Image as ImageIcon, Images, RotateCw } from "lucide-react";
import { api, ApiError, formatDay, formatSize, formatTime } from "@/lib/client";
import { addFiles, clearFinished, retryFailed, type Upload } from "@/lib/uploads";
import { mediaType } from "@/lib/media-types";
import type { Folder, Trip } from "@/lib/types";

// Naming HEIC here asks iPhones to hand over the original instead of a JPEG copy.
const ACCEPT = "image/*,video/*,image/heic,image/heif,.heic,.heif,.dng,.mov,.mp4";
const folderKey = (tripId: string) => `tripshots.folder.${tripId}`;

export function UploadPanel({ trip, uploads, onCreated }: { trip: Trip; uploads: Upload[]; onCreated: (tripId: string, folder: Folder) => void }) {
  const [mineId, setMineId] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const chooser = useRef<HTMLDivElement>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const queue = useRef<HTMLDivElement>(null);
  const mine = trip.people.find((p) => p.id === mineId) ?? null;

  useEffect(() => {
    setMissing(false);
    try {
      setMineId(localStorage.getItem(folderKey(trip.id)));
    } catch {}
  }, [trip.id]);

  function choose(folder: Folder | null) {
    setMineId(folder?.id ?? null);
    setMissing(false);
    try {
      if (folder) localStorage.setItem(folderKey(trip.id), folder.id);
      else localStorage.removeItem(folderKey(trip.id));
    } catch {}
  }

  function hasFolder() {
    if (mine) return true;
    setMissing(true);
    chooser.current?.scrollIntoView({ block: "center" });
    chooser.current?.querySelector<HTMLElement>("button, input")?.focus({ preventScroll: true });
    return false;
  }

  function add(list: FileList | null) {
    if (!list?.length || !hasFolder() || !mine) return;
    addFiles(Array.from(list), mine, trip);
    // On phones the progress list starts below the screen, so bring it into view.
    requestAnimationFrame(() => queue.current?.scrollIntoView({ block: "start" }));
  }

  function pick(input: React.RefObject<HTMLInputElement | null>) {
    if (hasFolder()) input.current?.click();
  }

  return (
    <div className="grid max-w-3xl gap-6">
      <div ref={chooser}>
        {mine ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p className="flex min-w-0 items-center gap-2.5 text-lg"><FolderHeart size={22} className="shrink-0 text-forest" aria-hidden /><span className="min-w-0 break-words">Your folder: <strong>{mine.name}</strong></span></p>
            <button type="button" onClick={() => choose(null)} className="btn px-3 text-forest hover:bg-moss">Change</button>
          </div>
        ) : (
          <FolderChooser
            trip={trip}
            missing={missing}
            onChoose={choose}
            onCreated={(folder) => {
              onCreated(trip.id, folder);
              choose(folder);
            }}
          />
        )}
      </div>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
        onDrop={(e) => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}
        className={`rounded-lg border-2 border-dashed px-5 py-8 sm:px-8 sm:py-10 ${dragging ? "border-forest bg-moss" : "border-[#b9b8a1] bg-surface"}`}
      >
        <h2 className="text-xl font-bold tracking-tight">Add photos and videos</h2>
        <p className="mt-1 max-w-prose text-muted">
          Choose as many as you like. TripShots sends each file as it is, with no resizing or editing.
          <span className="hidden md:inline"> You can also drop files here.</span>
        </p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <button type="button" onClick={() => pick(mediaInput)} className="btn bg-forest text-white hover:bg-forest-deep">
            <Images size={19} aria-hidden /> Choose photos and videos
          </button>
          <button type="button" onClick={() => pick(filesInput)} className="btn border border-line bg-surface hover:bg-moss">
            <FolderOpen size={19} aria-hidden /> Browse files
          </button>
        </div>
        {/* Reset the value so the same file can be chosen again. */}
        <input ref={mediaInput} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} aria-label="Photos and videos" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <input ref={filesInput} type="file" multiple className="sr-only" tabIndex={-1} aria-label="Files" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <p className="mt-4 text-sm text-ochre">Files cannot be deleted here after they are uploaded.</p>
      </div>

      <div ref={queue} className="scroll-mt-20 empty:hidden md:scroll-mt-6"><UploadList uploads={uploads} /></div>

      <details className="rounded-md border border-line bg-surface px-4">
        <summary className="py-3 font-semibold">Keep full quality and location on your phone</summary>
        <div className="grid gap-3 pb-4 text-[15px] text-muted">
          <p><strong className="text-ink">iPhone:</strong> in the photo picker, tap Options (or the menu button), choose Current as the format and keep Location on. For an exact copy of the original, save it to the Files app first, then use Browse files.</p>
          <p><strong className="text-ink">Android:</strong> the photo picker can remove the location from photos. Use Browse files to send the untouched file.</p>
          <p>Keep this page open until everything is uploaded. If the connection drops, the upload continues from where it stopped.</p>
        </div>
      </details>
    </div>
  );
}

function FolderChooser({ trip, missing, onChoose, onCreated }: { trip: Trip; missing: boolean; onChoose: (folder: Folder) => void; onCreated: (folder: Folder) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setError("Enter your name first.");
    setBusy(true);
    setError(null);
    try {
      const { folder } = await api<{ folder: Folder }>("folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tripId: trip.id, name }),
      });
      onCreated(folder);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The folder could not be created.");
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="folder-title" className={`rounded-lg border bg-surface px-5 py-5 sm:px-8 sm:py-6 ${missing ? "border-clay" : "border-line"}`}>
      <h2 id="folder-title" className="text-xl font-bold tracking-tight">Choose your folder</h2>
      <p role={missing ? "alert" : undefined} className={`mt-1 ${missing ? "font-semibold text-clay" : "text-muted"}`}>
        {missing ? "Choose or create your folder first, then add your photos." : "Everything you add goes into the folder with your name."}
      </p>
      {trip.people.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {trip.people.map((person) => (
            <li key={person.id} className="min-w-0"><button type="button" onClick={() => onChoose(person)} className="btn max-w-full border border-line bg-sand px-4 hover:bg-moss"><span className="truncate">{person.name}</span></button></li>
          ))}
        </ul>
      )}
      <form onSubmit={create} className="mt-5">
        <label htmlFor="folder-name" className="mb-1.5 block font-semibold">{trip.people.length ? "Not in the list? Enter your name" : "Your name"}</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            id="folder-name"
            value={name}
            maxLength={40}
            autoComplete="name"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "folder-error" : undefined}
            onChange={(e) => { setName(e.target.value); setError(null); }}
            className={`h-12 w-full rounded-md border bg-white px-3.5 text-base sm:max-w-72 ${error ? "border-clay" : "border-line"}`}
          />
          <button type="submit" disabled={busy} className="btn h-12 bg-forest text-white hover:bg-forest-deep disabled:opacity-60"><FolderPlus size={19} aria-hidden /> {busy ? "Creating" : "Create my folder"}</button>
        </div>
        {error && <p id="folder-error" role="alert" className="mt-1.5 text-sm font-semibold text-clay">{error}</p>}
      </form>
    </section>
  );
}

export const isFinished = (u: Upload) => u.status === "done" || u.status === "duplicate";

export function totals(uploads: Upload[]) {
  const valid = uploads.filter((u) => u.status !== "failed");
  const total = valid.reduce((sum, u) => sum + u.file.size, 0);
  const sent = valid.reduce((sum, u) => sum + u.sent, 0);
  return { count: valid.length, finished: valid.filter(isFinished).length, failed: uploads.length - valid.length, percent: percentOf(sent, total, valid.every(isFinished)) };
}

/** Never shows 100% before Drive has confirmed the file. */
const percentOf = (sent: number, total: number, finished: boolean) => (finished ? 100 : total ? Math.min(99, Math.floor((sent / total) * 100)) : 0);

export function ProgressBar({ percent, label }: { percent: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-1.5 overflow-hidden rounded-sm bg-line">
      <div className="h-full bg-forest transition-[width] duration-200" style={{ width: `${percent}%` }} />
    </div>
  );
}

function UploadList({ uploads }: { uploads: Upload[] }) {
  if (!uploads.length) return null;
  const { count, finished, failed, percent } = totals(uploads);
  return (
    <section aria-labelledby="queue-title">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4">
        <h2 id="queue-title" className="text-xl font-bold tracking-tight" aria-live="polite">
          {finished === count ? `${finished} uploaded` : `${finished} of ${count} uploaded`}
          {failed > 0 && <span className="text-clay">, {failed} failed</span>}
        </h2>
        <div className="flex gap-2">
          {failed > 0 && <button type="button" className="btn px-3 text-forest hover:bg-moss" onClick={() => retryFailed()}>Retry failed</button>}
          {finished > 0 && <button type="button" className="btn px-3 text-forest hover:bg-moss" onClick={clearFinished}>Clear finished</button>}
        </div>
      </div>
      {count > 0 && <div className="mb-3 mt-1"><ProgressBar percent={percent} label="All uploads" /></div>}
      <ul className="divide-y divide-line rounded-md border border-line bg-surface">
        {uploads.map((u) => <UploadRow key={u.key} upload={u} />)}
      </ul>
    </section>
  );
}

function UploadRow({ upload: u }: { upload: Upload }) {
  const type = mediaType(u.file.name, u.file.type);
  const Icon = type?.startsWith("video/") ? Film : ImageIcon;
  const percent = percentOf(u.sent, u.file.size, isFinished(u));
  const when = u.finishedAt ? `${formatDay(u.finishedAt)}, ${formatTime(u.finishedAt)}` : "";
  const status = {
    waiting: "Waiting",
    uploading: `${formatSize(u.sent)} of ${formatSize(u.file.size)}`,
    retrying: "Connection lost. Trying again",
    done: `Uploaded ${when}`,
    duplicate: "Already in this trip",
    failed: u.error ?? "Upload failed",
  }[u.status];
  return (
    <li className="grid grid-cols-[24px_1fr_auto] items-center gap-3 px-4 py-3 [contain-intrinsic-size:auto_72px] [content-visibility:auto]">
      <Icon size={20} className="text-muted" aria-hidden />
      <div className="min-w-0">
        <p className="truncate font-medium">{u.file.name}</p>
        <p className={`text-sm ${u.status === "failed" ? "text-clay" : u.status === "retrying" ? "text-ochre" : "text-muted"}`}>
          {status}<span className="text-muted">{u.status !== "uploading" && ` · ${formatSize(u.file.size)}`} · {u.trip.name} / {u.folder.name}</span>
        </p>
        {(u.status === "uploading" || u.status === "retrying") && <div className="mt-2"><ProgressBar percent={percent} label={u.file.name} /></div>}
      </div>
      <div className="flex min-w-11 justify-end text-sm font-semibold tabular-nums">
        {u.status === "done" && <Check size={20} className="text-forest" aria-label="Uploaded" />}
        {u.status === "duplicate" && <Copy size={18} className="text-muted" aria-label="Already uploaded" />}
        {(u.status === "uploading" || u.status === "retrying") && `${percent}%`}
        {u.status === "failed" && (type && u.file.size > 0
          ? <button type="button" className="grid size-11 place-items-center rounded-md text-forest hover:bg-moss" onClick={() => retryFailed(u.key)} aria-label={`Retry ${u.file.name}`}><RotateCw size={18} /></button>
          : <CircleAlert size={20} className="text-clay" aria-label="Failed" />)}
      </div>
    </li>
  );
}
