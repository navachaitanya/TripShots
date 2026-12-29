"use client";

import { Download, Eye, Heart, LogOut, Upload } from "lucide-react";
import { formatSize } from "@/lib/client";
import type { AdminStats, PersonStats, SignedIn, VisitorsView } from "@/lib/types";
import type { ActivityOf, ActivityTab } from "./admin-details";
import { count, Tile, when } from "./admin-parts";

export function Totals({ stats, onOpen }: { stats: AdminStats; onOpen: () => void }) {
  const { photos, videos, photoBytes, videoBytes } = stats.total;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 max-sm:[&>:last-child]:col-span-2">
      <Tile label="Photos" value={photos} extra={formatSize(photoBytes)} onClick={onOpen} />
      <Tile label="Videos" value={videos} extra={formatSize(videoBytes)} onClick={onOpen} />
      <Tile label="Total" value={photos + videos} extra={formatSize(photoBytes + videoBytes)} onClick={onOpen} />
    </div>
  );
}

export type Doing = "all" | "online" | "viewing" | "uploading";
const matches = (doing: VisitorsView["visitors"][number]["doing"], filter: Doing) => filter === "all" || (filter === "online" ? Boolean(doing) : doing === filter);

/** Who is here and who has been here. The numbers at the top filter the list, the ones in it open the details. */
export function Visitors({ visitors, filter, setFilter, onOpen }: { visitors: VisitorsView; filter: Doing; setFilter: (filter: Doing) => void; onOpen: (of: ActivityOf) => void }) {
  const DOING = { viewing: "Viewing now", uploading: "Uploading now", online: "On the site now" };
  const TITLE = { all: "Everyone who has visited", online: "On the site now", viewing: "Viewing now", uploading: "Uploading now" };
  const rows = visitors.visitors.filter((v) => matches(v.doing, filter));
  const pick = (next: Doing) => setFilter(next === filter ? "all" : next);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Everyone" value={visitors.visitors.length} pressed={filter === "all"} onClick={() => setFilter("all")} />
        <Tile label="On the site" value={visitors.online} pressed={filter === "online"} onClick={() => pick("online")} />
        <Tile label="Viewing" value={visitors.viewing} pressed={filter === "viewing"} onClick={() => pick("viewing")} />
        <Tile label="Uploading" value={visitors.uploading} extra={visitors.left ? `${count(visitors.left, "file")} to go` : null} pressed={filter === "uploading"} onClick={() => pick("uploading")} />
      </div>
      <h2 className="mt-9 text-xl font-bold tracking-tight">{TITLE[filter]}</h2>
      {!rows.length ? <p className="mt-4 text-muted">{filter === "all" ? "Nobody has opened the site since visits are counted." : "Nobody right now."}</p> : (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
          {rows.map((v) => {
            const name = v.name ?? "No name yet";
            const show = (tab: ActivityTab) => onOpen({ title: name, text: v.device, query: `visitor=${v.key}`, tab });
            return (
              <li key={v.key} className="grid gap-x-6 gap-y-2 px-4 py-3.5 sm:px-5 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
                <div className="min-w-0">
                  <button type="button" onClick={() => show("viewed")} className="max-w-full break-words text-left font-semibold underline-offset-4 hover:text-forest hover:underline">{name}{v.own && <span className="font-normal text-muted"> (this device)</span>}</button>
                  <p className="text-sm text-muted">{v.doing ? <span className="font-semibold text-forest">{DOING[v.doing]}{v.left > 0 && `, ${count(v.left, "file")} to go`}</span> : `Last visit ${when(v.lastSeenAt)}`} · {v.device} · first visit {when(v.firstSeenAt)}</p>
                  {v.links.length > 0 && <p className="break-words text-sm text-muted">Opened the link for {v.links.join(", ")}</p>}
                </div>
                <Numbers of={v} who={name} onPick={show} />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

const NUMBERS = [["viewed", "Viewed", Eye], ["reacted", "Reactions", Heart], ["uploaded", "Uploaded", Upload], ["downloaded", "Downloads", Download]] as const;

/** Four numbers in one row, each opening its list. */
export function Numbers({ of, who, onPick }: { of: Record<(typeof NUMBERS)[number][0], number>; who: string; onPick: (tab: ActivityTab) => void }) {
  return (
    <div className="grid grid-cols-4 gap-1.5 sm:w-fit">
      {NUMBERS.map(([key, label, Icon]) => (
        <button key={key} type="button" onClick={() => onPick(key)} aria-label={`${label} by ${who}: ${of[key]}`} className="flex min-h-14 min-w-0 flex-col items-center justify-center rounded-md border border-line bg-white px-1 py-1 hover:border-forest hover:bg-moss sm:w-28">
          <span className="flex items-center gap-1.5 font-semibold tabular-nums"><Icon size="1rem" className="text-muted" aria-hidden /> {of[key].toLocaleString()}</span>
          <span className="max-w-full truncate text-[0.75rem] text-muted sm:text-sm">{label}</span>
        </button>
      ))}
    </div>
  );
}

/** One row per person, counted from the folders in Google Drive. */
export function UploadsByPerson({ people, onOpen }: { people: PersonStats[]; onOpen: (person: PersonStats) => void }) {
  if (!people.length) return <p className="mt-4 text-muted">Nobody has created a folder yet.</p>;
  const nameOf = (p: PersonStats) => p.name ?? "Not in a person's folder";
  const size = (p: PersonStats) => formatSize(p.photoBytes + p.videoBytes);
  return (
    <>
      <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface lg:hidden">
        {people.map((p) => (
          <li key={p.name ?? ""}>
            <button type="button" onClick={() => onOpen(p)} className="block w-full px-4 py-3 text-left hover:bg-moss">
            <div className="flex justify-between gap-3 font-medium"><span className="min-w-0 break-words">{nameOf(p)}</span><span className="shrink-0 tabular-nums">{size(p)}</span></div>
            <p className="text-sm text-muted">{count(p.photos, "photo")}, {count(p.videos, "video")}</p>
            <p className="text-sm text-muted">Last upload: {p.lastUpload ? when(p.lastUpload) : "none"}</p>
            {p.name && <p className="text-sm text-muted">Last login: {p.lastSignIn ? when(p.lastSignIn) : "not known"}</p>}
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 hidden overflow-x-auto rounded-lg border border-line bg-surface lg:block">
        <table className="w-full text-left text-[0.9375rem]">
          <thead className="border-b border-line text-sm text-muted">
            <tr>
              <th scope="col" className="px-5 py-3 font-semibold">Person</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Photos</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Videos</th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">Size</th>
              <th scope="col" className="px-3 py-3 font-semibold">Last upload</th>
              <th scope="col" className="px-5 py-3 font-semibold">Last login</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {people.map((p) => (
              <tr key={p.name ?? ""} onClick={() => onOpen(p)} className="cursor-pointer hover:bg-moss">
                <th scope="row" className="max-w-60 px-5 py-3 font-medium"><button type="button" onClick={(e) => { e.stopPropagation(); onOpen(p); }} className="block max-w-full break-words text-left font-semibold underline-offset-4 hover:underline">{nameOf(p)}</button>{p.trips.length > 0 && <span className="block truncate text-sm font-normal text-muted" title={p.trips.join(", ")}>{p.trips.join(", ")}</span>}</th>
                <td className="px-3 py-3 text-right tabular-nums">{p.photos.toLocaleString()}</td>
                <td className="px-3 py-3 text-right tabular-nums">{p.videos.toLocaleString()}</td>
                <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{size(p)}</td>
                <td className="px-3 py-3 text-muted">{p.lastUpload ? when(p.lastUpload) : "None"}</td>
                <td className="px-5 py-3 text-muted">{p.lastSignIn ? when(p.lastSignIn) : p.name ? "Not known" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const HOW = { owner: "Superadmin", google: "Google", guest: "Passcode" } as const;
const ACTIVE_MS = 5 * 60_000;

export function SignedInNow({ sessions, superadmin, onEnd }: { sessions: SignedIn[]; superadmin: boolean; onEnd: (id: string) => void }) {
  return (
    <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
      {sessions.map((s) => {
        const name = s.kind === "owner" ? "Superadmin" : s.name ?? s.folder ?? "Passcode visitor";
        const active = Date.now() - Date.parse(s.lastSeenAt) < ACTIVE_MS;
        return (
          <li key={s.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="break-words font-medium">{name}{s.own && <span className="font-normal text-muted"> (this device)</span>}</p>
              <p className="text-sm text-muted">{[s.kind !== "owner" && HOW[s.kind], s.device, s.name && s.folder && s.folder !== s.name && `uploads to ${s.folder}`].filter(Boolean).join(" · ")}</p>
              <p className="text-sm text-muted">Logged in {when(s.signedInAt)} · {active ? <span className="font-semibold text-forest">Active now</span> : `Last active ${when(s.lastSeenAt)}`}</p>
            </div>
            {!s.own && (s.kind !== "owner" || superadmin) && (
              <button type="button" onClick={() => onEnd(s.id)} className="btn shrink-0 px-3 text-clay hover:bg-moss" aria-label={`Sign out ${name}, ${s.device}`}><LogOut size="1.125rem" aria-hidden /><span className="hidden sm:inline">Sign out</span></button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
