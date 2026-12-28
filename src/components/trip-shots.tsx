"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { Menu, Play, RefreshCw, Upload as UploadIcon, X } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { onUploaded, useUploads } from "@/lib/uploads";
import type { Folder, Item, ItemPage } from "@/lib/types";
import { Loader, Logo } from "./brand";
import { Gallery } from "./gallery";
import { isFinished, ProgressBar, totals, UploadPanel } from "./upload-panel";
import { Viewer } from "./viewer";

type View = "gallery" | "upload";
const LOADER_MS = 1300;

const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong.");

export function TripShots() {
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [view, setView] = useState<View>("gallery");
  const [menuOpen, setMenuOpen] = useState(false);
  const uploads = useUploads();

  const load = useCallback(async () => {
    setError(null);
    setFolders(null);
    try {
      const [result] = await Promise.all([
        api<{ folders: Folder[] }>("folders"),
        new Promise((resolve) => setTimeout(resolve, LOADER_MS)),
      ]);
      const query = new URLSearchParams(location.search);
      const wanted = result.folders.find((f) => f.id === query.get("trip"));
      setFolderId((wanted ?? result.folders[0])?.id ?? null);
      setView(query.get("view") === "upload" ? "upload" : "gallery");
      setFolders(result.folders);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause : new ApiError(0, "unknown", "Something went wrong."));
    }
  }, []);

  useEffect(() => void load(), [load]);

  function show(id: string, next: View) {
    setFolderId(id);
    setView(next);
    setMenuOpen(false);
    const query = new URLSearchParams({ trip: id, ...(next === "upload" && { view: next }) });
    history.replaceState(null, "", `?${query}`);
  }

  if (error) {
    const setup = error.code === "not_configured";
    return (
      <main className="grid min-h-dvh place-content-center justify-items-start gap-4 px-6">
        <Logo />
        <h1 className="mt-4 text-3xl font-bold tracking-tight">{setup ? "Google Drive is not connected yet" : "Trips could not be loaded"}</h1>
        <p className="max-w-md text-muted">{setup ? "The site owner needs to finish the setup steps in deploy/SETUP.md." : error.message}</p>
        <button type="button" onClick={load} className="btn bg-forest text-white hover:bg-forest-deep"><RefreshCw size={18} aria-hidden /> Try again</button>
      </main>
    );
  }

  if (!folders) {
    return <main className="grid min-h-dvh place-content-center"><h1 className="sr-only">TripShots</h1><Loader label="Finding your trips" /></main>;
  }

  const folder = folders.find((f) => f.id === folderId);
  const trips = <TripList folders={folders} current={folderId} onPick={(id) => show(id, view)} />;
  const progress = totals(uploads);
  const busy = uploads.some((u) => u.status !== "failed" && !isFinished(u));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[272px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-8 overflow-y-auto border-r border-line px-4 py-6 md:flex">
        <div className="px-2"><Logo /></div>
        {trips}
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-sand px-4 pb-2 pt-[max(8px,env(safe-area-inset-top))] md:hidden">
        <Logo />
        <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <Dialog.Trigger className="btn border border-line bg-surface px-3.5"><Menu size={18} aria-hidden /> Trips</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-night/50" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-[min(320px,86vw)] flex-col gap-6 overflow-y-auto bg-sand px-4 pb-6 pt-[max(12px,env(safe-area-inset-top))] outline-none">
              <div className="flex items-center justify-between pl-2">
                <Dialog.Title className="text-xl font-bold tracking-tight">Choose a trip</Dialog.Title>
                <Dialog.Close className="grid size-11 place-items-center rounded-md hover:bg-moss" aria-label="Close"><X size={20} /></Dialog.Close>
              </div>
              {trips}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </header>

      <main className="min-w-0 px-4 pb-32 pt-6 md:px-10 md:pt-9">
        {folder ? (
          <>
            <h1 className="break-words text-3xl font-bold tracking-tight md:text-4xl">{folder.name}</h1>
            <div className="mb-7 mt-5 flex gap-6 border-b border-line" role="group" aria-label="View">
              {(["gallery", "upload"] as const).map((name) => (
                <button key={name} type="button" aria-pressed={view === name} onClick={() => show(folder.id, name)} className={`-mb-px min-h-11 border-b-[3px] px-0.5 font-semibold ${view === name ? "border-forest text-forest" : "border-transparent text-muted hover:text-ink"}`}>
                  {name === "gallery" ? "Gallery" : "Upload"}
                </button>
              ))}
            </div>
            {view === "gallery"
              ? <TripGallery key={folder.id} folder={folder} onUpload={() => show(folder.id, "upload")} />
              : <UploadPanel folder={folder} uploads={uploads} />}
          </>
        ) : (
          <div className="max-w-md pt-10">
            <h1 className="text-3xl font-bold tracking-tight">No trips yet</h1>
            <p className="mt-2 text-muted">Trips appear here when the owner adds a folder for each one in Google Drive.</p>
            <button type="button" onClick={load} className="btn mt-5 bg-forest text-white hover:bg-forest-deep"><RefreshCw size={18} aria-hidden /> Check again</button>
          </div>
        )}
        <footer className="mt-14 text-sm text-muted">
          <Link href="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-ink">Privacy policy</Link>
        </footer>
      </main>

      {folder && view === "gallery" && busy && (
        <button type="button" onClick={() => show(folder.id, "upload")} className="fixed inset-x-4 bottom-[max(16px,env(safe-area-inset-bottom))] z-30 rounded-md border border-line bg-surface px-4 py-3 text-left shadow-[0_8px_28px_rgb(28_42_34/0.18)] md:left-auto md:right-8 md:w-80">
          <span className="mb-2 flex justify-between text-[15px] font-semibold"><span>Uploading {progress.finished} of {progress.count}</span><span className="tabular-nums">{progress.percent}%</span></span>
          <ProgressBar percent={progress.percent} label="All uploads" />
        </button>
      )}
    </div>
  );
}

function TripList({ folders, current, onPick }: { folders: Folder[]; current: string | null; onPick: (id: string) => void }) {
  return (
    <nav aria-label="Trips">
      <ul className={folders.length > 1 ? "route grid gap-1" : "grid gap-1"}>
        {folders.map((f) => {
          const active = f.id === current;
          return (
            <li key={f.id} className="relative">
              <button type="button" aria-current={active ? "page" : undefined} onClick={() => onPick(f.id)} className={`flex min-h-11 w-full items-center gap-3 rounded-md px-3.5 py-2 text-left ${active ? "bg-moss font-semibold text-forest-deep" : "hover:bg-[#ebe4d4]"}`}>
                <span className={`size-4 shrink-0 rounded-full border-[3px] ${active ? "border-forest bg-surface" : "border-[#a9aa92] bg-sand"}`} aria-hidden />
                <span className="min-w-0 break-words">{f.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function TripGallery({ folder, onUpload }: { folder: Folder; onUpload: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [open, setOpen] = useState<{ id: string; play: boolean } | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const alive = useRef(true);

  const load = useCallback(async (page: string | null) => {
    setError(null);
    setLoadingMore(true);
    try {
      const query = new URLSearchParams({ folder: folder.id, ...(page && { page }) });
      const result = await api<ItemPage>(`items?${query}`);
      if (!alive.current) return;
      setItems((old) => {
        const known = page ? (old ?? []) : [];
        const ids = new Set(known.map((i) => i.id));
        return [...known, ...result.items.filter((i) => !ids.has(i.id))];
      });
      setNext(result.nextPageToken);
    } catch (cause) {
      if (alive.current) setError(messageOf(cause));
    } finally {
      if (alive.current) setLoadingMore(false);
    }
  }, [folder.id]);

  useEffect(() => {
    alive.current = true;
    load(null);
    return () => void (alive.current = false);
  }, [load]);

  useEffect(() => onUploaded((id, item) => {
    if (id === folder.id) setItems((old) => old && [item, ...old.filter((i) => i.id !== item.id)]);
  }), [folder.id]);

  const index = open && items ? items.findIndex((i) => i.id === open.id) : -1;
  const nearEnd = index >= 0 && !!items && index >= items.length - 5;

  useEffect(() => {
    if (!next || loadingMore || error) return;
    if (nearEnd) return void load(next);
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && load(next), { rootMargin: "800px" });
    if (sentinel.current) observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [next, loadingMore, error, nearEnd, load]);

  const problem = error && (
    <div role="alert" className="mt-6 flex flex-wrap items-center gap-4 rounded-md border border-line bg-surface px-4 py-3">
      <p className="text-clay">{error}</p>
      <button type="button" onClick={() => load(items ? next : null)} className="btn border border-line hover:bg-moss">Try again</button>
    </div>
  );

  if (!items) return problem || <div className="grid justify-center py-16"><Loader label="Opening the gallery" /></div>;

  if (!items.length) {
    return (
      <div className="max-w-md py-8">
        <h2 className="text-xl font-bold tracking-tight">No photos here yet</h2>
        <p className="mt-1 text-muted">Be the first to add photos and videos from {folder.name}.</p>
        <button type="button" onClick={onUpload} className="btn mt-5 bg-forest text-white hover:bg-forest-deep"><UploadIcon size={18} aria-hidden /> Upload photos and videos</button>
      </div>
    );
  }

  return (
    <>
      <div className="mb-7 flex flex-wrap gap-2 max-md:[&>button]:px-3 md:gap-3">
        <button type="button" onClick={onUpload} className="btn bg-forest text-white hover:bg-forest-deep"><UploadIcon size={18} aria-hidden /> Upload yours</button>
        <button type="button" onClick={() => setOpen({ id: items[0].id, play: true })} className="btn border border-line bg-surface hover:bg-moss"><Play size={18} aria-hidden /> Play slideshow</button>
        <button type="button" onClick={() => load(null)} disabled={loadingMore} className="btn px-3 hover:bg-moss" aria-label="Refresh gallery"><RefreshCw size={18} aria-hidden /></button>
      </div>
      <Gallery items={items} onOpen={(i) => setOpen({ id: items[i].id, play: false })} />
      <div ref={sentinel} />
      {loadingMore && next && <p role="status" className="py-8 text-center text-muted">Loading more</p>}
      {problem}
      {open && index >= 0 && <Viewer items={items} index={index} autoPlay={open.play} onIndex={(i) => setOpen({ ...open, id: items[i].id })} onClose={() => setOpen(null)} />}
    </>
  );
}
