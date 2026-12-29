"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Check, CircleAlert, Copy, Film, FolderHeart, FolderOpen, FolderPlus, Image as ImageIcon, Images, RotateCw, X } from "lucide-react";
import { formatDay, formatSize, formatTime, formatDuration } from "@/lib/client";
import type { Estimate } from "@/lib/estimate";
import { addFiles, canRetry, clearFinished, isFinished, removeUpload, retryFailed, type Upload } from "@/lib/uploads";
import { mediaType } from "@/lib/media-types";
import type { Folder, Trip } from "@/lib/types";

// Naming HEIC here asks iPhones to hand over the original instead of a JPEG copy.
const ACCEPT = "image/*,video/*,image/heic,image/heif,.heic,.heif,.dng,.mov,.mp4";

type PanelProps = { trip: Trip; mine: Folder | null; uploads: Upload[]; estimate: Estimate | null; onCreate: () => void; onOpenFolders: () => void };

/** The folder itself is chosen in the sidebar, which phones open with onOpenFolders. */
export function UploadPanel({ trip, mine, uploads, estimate, onCreate, onOpenFolders }: PanelProps) {
  const [missing, setMissing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const chooser = useRef<HTMLDivElement>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const queue = useRef<HTMLDivElement>(null);
  const hasPeople = trip.people.length > 0;
  const [android, setAndroid] = useState(false);
  useEffect(() => setAndroid(/Android/.test(navigator.userAgent)), []);

  useEffect(() => setMissing(false), [trip.id, mine?.id]);

  function hasFolder() {
    if (mine) return true;
    setMissing(true);
    chooser.current?.scrollIntoView({ block: "center" });
    chooser.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    return false;
  }

  function add(list: FileList | null) {
    if (!list?.length) return;
    // Files that are chosen again already know their folder.
    const target = mine ?? uploads.find((u) => u.needsFile)?.folder;
    if (!target) return void hasFolder();
    addFiles(Array.from(list), target, trip);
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
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <p className="flex min-w-0 items-center gap-2.5 text-lg"><FolderHeart size="1.375rem" className="shrink-0 text-forest" aria-hidden /><span className="min-w-0 break-words">Uploading to: <strong>{mine.name}</strong></span></p>
              <button type="button" onClick={onOpenFolders} className="btn px-3 text-forest hover:bg-moss md:hidden">Change</button>
            </div>
            <p className="mt-1 hidden text-muted md:block">Not your folder? Choose another one on the left.</p>
          </>
        ) : (
          <section aria-labelledby="folder-title" className={`rounded-lg border bg-surface px-5 py-5 sm:px-8 sm:py-6 ${missing ? "border-clay" : "border-line"}`}>
            <h2 id="folder-title" className="text-xl font-bold tracking-tight">
              {hasPeople ? <>Create a folder or choose yours<span className="hidden md:inline"> on the left</span></> : "Create your folder"}
            </h2>
            <p role={missing ? "alert" : undefined} className={`mt-1 ${missing ? "font-semibold text-clay" : "text-muted"}`}>
              {missing ? "You need a folder before you can add photos." : "Then start uploading. Everything you add goes into that folder."}
            </p>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <button type="button" onClick={onCreate} className="btn bg-forest text-white hover:bg-forest-deep"><FolderPlus size="1.1875rem" aria-hidden /> Create my folder</button>
              {hasPeople && <button type="button" onClick={onOpenFolders} className="btn border border-line bg-surface hover:bg-moss md:hidden"><FolderOpen size="1.1875rem" aria-hidden /> Choose my folder</button>}
            </div>
          </section>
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
          {/* Android's photo picker replaces names with numbers, so Android gets the file browser first. */}
          <button type="button" onClick={() => pick(android ? filesInput : mediaInput)} className="btn bg-forest text-white hover:bg-forest-deep">
            <Images size="1.1875rem" aria-hidden /> Choose photos and videos
          </button>
          <button type="button" onClick={() => pick(android ? mediaInput : filesInput)} className="btn border border-line bg-surface hover:bg-moss">
            <FolderOpen size="1.1875rem" aria-hidden /> {android ? "Use the photo picker" : "Browse files"}
          </button>
        </div>
        {android && (
          <p className="mt-4 max-w-prose text-[0.9375rem] text-muted">
            <strong className="text-ink">Keep the original names:</strong> use Choose photos and videos, open the menu and pick Images, Videos or your Camera folder. The photo picker replaces the names with numbers, can remove the location, and stops at 100 files.
          </p>
        )}
        {/* Reset the value so the same file can be chosen again. */}
        <input ref={mediaInput} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} aria-label="Photos and videos" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <input ref={filesInput} type="file" multiple className="sr-only" tabIndex={-1} aria-label="Files" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <p className="mt-4 text-sm text-ochre">Files cannot be deleted here after they are uploaded.</p>
      </div>

      <div ref={queue} className="scroll-mt-20 empty:hidden md:scroll-mt-6"><UploadList uploads={uploads} estimate={estimate} onChooseAgain={() => filesInput.current?.click()} /></div>

      <details className="rounded-md border border-line bg-surface px-4">
        <summary className="py-3 font-semibold">Keep full quality and location on your phone</summary>
        <div className="grid gap-3 pb-4 text-[0.9375rem] text-muted">
          <p><strong className="text-ink">iPhone:</strong> in the photo picker, tap Options (or the menu button), choose Current as the format and keep Location on. For an exact copy of the original, save it to the Files app first, then use Browse files.</p>
          <p><strong className="text-ink">Android:</strong> Choose photos and videos opens your files, which keeps the name, the location and the full quality. The photo picker can change them.</p>
          <p>Keep this page open until everything is uploaded. If the connection drops, the phone locks or the page closes, open TripShots again on the same device and the upload continues from where it stopped.</p>
        </div>
      </details>
    </div>
  );
}

export function totals(uploads: Upload[]) {
  const valid = uploads.filter((u) => u.status !== "failed");
  const total = valid.reduce((sum, u) => sum + u.size, 0);
  const sent = valid.reduce((sum, u) => sum + u.sent, 0);
  return { count: valid.length, finished: valid.filter(isFinished).length, failed: uploads.length - valid.length, percent: percentOf(sent, total, valid.every(isFinished)) };
}

export const timeLeft = ({ seconds }: Estimate) => { const text = `${formatDuration(seconds)} left`; return text[0].toUpperCase() + text.slice(1); };

/** Never shows 100% before Drive has confirmed the file. */
const percentOf = (sent: number, total: number, finished: boolean) => (finished ? 100 : total ? Math.min(99, Math.floor((sent / total) * 100)) : 0);

export function ProgressBar({ percent, label }: { percent: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-1.5 overflow-hidden rounded-sm bg-line">
      <div className="h-full bg-forest transition-[width] duration-200" style={{ width: `${percent}%` }} />
    </div>
  );
}

function UploadList({ uploads, estimate, onChooseAgain }: { uploads: Upload[]; estimate: Estimate | null; onChooseAgain: () => void }) {
  if (!uploads.length) return null;
  const { count, finished, failed, percent } = totals(uploads);
  const lost = uploads.filter((u) => u.needsFile).length;
  const retryable = uploads.some(canRetry);
  return (
    <section aria-labelledby="queue-title">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4">
        <h2 id="queue-title" className="text-xl font-bold tracking-tight" aria-live="polite">
          {finished === count ? `${finished} uploaded` : `${finished} of ${count} uploaded`}
          {failed > 0 && <span className="text-clay">, {failed} failed</span>}
        </h2>
        <div className="flex gap-2">
          {retryable && <button type="button" className="btn px-3 text-forest hover:bg-moss" onClick={() => retryFailed()}>Retry failed</button>}
          {finished > 0 && <button type="button" className="btn px-3 text-forest hover:bg-moss" onClick={clearFinished}>Clear finished</button>}
        </div>
      </div>
      {count > 0 && <div className="mb-3 mt-1"><ProgressBar percent={percent} label="All uploads" />{estimate && <p className="mt-1.5 text-sm tabular-nums text-muted">{timeLeft(estimate)}, {formatSize(estimate.rate)}/s</p>}</div>}
      {lost > 0 && (
        <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-clay bg-surface px-4 py-3">
          <p className="min-w-0 flex-1 basis-60">Your device closed {lost === 1 ? "1 file" : `${lost} files`} before {lost === 1 ? "it was" : "they were"} uploaded. Choose {lost === 1 ? "it" : "them"} again and the upload continues where it stopped.</p>
          <button type="button" onClick={onChooseAgain} className="btn bg-forest text-white hover:bg-forest-deep">Choose again</button>
        </div>
      )}
      <ul className="divide-y divide-line rounded-md border border-line bg-surface">
        {uploads.map((u) => <UploadRow key={u.key} upload={u} />)}
      </ul>
    </section>
  );
}

/** Helps to recognise a photo whose name says nothing. */
const takenAt = (time: number) => { const iso = new Date(time).toISOString(); return `${formatDay(iso)}, ${formatTime(iso)}`; };

/** Only the rows that change are drawn again, which matters with hundreds of files. */
const UploadRow = memo(function UploadRow({ upload: u }: { upload: Upload }) {
  const type = mediaType(u.name, u.type);
  const Icon = type?.startsWith("video/") ? Film : ImageIcon;
  const percent = percentOf(u.sent, u.size, isFinished(u));
  const when = u.finishedAt ? `${formatDay(u.finishedAt)}, ${formatTime(u.finishedAt)}` : "";
  const status = {
    waiting: "Waiting",
    checking: "Checking",
    asking: `Identical to ${u.existing}`,
    uploading: `${formatSize(u.sent)} of ${formatSize(u.size)}`,
    retrying: "Interrupted. Trying again",
    done: `Uploaded ${when}${u.storedAs ? ` as ${u.storedAs}` : ""}`,
    skipped: "Skipped, already in this folder",
    replaced: "Replaced the identical file",
    failed: u.error ?? "Upload failed",
  }[u.status];
  return (
    <li className="grid grid-cols-[24px_1fr_auto] items-center gap-3 px-4 py-3 [contain-intrinsic-size:auto_72px] [content-visibility:auto]">
      <Icon size="1.25rem" className="text-muted" aria-hidden />
      <div className="min-w-0">
        <p className="truncate font-medium">{u.name}</p>
        <p className={`text-sm ${u.status === "failed" ? "text-clay" : u.status === "retrying" || u.status === "asking" ? "text-ochre" : "text-muted"}`}>
          {status}<span className="text-muted">{u.status === "failed" && u.lastModified > 0 && ` · from ${takenAt(u.lastModified)}`}{u.status !== "uploading" && ` · ${formatSize(u.size)}`} · {u.trip.name} / {u.folder.name}</span>
        </p>
        {(u.status === "uploading" || u.status === "retrying") && <div className="mt-2"><ProgressBar percent={percent} label={u.name} /></div>}
      </div>
      <div className="flex min-w-11 justify-end text-sm font-semibold tabular-nums">
        {u.status === "done" && <Check size="1.25rem" className="text-forest" aria-label="Uploaded" />}
        {u.status === "replaced" && <Check size="1.25rem" className="text-forest" aria-label="Replaced" />}
        {u.status === "skipped" && <Copy size="1.125rem" className="text-muted" aria-label="Skipped" />}
        {(u.status === "uploading" || u.status === "retrying") && `${percent}%`}
        {u.status === "failed" && (
          <>
            {canRetry(u)
              ? <button type="button" className="grid size-11 place-items-center rounded-md text-forest hover:bg-moss" onClick={() => retryFailed(u.key)} aria-label={`Retry ${u.name}`}><RotateCw size="1.125rem" /></button>
              : <span className="grid size-11 place-items-center"><CircleAlert size="1.25rem" className="text-clay" aria-label="Failed" /></span>}
            <button type="button" className="grid size-11 place-items-center rounded-md text-muted hover:bg-moss" onClick={() => removeUpload(u.key)} aria-label={`Remove ${u.name} from this list`}><X size="1.125rem" /></button>
          </>
        )}
      </div>
    </li>
  );
});
