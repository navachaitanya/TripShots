"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { ArrowDown, ArrowUp, CheckSquare, ChevronDown, Download, Film, Folder as FolderIcon, FolderPlus, Image as ImageIcon, Images, LayoutGrid, List, LogIn, LogOut, Menu, Play, RefreshCw, Share2, Upload as UploadIcon, X } from "lucide-react";
import { api, ApiError, formatSize, mediaUrl } from "@/lib/client";
import { useActivity } from "@/lib/activity";
import { useEstimate } from "@/lib/estimate";
import { DEFAULT_SORT, readSort, SORTS, type Sort, type SortKey } from "@/lib/sort";
import { isFinished, onUploaded, resumeUploads, useUploads } from "@/lib/uploads";
import type { Count, Counts, Folder, Item, ItemPage, Session, Social, Trip } from "@/lib/types";
import { Loader, Logo } from "./brand";
import { CreateFolder } from "./create-folder";
import { DuplicateDialog } from "./duplicate-dialog";
import { DownloadDialog, type DownloadRequest } from "./download-dialog";
import { Gallery, type Layout } from "./gallery";
import { Gate, restoreAddress } from "./gate";
import { ScrollTop } from "./scroll-top";
import { MAX_SEND, SendDialog } from "./send-dialog";
import { ShareButton } from "./share-button";
import { PeopleDialog } from "./people-dialog";
import { ProgressBar, timeLeft, totals, UploadPanel } from "./upload-panel";
import { Viewer } from "./viewer";

type View = "gallery" | "upload";
const LOADER_MS = 1300;
const LAYOUT_KEY = "tripshots.layout";
const SORT_KEY = "tripshots.sort";
const folderKey = (tripId: string) => `tripshots.folder.${tripId}`;

const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong.");

export function TripShots() {
  const [session, setSession] = useState<Session | null>(null);
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [tripId, setTripId] = useState<string | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [view, setView] = useState<View>("gallery");
  const [menuOpen, setMenuOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [counts, setCounts] = useState<Counts | null>(null);
  /** The folder this device uploads to, remembered for each trip. */
  const [mineId, setMineId] = useState<string | null>(null);
  /** The named link that was opened, so the owner sees who came through it. */
  const [link, setLink] = useState<string | null>(null);
  const uploads = useUploads();
  const estimate = useEstimate(uploads);

  // The numbers are an extra: the page works without them, so a failure stays silent.
  const loadCounts = useCallback(() => {
    api<{ counts: Counts }>("counts").then((result) => setCounts(result.counts), () => {});
  }, []);
  useEffect(() => onUploaded((id, item) => setCounts((old) => {
    if (!old) return old;
    const { photos, videos } = old[id] ?? { photos: 0, videos: 0 };
    return { ...old, [id]: item.kind === "video" ? { photos, videos: videos + 1 } : { photos: photos + 1, videos } };
  })), []);

  const load = useCallback(async () => {
    setError(null);
    setTrips(null);
    try {
      const loader = new Promise((resolve) => setTimeout(resolve, LOADER_MS));
      const visitor = await api<Session>("session");
      setSession(visitor);
      if (!visitor.role) return;
      restoreAddress();
      loadCounts();
      const [result] = await Promise.all([api<{ trips: Trip[] }>("folders"), loader]);
      const query = new URLSearchParams(location.search);
      const via = query.get("via");
      if (via) {
        setLink(via);
        // Copying the address must not pass this person's link on.
        query.delete("via");
        history.replaceState(null, "", query.size ? `?${query}` : "?view=gallery");
      }
      const wanted = result.trips.find((t) => t.id === query.get("trip")) ?? result.trips[0];
      setTripId(wanted?.id ?? null);
      setPersonId(wanted?.people.find((p) => p.id === query.get("person"))?.id ?? null);
      setView(query.get("view") === "upload" && visitor.role !== "viewer" ? "upload" : "gallery");
      setTrips(result.trips);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause : new ApiError(0, "unknown", "Something went wrong."));
    }
  }, [loadCounts]);

  useEffect(() => void load(), [load]);

  useEffect(() => {
    if (!tripId) return;
    try {
      setMineId(localStorage.getItem(folderKey(tripId)));
    } catch {}
  }, [tripId]);

  // A folder chosen on this device comes first, then the one that the admin linked to the Google account.
  const mineIn = (trip: Trip | undefined) =>
    trip?.people.find((p) => p.id === mineId) ?? (session?.folder ? trip?.people.find((p) => p.name.localeCompare(session.folder!, undefined, { sensitivity: "base" }) === 0) : null) ?? null;

  const open = uploads.filter((u) => u.status !== "failed" && !isFinished(u));
  const sending = { total: uploads.filter((u) => u.status !== "failed").length, left: open.length, failed: uploads.length - uploads.filter((u) => u.status !== "failed").length, bytesLeft: open.reduce((sum, u) => sum + Math.max(0, u.size - u.sent), 0) };
  const myFolder = mineIn(trips?.find((t) => t.id === tripId))?.id ?? null;
  useActivity(Boolean(trips && session?.role), view, myFolder, sending, link);

  // Interrupted uploads go on as soon as the visitor may upload.
  const mayUpload = Boolean(trips) && (session?.role === "uploader" || session?.role === "admin");
  useEffect(() => { if (mayUpload) resumeUploads(); }, [mayUpload]);

  /** Picks up folders that others have created since the page was opened. */
  const refreshTrips = useCallback(() => {
    api<{ trips: Trip[] }>("folders").then((result) => setTrips(result.trips), () => {});
    loadCounts();
  }, [loadCounts]);

  function addPerson(id: string, folder: Folder) {
    setTrips((old) => old && old.map((t) => (t.id !== id || t.people.some((p) => p.id === folder.id) ? t : { ...t, people: [...t.people, folder].sort((a, b) => a.name.localeCompare(b.name)) })));
  }

  function show(trip: string, person: string | null, next: View) {
    setTripId(trip);
    setPersonId(person);
    setView(next);
    setMenuOpen(false);
    const query = new URLSearchParams({ trip, ...(person && { person }), ...(next === "upload" && { view: next }) });
    history.replaceState(null, "", `?${query}`);
  }

  function uploadTo(trip: string, folder: string) {
    try {
      localStorage.setItem(folderKey(trip), folder);
    } catch {}
    setMineId(folder);
    show(trip, null, "upload");
  }

  if (error) {
    const setup = error.code === "not_configured";
    return (
      <main className="grid min-h-dvh place-content-center justify-items-start gap-4 px-6">
        <Logo />
        <h1 className="mt-4 text-3xl font-bold tracking-tight">{setup ? "Google Drive is not connected yet" : "Trips could not be loaded"}</h1>
        <p className="max-w-md text-muted">{setup ? "The site owner needs to finish the setup steps in deploy/SETUP.md." : error.message}</p>
        <button type="button" onClick={load} className="btn bg-forest text-white hover:bg-forest-deep"><RefreshCw size="1.125rem" aria-hidden /> Try again</button>
      </main>
    );
  }

  if (session && !session.role) return <Gate session={session} onEnter={load} />;

  if (!trips || !session) {
    return <main className="grid min-h-dvh place-content-center"><h1 className="sr-only">TripShots</h1><Loader label="Finding your trips" /></main>;
  }

  const trip = trips.find((t) => t.id === tripId);
  const person = trip?.people.find((p) => p.id === personId) ?? null;
  const mine = mineIn(trip);
  const progress = totals(uploads);
  const canUpload = session.role !== "viewer";
  const startCreating = () => { setMenuOpen(false); setCreating(true); };
  const createIn = (id: string) => { if (id !== tripId) show(id, null, view); startCreating(); };
  const tripList = (
    <TripList
      trips={trips}
      trip={tripId}
      counts={counts}
      current={view === "upload" ? (mine?.id ?? null) : (person?.id ?? "all")}
      // While uploading, a name in the list is the folder to upload to.
      onPick={(t, p) => (view === "upload" && p ? uploadTo(t, p) : show(t, p, p ? "gallery" : view))}
      onAll={(t) => show(t, null, "gallery")}
      onCreate={canUpload ? createIn : null}
    />
  );
  const views = canUpload ? (["gallery", "upload"] as const) : (["gallery"] as const);
  async function signOut() {
    await api("session", { method: "DELETE" }).catch(() => {});
    load();
  }
  const accountButton = "inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-md px-1 sm:px-2.5 text-[0.9375rem] font-semibold text-forest hover:bg-moss";
  const account = session.signedIn
    ? <button type="button" onClick={signOut} className={accountButton}><LogOut size="1.0625rem" aria-hidden /> Sign out</button>
    : <Link href="/admin" className={accountButton}><LogIn size="1.0625rem" aria-hidden /> Sign in</Link>;
  const adminLink = session.role === "admin" && <Link href="/admin" className={accountButton}>Admin</Link>;
  // Phones have the account in the bar at the top instead.
  const desktopAccount = <div className="hidden items-center md:flex">{adminLink}{account}</div>;
  const signedInAs = session.signedIn && (
    <div className="mt-auto flex items-center justify-between gap-2 border-t border-line px-3.5 pt-3 text-sm text-muted">
      <span className="min-w-0 truncate">Signed in{session.name ? ` as ${session.name}` : session.superadmin ? " as superadmin" : " with the passcode"}</span>
      <span className="md:hidden">{adminLink}</span>
    </div>
  );
  const busy = uploads.some((u) => u.status !== "failed" && !isFinished(u));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[18.5rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-8 overflow-y-auto border-r border-line px-4 py-6 md:flex">
        <Link href="/" className="self-start rounded-sm px-2" aria-label="TripShots home"><Logo /></Link>
        {tripList}
        {signedInAs}
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-sand px-4 pb-2 pt-[max(8px,env(safe-area-inset-top))] md:hidden">
        <Link href="/" className="rounded-sm" aria-label="TripShots home"><Logo /></Link>
        <div className="flex items-center gap-1">
        {account}
        <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <Dialog.Trigger className="btn border border-line bg-surface px-3.5"><Menu size="1.125rem" aria-hidden /> Trips</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-night/50" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-[min(320px,86vw)] flex-col gap-6 overflow-y-auto bg-sand px-4 pb-6 pt-[max(12px,env(safe-area-inset-top))] outline-none">
              <div className="flex items-center justify-between pl-2">
                <Dialog.Title className="text-xl font-bold tracking-tight">Trips and folders</Dialog.Title>
                <Dialog.Close className="grid size-11 place-items-center rounded-md hover:bg-moss" aria-label="Close"><X size="1.25rem" /></Dialog.Close>
              </div>
              {tripList}
              {signedInAs}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        </div>
      </header>

      <main className="min-w-0 px-4 pb-32 pt-6 md:px-10 md:pt-9">
        {trip ? (
          <>
            <div className="flex items-start justify-between gap-4">
              <h1 className="min-w-0 break-words text-3xl font-bold tracking-tight md:text-4xl">{trip.name}</h1>
              <div className="flex shrink-0 items-center gap-2">
                <ShareButton trip={trip} person={person} view={view} />
                {desktopAccount}
              </div>
            </div>
            <div className="mb-7 mt-5 flex gap-6 border-b border-line" role="group" aria-label="View">
              {views.map((name) => (
                <button key={name} type="button" aria-pressed={view === name} onClick={() => show(trip.id, name === view ? personId : null, name)} className={`-mb-px min-h-11 border-b-[3px] px-0.5 font-semibold ${view === name ? "border-forest text-forest" : "border-transparent text-muted hover:text-ink"}`}>
                  {name === "gallery" ? "Gallery" : "Upload"}
                </button>
              ))}
            </div>
            {view === "gallery" && person && <h2 className="mb-5 hidden break-words text-2xl font-bold tracking-tight md:block">{person.name}</h2>}
            {view === "gallery"
              ? (
                <>
                  {trip.people.length > 0 && <PeopleBar trip={trip} counts={counts} current={personId} onPick={(id) => show(trip.id, id, "gallery")} />}
                  <TripGallery key={person?.id ?? trip.id} trip={trip} person={person} admin={session.role === "admin"} onUpload={canUpload ? () => show(trip.id, null, "upload") : null} onRefresh={refreshTrips} />
                </>
              )
              : <UploadPanel trip={trip} mine={mine} uploads={uploads} estimate={estimate} onCreate={startCreating} onOpenFolders={() => setMenuOpen(true)} />}
          </>
        ) : (
          <>
          <div className="flex justify-end">{desktopAccount}</div>
          <div className="max-w-md pt-10">
            <h1 className="text-3xl font-bold tracking-tight">No trips yet</h1>
            <p className="mt-2 text-muted">{session.role === "admin" ? "Create the first one on the admin page, under Trips." : session.limited ? "You are signed in, but no folder is shared with you yet. Ask the owner, then check again." : "Trips appear here when the owner adds them."}</p>
            <button type="button" onClick={load} className="btn mt-5 bg-forest text-white hover:bg-forest-deep"><RefreshCw size="1.125rem" aria-hidden /> Check again</button>
          </div>
          </>
        )}
        <footer className="mt-14 text-sm text-muted">
          <Link href="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-ink">Privacy policy</Link>
        </footer>
      </main>

      {trip && canUpload && (
        <CreateFolder
          trip={trip}
          suggestedName={session.name ?? ""}
          open={creating}
          onOpenChange={setCreating}
          onCreated={(id, folder) => { addPerson(id, folder); setCreating(false); uploadTo(id, folder.id); }}
        />
      )}

      <DuplicateDialog uploads={uploads} />
      <ScrollTop raised={view === "gallery" && (busy || progress.failed > 0)} />

      {trip && view === "gallery" && (busy || progress.failed > 0) && (
        <button type="button" onClick={() => show(trip.id, null, "upload")} className="fixed inset-x-4 bottom-[max(16px,env(safe-area-inset-bottom))] z-30 rounded-md border border-line bg-surface px-4 py-3 text-left shadow-[0_8px_28px_rgb(28_42_34/0.18)] md:left-auto md:right-8 md:w-80">
          <span className="mb-2 flex justify-between text-[0.9375rem] font-semibold"><span>{busy ? `Uploading ${progress.finished} of ${progress.count}` : `${progress.failed} not uploaded. Open to fix`}</span><span className="tabular-nums">{progress.percent}%</span></span>
          <ProgressBar percent={progress.percent} label="All uploads" />
          {busy && estimate && <span className="mt-1.5 block text-sm tabular-nums text-muted">{timeLeft(estimate)}</span>}
        </button>
      )}
    </div>
  );
}

const NONE: Count = { photos: 0, videos: 0 };

/** Everything in a trip, including files that are not in a person's folder. */
const inTrip = (trip: Trip, counts: Counts) =>
  [trip, ...trip.people].reduce((sum, { id }) => ({ photos: sum.photos + (counts[id]?.photos ?? 0), videos: sum.videos + (counts[id]?.videos ?? 0) }), NONE);

function Tally({ count, muted = true }: { count: Count | null; muted?: boolean }) {
  if (!count) return null;
  const { photos, videos } = count;
  return (
    <span className={`flex shrink-0 items-center gap-2.5 text-sm font-normal tabular-nums ${muted ? "text-muted" : ""}`}>
      <span className="flex items-center gap-1"><ImageIcon size="0.875rem" aria-hidden />{photos.toLocaleString()}<span className="sr-only"> {photos === 1 ? "photo" : "photos"}</span></span>
      <span className="flex items-center gap-1"><Film size="0.875rem" aria-hidden />{videos.toLocaleString()}<span className="sr-only"> {videos === 1 ? "video" : "videos"}</span></span>
    </span>
  );
}

type TripListProps = { trips: Trip[]; counts: Counts | null; trip: string | null; current: string | null; onPick: (trip: string, person: string | null) => void; onAll: (trip: string) => void; onCreate: ((trip: string) => void) | null };

/** `current` is a person's folder, "all" for everyone's photos, or null when no folder is chosen yet. */
function TripList({ trips, counts, trip, current, onPick, onAll, onCreate }: TripListProps) {
  /** Trips that were opened or closed by hand. Otherwise only the current one is open. */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  return (
    <nav aria-label="Trips">
      <ul className="route grid gap-1">
        {trips.map((t) => {
          const active = t.id === trip;
          const hasMore = t.people.length > 0 || Boolean(onCreate);
          const open = hasMore && (toggled[t.id] ?? active);
          return (
            <li key={t.id} className="relative">
              <div className="relative flex items-center gap-0.5">
              <button type="button" onClick={() => { onPick(t.id, null); setToggled({ ...toggled, [t.id]: true }); }} className={`flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md px-3.5 py-2 text-left hover:bg-[#ebe4d4] ${active ? "font-semibold text-forest-deep" : ""}`}>
                <span className={`size-4 shrink-0 rounded-full border-[3px] ${active ? "border-forest bg-surface" : "border-[#a9aa92] bg-sand"}`} aria-hidden />
                <span className="min-w-0 break-words">{t.name}</span>
              </button>
              {hasMore && (
                <button type="button" aria-expanded={open} aria-label={`Folders in ${t.name}`} onClick={() => setToggled({ ...toggled, [t.id]: !open })} className="grid size-11 shrink-0 place-items-center rounded-md text-muted hover:bg-[#ebe4d4]">
                  <ChevronDown size="1.125rem" className={`transition-transform motion-reduce:transition-none ${open ? "" : "-rotate-90"}`} aria-hidden />
                </button>
              )}
              </div>
              {open && (
                <ul className="mb-2 mt-1 grid gap-0.5 pl-9">
                  {t.people.length > 0 && (
                    <li>
                      <button type="button" aria-current={active && current === "all" ? "page" : undefined} onClick={() => onAll(t.id)} className={`flex min-h-10 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[0.9375rem] ${active && current === "all" ? "bg-moss font-semibold text-forest-deep" : "hover:bg-[#ebe4d4]"}`}>
                        <Images size="1.0625rem" className="shrink-0 text-muted" aria-hidden />
                        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2">All photos and videos <Tally count={counts && inTrip(t, counts)} /></span>
                      </button>
                    </li>
                  )}
                  {t.people.map((p) => (
                    <li key={p.id}>
                      <button type="button" aria-current={p.id === current ? "page" : undefined} onClick={() => onPick(t.id, p.id)} className={`flex min-h-10 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[0.9375rem] ${p.id === current ? "bg-moss font-semibold text-forest-deep" : "hover:bg-[#ebe4d4]"}`}>
                        <FolderIcon size="1.0625rem" className="shrink-0 text-muted" aria-hidden />
                        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2"><span className="min-w-0 break-words">{p.name}</span> <Tally count={counts && (counts[p.id] ?? NONE)} /></span>
                      </button>
                    </li>
                  ))}
                  {onCreate && (
                    <li>
                      <button type="button" onClick={() => onCreate(t.id)} className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[0.9375rem] font-semibold text-forest hover:bg-[#ebe4d4]">
                        <FolderPlus size="1.0625rem" className="shrink-0" aria-hidden />
                        Create my folder
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** On phones the sidebar is hidden, so people can also be picked above the gallery. */
function PeopleBar({ trip, counts, current, onPick }: { trip: Trip; counts: Counts | null; current: string | null; onPick: (id: string | null) => void }) {
  const options: { id: string | null; name: string }[] = [{ id: null, name: "All photos and videos" }, ...trip.people];
  return (
    <ul className="relative -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 py-1 md:hidden" aria-label="Show photos of">
      {options.map(({ id, name }) => (
        <li key={id ?? "all"} className="shrink-0">
          <button type="button" aria-pressed={id === current} onClick={() => onPick(id)} className={`btn max-w-72 border px-4 ${id === current ? "border-forest bg-forest text-white" : "border-line bg-surface"}`}><span className="truncate">{name}</span><Tally count={counts && (id ? (counts[id] ?? NONE) : inTrip(trip, counts))} muted={id !== current} /></button>
        </li>
      ))}
    </ul>
  );
}

function TripGallery({ trip, person, admin, onUpload, onRefresh }: { trip: Trip; person: Folder | null; admin: boolean; onUpload: (() => void) | null; onRefresh: () => void }) {
  const folder = person ?? trip;
  /** Downloads are off for everything shown here */
  const closed = Boolean(trip.noDownload || person?.noDownload);
  const locked = (item: Item) => !admin && Boolean(trip.noDownload || trip.people.find((p) => p.id === item.folderId)?.noDownload);
  const [items, setItems] = useState<Item[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [open, setOpen] = useState<{ id: string; play: boolean } | null>(null);
  const [layout, setLayout] = useState<Layout>("thumbnails");
  useEffect(() => {
    try {
      if (localStorage.getItem(LAYOUT_KEY) === "list") setLayout("list");
    } catch {}
  }, []);

  function changeLayout(next: Layout) {
    setLayout(next);
    try {
      localStorage.setItem(LAYOUT_KEY, next);
    } catch {}
  }

  // This part only ever runs in the browser, so the saved order can be read right away.
  const [sort, setSort] = useState<Sort>(() => {
    try {
      return readSort(localStorage.getItem(SORT_KEY));
    } catch {
      return DEFAULT_SORT;
    }
  });
  const order = `${sort.by}-${sort.dir}`;
  const isDefault = order === `${DEFAULT_SORT.by}-${DEFAULT_SORT.dir}`;

  function changeSort(next: Sort) {
    setSort(next);
    try {
      localStorage.setItem(SORT_KEY, `${next.by}-${next.dir}`);
    } catch {}
  }

  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [download, setDownload] = useState<DownloadRequest | null>(null);
  const toggle = (ids: string[], on: boolean) => setSelected((old) => {
    const next = new Set(old);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    return next;
  });

  /** Files to be passed to another app */
  const [sending, setSending] = useState<Item[] | null>(null);
  /** The file whose viewers and reactions are shown */
  const [people, setPeople] = useState<Item | null>(null);
  const setSocial = useCallback((id: string, social: Social) => setItems((old) => old && old.map((i) => (i.id === id ? { ...i, social } : i))), []);

  const selectingAll = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);
  /** Counts the requests, so a late answer for an earlier order is ignored. */
  const round = useRef(0);

  /** Resolves with the page, or with nothing when it failed or is not needed any more. */
  const load = useCallback(async (page: string | null): Promise<ItemPage | undefined> => {
    const mine = ++round.current;
    setError(null);
    setLoadingMore(true);
    try {
      const query = new URLSearchParams({ folder: folder.id, ...(!isDefault && { sort: order, zone: String(new Date().getTimezoneOffset()) }), ...(page && { page }) });
      const result = await api<ItemPage>(`items?${query}`);
      if (mine !== round.current) return;
      setItems((old) => {
        const known = page ? (old ?? []) : [];
        const ids = new Set(known.map((i) => i.id));
        return [...known, ...result.items.filter((i) => !ids.has(i.id))];
      });
      setNext(result.nextPageToken);
      return result;
    } catch (cause) {
      if (mine === round.current) setError(messageOf(cause));
    } finally {
      if (mine === round.current) setLoadingMore(false);
    }
  }, [folder.id, order, isDefault]);

  useEffect(() => {
    load(null);
    return () => void round.current++;
  }, [load]);

  useEffect(() => onUploaded((id, item) => {
    if (id === folder.id || (!person && trip.people.some((p) => p.id === id))) setItems((old) => (old && (isDefault || !old.length) ? [item, ...old.filter((i) => i.id !== item.id)] : old));
  }), [folder.id, person, trip.people, isDefault]);

  const index = open && items ? items.findIndex((i) => i.id === open.id) : -1;
  const nearEnd = index >= 0 && !!items && index >= items.length - 5;

  useEffect(() => {
    if (!next || loadingMore || error || selectingAll.current) return;
    if (nearEnd) return void load(next);
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && load(next), { rootMargin: "800px" });
    if (sentinel.current) observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [next, loadingMore, error, nearEnd, load]);

  async function selectAll() {
    if (selectingAll.current || !items) return;
    selectingAll.current = true;
    const pick = (list: Item[]) => toggle(list.filter((i) => !locked(i)).map((i) => i.id), true);
    pick(items);
    let page = next;
    while (page) {
      const result = await load(page);
      if (!result) break;
      pick(result.items);
      page = result.nextPageToken;
    }
    selectingAll.current = false;
  }

  const picked = selected && items ? items.filter((i) => selected.has(i.id) && !locked(i)) : [];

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
        <p className="mt-1 text-muted">{person ? `${person.name} has not added any photos or videos yet.` : `${onUpload ? "Be the first to add photos and videos from" : "Nothing has been added to"} ${trip.name}.`}</p>
        {onUpload && <button type="button" onClick={onUpload} className="btn mt-5 bg-forest text-white hover:bg-forest-deep"><UploadIcon size="1.125rem" aria-hidden /> Upload photos and videos</button>}
      </div>
    );
  }

  return (
    <>
      {closed && <p className="mb-5 max-w-prose text-muted">{admin ? `Downloads are turned off for this ${person ? "folder" : "trip"}. Only admins can download here.` : `Downloads are turned off for this ${person ? "folder" : "trip"}. You can view everything.`}</p>}
      {selected && (admin || !closed) ? (
        <div role="region" aria-label="Selection" className="sticky top-[calc(max(8px,env(safe-area-inset-top))+52px)] z-10 -mx-4 mb-5 flex items-center gap-1 border-b border-line bg-sand px-4 py-2.5 md:top-0 md:-mx-10 md:px-10">
          <p role="status" className="mr-auto min-w-0 font-semibold">
            {picked.length ? `${picked.length} selected` : <>Choose<span className="hidden sm:inline"> photos and videos</span></>}
            {picked.length > 0 && <span className="block text-sm font-normal text-muted sm:inline sm:text-base"> ({formatSize(picked.reduce((sum, i) => sum + i.size, 0))})</span>}
          </p>
          <button type="button" onClick={() => setSelected(null)} className="btn px-2.5 hover:bg-moss">Cancel</button>
          <button type="button" onClick={selectAll} className="btn px-2.5 text-forest hover:bg-moss">All</button>
          <button type="button" disabled={!picked.length || picked.length > MAX_SEND} title={picked.length > MAX_SEND ? `Share at most ${MAX_SEND} files at once` : undefined} onClick={() => setSending(picked)} className="btn border border-line bg-surface px-3 hover:bg-moss disabled:opacity-45" aria-label="Share the selected files"><Share2 size="1.125rem" aria-hidden /><span className="hidden sm:inline">Share</span></button>
          {picked.length === 1
            ? <a href={`${mediaUrl(picked[0].id)}?download`} download={picked[0].name} className="btn bg-forest px-3 text-white hover:bg-forest-deep" aria-label="Download the selected file"><Download size="1.125rem" aria-hidden /><span className="hidden sm:inline">Download</span></a>
            : <button type="button" disabled={!picked.length} onClick={() => setDownload({ folderId: folder.id, title: `Download ${picked.length} files`, ids: picked.map((i) => i.id) })} className="btn bg-forest px-3 text-white hover:bg-forest-deep disabled:opacity-45" aria-label="Download the selected files"><Download size="1.125rem" aria-hidden /><span className="hidden sm:inline">Download</span></button>}
        </div>
      ) : (
      <div className="mb-7 grid grid-cols-[minmax(0,1fr)] gap-3 min-[88rem]:flex min-[88rem]:items-center min-[88rem]:justify-between">
        {/* On phones: one row of equal buttons with the icon above the name. */}
        <div className="grid auto-cols-[minmax(0,1fr)] grid-flow-col gap-2 md:flex md:gap-3 max-md:[&>button]:min-h-16 max-md:[&>button]:flex-col max-md:[&>button]:gap-1 max-md:[&>button]:px-1 max-md:[&>button]:text-[0.8125rem] sm:max-md:[&>button]:text-[0.9375rem]">
        {onUpload && <button type="button" onClick={onUpload} className="btn bg-forest text-white hover:bg-forest-deep"><UploadIcon size="1.125rem" aria-hidden /> <span>Upload<span className="max-md:hidden"> yours</span></span></button>}
        <button type="button" onClick={() => setOpen({ id: items[0].id, play: true })} className="btn border border-line bg-surface hover:bg-moss"><Play size="1.125rem" aria-hidden /> <span><span className="max-md:hidden">Play s</span><span className="md:hidden">S</span>lideshow</span></button>
        {(admin || !closed) && <>
        <button type="button" onClick={() => setDownload({ folderId: folder.id, title: `Download ${person ? `${person.name}'s folder` : "all folders"}` })} className="btn border border-line bg-surface hover:bg-moss"><Download size="1.125rem" aria-hidden /> <span>Download<span className="max-md:hidden">{person ? " folder" : " all"}</span></span></button>
        <button type="button" onClick={() => setSelected(new Set())} className="btn border border-line bg-surface hover:bg-moss"><CheckSquare size="1.125rem" aria-hidden /> Select</button>
        </>}
        </div>
        <div className="flex items-center gap-2 md:gap-3">
        <div role="group" aria-label="Order" className="flex min-w-0 rounded-md border border-line bg-surface max-md:flex-1">
          <select aria-label="Sort by" value={sort.by} onChange={(e) => { const by = e.target.value as SortKey; changeSort({ by, dir: SORTS[by].first }); }} className="h-11 min-w-0 flex-1 rounded-l-md bg-transparent pl-3 pr-1 text-[0.9375rem] font-semibold">
            {(Object.keys(SORTS) as SortKey[]).map((key) => <option key={key} value={key}>{SORTS[key].label}</option>)}
          </select>
          <button type="button" onClick={() => changeSort({ ...sort, dir: sort.dir === "asc" ? "desc" : "asc" })} className="flex h-11 shrink-0 items-center gap-1.5 rounded-r-md border-l border-line px-3 text-[0.9375rem] text-muted hover:bg-moss" aria-label={`${SORTS[sort.by][sort.dir === "asc" ? "up" : "down"]}. Turn the order around`}>
            {sort.dir === "asc" ? <ArrowUp size="1.0625rem" aria-hidden /> : <ArrowDown size="1.0625rem" aria-hidden />} <span className="max-md:hidden">{SORTS[sort.by][sort.dir === "asc" ? "up" : "down"]}</span>
          </button>
        </div>
        <div role="group" aria-label="Layout" className="flex shrink-0 rounded-md border border-line bg-surface p-0.5">
          {([["thumbnails", "Thumbnails", LayoutGrid], ["list", "List", List]] as const).map(([value, label, Icon]) => (
            <button key={value} type="button" aria-label={label} aria-pressed={layout === value} onClick={() => changeLayout(value)} className={`flex h-10 items-center gap-2 rounded-sm px-3 text-[0.9375rem] font-semibold ${layout === value ? "bg-moss text-forest-deep" : "text-muted hover:text-ink"}`}><Icon size="1.125rem" aria-hidden /> <span className="max-md:hidden">{label}</span></button>
          ))}
        </div>
        <button type="button" onClick={() => { load(null); onRefresh(); }} disabled={loadingMore} className="btn shrink-0 border border-line bg-surface px-3 hover:bg-moss" aria-label="Refresh gallery"><RefreshCw size="1.125rem" aria-hidden /></button>
        </div>
      </div>
      )}
      <Gallery items={items} sort={sort} layout={layout} onOpen={(i) => setOpen({ id: items[i].id, play: false })} locked={locked} selected={admin || !closed ? selected : null} onToggle={toggle} onPeople={setPeople} />
      <DownloadDialog request={download} onClose={() => setDownload(null)} />
      <div ref={sentinel} />
      {loadingMore && next && <p role="status" className="py-8 text-center text-muted">Loading more</p>}
      {problem}
      {open && index >= 0 && <Viewer items={items} index={index} locked={locked} autoPlay={open.play} onIndex={(i) => setOpen({ ...open, id: items[i].id })} onClose={() => setOpen(null)} onSocial={setSocial} onPeople={setPeople} onSend={(item) => setSending([item])} />}
      <SendDialog items={sending} onClose={() => setSending(null)} />
      <PeopleDialog item={people} onClose={() => setPeople(null)} />
    </>
  );
}
