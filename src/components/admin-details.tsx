"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { ChevronRight, X } from "lucide-react";
import { api, formatSize, mediaUrl, previewUrl } from "@/lib/client";
import { mediaType } from "@/lib/media-types";
import type { AdminStats, PersonStats, VisitorActivity } from "@/lib/types";
import { count, messageOf, Options, when } from "./admin-parts";
import { Loader } from "./brand";
import { LOOK } from "./reactions";

export function Panel({ title, text, open, onClose, children }: { title: string; text?: string; open: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-night/50" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-x-4 top-[6dvh] z-50 mx-auto max-h-[88dvh] max-w-3xl overflow-y-auto rounded-lg bg-sand px-5 pb-6 pt-4 outline-none sm:px-7">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 pt-1.5">
              <Dialog.Title className="break-words text-xl font-bold tracking-tight">{title}</Dialog.Title>
              {text && <p className="break-words text-muted">{text}</p>}
            </div>
            <Dialog.Close className="-mr-2 grid size-11 shrink-0 place-items-center rounded-md hover:bg-moss" aria-label="Close"><X size="1.25rem" /></Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const list = "mt-4 divide-y divide-line rounded-lg border border-line bg-surface";

export type ActivityTab = "viewed" | "reacted" | "uploaded" | "downloaded" | "visits";
/** Whose activity is shown: one browser, or all that opened a link. */
export type ActivityOf = { title: string; text: string; query: string; tab: ActivityTab };

export function ActivityPanel({ of, onClose }: { of: ActivityOf | null; onClose: () => void }) {
  return <Panel title={of?.title ?? ""} text={of?.text} open={Boolean(of)} onClose={onClose}>{of && <Activity key={of.query} of={of} />}</Panel>;
}

function Activity({ of }: { of: ActivityOf }) {
  const [tab, setTab] = useState(of.tab);
  const [found, setFound] = useState<VisitorActivity | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    api<VisitorActivity>(`admin/activity?${of.query}`).then((result) => { if (!gone) setFound(result); }, (cause) => { if (!gone) setError(messageOf(cause)); });
    return () => { gone = true; };
  }, [of.query]);
  if (error) return <p role="alert" className="mt-4 text-clay">{error}</p>;
  if (!found) return <div className="grid justify-center py-12"><Loader label="Looking it up" /></div>;

  const n = (rows: unknown[]) => (rows.length >= found.limit ? `${found.limit}+` : rows.length);
  const EMPTY: Record<ActivityTab, string> = { viewed: "Nothing viewed yet.", reacted: "No reactions yet.", uploaded: "Nothing uploaded yet.", downloaded: "Nothing downloaded yet.", visits: "No visits are known." };
  return (
    <>
      <div className="mt-4">
        <Options label="What to show" value={tab} onChange={setTab} options={[["viewed", `Viewed ${n(found.viewed)}`], ["reacted", `Reactions ${n(found.reacted)}`], ["uploaded", `Uploaded ${n(found.uploaded)}`], ["downloaded", `Downloads ${n(found.downloaded)}`], ["visits", `Visits ${n(found.visits)}`]]} />
      </div>
      {!found[tab].length ? <p className="mt-5 text-muted">{EMPTY[tab]}</p> : (
        <ul className={list}>
          {tab === "viewed" && found.viewed.map((f) => <File key={f.id} id={f.id} name={f.name} at={f.at} />)}
          {tab === "reacted" && found.reacted.map((f) => <File key={f.id} id={f.id} name={f.name} at={f.at} end={<span role="img" aria-label={LOOK[f.reaction].name} className="text-2xl leading-none">{LOOK[f.reaction].emoji}</span>} />)}
          {tab === "uploaded" && found.uploaded.map((f) => <File key={f.id} id={f.id} name={f.name} at={f.at} more={`${f.folder} · ${formatSize(f.size)}`} />)}
          {tab === "downloaded" && found.downloaded.map((d, i) => (
            <li key={i} className="px-4 py-3"><p className="break-words font-medium">{d.name}</p><p className="text-sm text-muted">{count(d.files, "file")} · {formatSize(d.size)} · {when(d.at)}</p></li>
          ))}
          {tab === "visits" && found.visits.map((at) => <li key={at} className="px-4 py-3">{when(at)}</li>)}
        </ul>
      )}
      {found[tab].length >= found.limit && <p className="mt-2 text-sm text-muted">Only the latest {found.limit} are shown.</p>}
    </>
  );
}

function File({ id, name, at, more, end }: { id: string; name: string | null; at: string | null; more?: string; end?: React.ReactNode }) {
  const [missing, setMissing] = useState(false);
  const video = name !== null && mediaType(name, "")?.startsWith("video/");
  return (
    <li>
      <a href={video ? mediaUrl(id) : previewUrl(id, 2048)} target="_blank" rel="noreferrer" className="flex items-center gap-3.5 px-4 py-2.5 hover:bg-moss">
        <span className="relative size-14 shrink-0 overflow-hidden rounded-sm bg-[#e6ddcb]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {!missing && <img src={previewUrl(id, 480)} alt="" loading="lazy" className="size-full object-cover" onError={() => setMissing(true)} />}
        </span>
        <span className="min-w-0 flex-1"><span className="block truncate font-medium">{name ?? "A file from before names were kept"}</span><span className="block truncate text-sm text-muted">{[more, at && when(at)].filter(Boolean).join(" · ")}</span></span>
        {end}
      </a>
    </li>
  );
}

const amount = (a: { photos: number; videos: number; photoBytes: number; videoBytes: number }) => `${count(a.photos, "photo")}, ${count(a.videos, "video")}, ${formatSize(a.photoBytes + a.videoBytes)}`;
const Place = ({ href, name, text }: { href: string; name: string; text: string }) => (
  <li>
    <Link href={href} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-moss">
      <span className="min-w-0 flex-1"><span className="block break-words font-medium">{name}</span><span className="block text-sm text-muted">{text}</span></span>
      <ChevronRight size="1.125rem" className="shrink-0 text-muted" aria-hidden />
    </Link>
  </li>
);
const address = (trip: string, person?: string | null) => `/?${new URLSearchParams({ trip, ...(person && { person }) })}`;

/** The folders of one person, each opening the gallery. */
export function PersonPanel({ person, onClose }: { person: PersonStats | null; onClose: () => void }) {
  return (
    <Panel title={person ? person.name ?? "Not in a person's folder" : ""} text={person ? amount(person) : undefined} open={Boolean(person)} onClose={onClose}>
      <ul className={list}>{person?.places.map((p) => <Place key={p.folderId ?? p.tripId} href={address(p.tripId, p.folderId)} name={p.trip} text={amount(p)} />)}</ul>
    </Panel>
  );
}

/** What is in each trip, behind the totals. */
export function TripsPanel({ stats, open, onClose, onPeople }: { stats: AdminStats; open: boolean; onClose: () => void; onPeople: () => void }) {
  return (
    <Panel title="Photos and videos by trip" text={amount(stats.total)} open={open} onClose={onClose}>
      <ul className={list}>{stats.byTrip.map((t) => <Place key={t.id} href={address(t.id)} name={t.name} text={amount(t)} />)}</ul>
      <button type="button" onClick={onPeople} className="btn mt-4 border border-line bg-surface hover:bg-moss">Show by person</button>
    </Panel>
  );
}
