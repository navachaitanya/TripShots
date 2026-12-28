"use client";

import { useEffect, useState } from "react";
import { LogOut, Trash2, UserPlus } from "lucide-react";
import { api, formatSize } from "@/lib/client";
import type { AdminStats, AdminView, MemberRole, PersonStats, SignedIn, Trip, VisitorsView } from "@/lib/types";
import { count, field, ROLE_NAMES, send, when, type Change } from "./admin-parts";

export function Totals({ stats }: { stats: AdminStats }) {
  const { photos, videos, photoBytes, videoBytes } = stats.total;
  const rows = [
    ["Photos", photos, photoBytes],
    ["Videos", videos, videoBytes],
    ["Total", photos + videos, photoBytes + videoBytes],
  ] as const;
  return (
    <dl className="grid divide-y divide-line rounded-lg border border-line bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      {rows.map(([label, files, bytes]) => (
        <div key={label} className="flex items-baseline justify-between gap-3 px-5 py-4 sm:block">
          <dt className="font-medium text-muted">{label}</dt>
          <dd className="text-right sm:mt-1 sm:text-left"><span className="text-2xl font-bold tracking-tight sm:block sm:text-3xl">{files.toLocaleString()}</span><span className="ml-3 text-muted sm:ml-0">{formatSize(bytes)}</span></dd>
        </div>
      ))}
    </dl>
  );
}

export function RightNow({ visitors: v }: { visitors: VisitorsView }) {
  const rows = [["On the site", v.online, null], ["Viewing", v.viewing, null], ["Uploading", v.uploading, v.left ? `${count(v.left, "file")} to go` : null]] as const;
  return (
    <section aria-labelledby="right-now" className="mb-10">
      <h2 id="right-now" className="mb-4 text-xl font-bold tracking-tight">Right now</h2>
      <dl className="grid grid-cols-3 divide-x divide-line rounded-lg border border-line bg-surface">
        {rows.map(([label, n, extra]) => (
          <div key={label} className="px-3 py-4 sm:px-5">
            <dt className="text-[15px] font-medium text-muted">{label}</dt>
            <dd className="mt-1 text-3xl font-bold tabular-nums tracking-tight">{n.toLocaleString()}{extra && <span className="block text-sm font-normal tracking-normal text-muted">{extra}</span>}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Visitors({ visitors }: { visitors: VisitorsView }) {
  if (!visitors.visitors.length) return <p className="mt-4 text-muted">Nobody has opened the site since visits are counted.</p>;
  const DOING = { viewing: "Viewing now", uploading: "Uploading now", online: "On the site now" };
  return (
    <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
      {visitors.visitors.map((v) => (
        <li key={v.key} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 px-4 py-3">
          <div className="min-w-0">
            <p className="break-words font-medium">{v.name ?? "No name yet"}{v.own && <span className="font-normal text-muted"> (this device)</span>}</p>
            <p className="text-sm text-muted">{v.device} · first visit {when(v.firstSeenAt)}</p>
            {v.links.length > 0 && <p className="break-words text-sm text-muted">Opened the link for {v.links.join(", ")}</p>}
          </div>
          <div className="text-sm text-muted sm:text-right">
            <p>{v.doing ? <span className="font-semibold text-forest">{DOING[v.doing]}{v.left > 0 && `, ${count(v.left, "file")} to go`}</span> : `Last visit ${when(v.lastSeenAt)}`}</p>
            <p>{count(v.viewed, "file")} viewed, {count(v.reacted, "reaction")}</p>
            {v.downloaded + v.uploaded > 0 && <p>{v.downloaded} downloaded, {v.uploaded} uploaded</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** One row per person, counted from the folders in Google Drive. */
export function UploadsByPerson({ people }: { people: PersonStats[] }) {
  if (!people.length) return <p className="mt-4 text-muted">Nobody has created a folder yet.</p>;
  const nameOf = (p: PersonStats) => p.name ?? "Not in a person's folder";
  const size = (p: PersonStats) => formatSize(p.photoBytes + p.videoBytes);
  return (
    <>
      <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface lg:hidden">
        {people.map((p) => (
          <li key={p.name ?? ""} className="px-4 py-3">
            <div className="flex justify-between gap-3 font-medium"><span className="min-w-0 break-words">{nameOf(p)}</span><span className="shrink-0 tabular-nums">{size(p)}</span></div>
            <p className="text-sm text-muted">{count(p.photos, "photo")}, {count(p.videos, "video")}</p>
            <p className="text-sm text-muted">Last upload: {p.lastUpload ? when(p.lastUpload) : "none"}</p>
            {p.name && <p className="text-sm text-muted">Last login: {p.lastSignIn ? when(p.lastSignIn) : "not known"}</p>}
          </li>
        ))}
      </ul>
      <div className="mt-4 hidden overflow-x-auto rounded-lg border border-line bg-surface lg:block">
        <table className="w-full text-left text-[15px]">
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
              <tr key={p.name ?? ""}>
                <th scope="row" className="max-w-60 px-5 py-3 font-medium"><span className="block break-words">{nameOf(p)}</span>{p.trips.length > 0 && <span className="block truncate text-sm font-normal text-muted" title={p.trips.join(", ")}>{p.trips.join(", ")}</span>}</th>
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
              <button type="button" onClick={() => onEnd(s.id)} className="btn shrink-0 px-3 text-clay hover:bg-moss" aria-label={`Sign out ${name}, ${s.device}`}><LogOut size={18} aria-hidden /><span className="hidden sm:inline">Sign out</span></button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Accounts({ view, superadmin, change }: { view: AdminView; superadmin: boolean; change: Change }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("uploader");
  const [folder, setFolder] = useState("");
  const [folders, setFolders] = useState<string[]>([]);
  const [foldersMissing, setFoldersMissing] = useState(false);
  // The same person has a folder with the same name in each trip.
  useEffect(() => {
    api<{ trips: Trip[] }>("admin/trips").then(({ trips }) => {
      const names = new Map(trips.flatMap((t) => t.people).map((p) => [p.name.toLowerCase(), p.name]));
      setFolders([...names.values()].sort((a, b) => a.localeCompare(b)));
    }, () => setFoldersMissing(true));
  }, []);
  const linked = new Set(view.members.map((m) => m.folder?.toLowerCase()));
  const unlinked = folders.filter((name) => !linked.has(name.toLowerCase()));
  const put = (body: { email: string; role: MemberRole; folder?: string | null }) => change(() => send("admin/members", "PUT", body));
  const order = { pending: 0, admin: 1, uploader: 2, viewer: 3, blocked: 4 };
  const members = [...view.members].sort((a, b) => order[a.role] - order[b.role] || a.email.localeCompare(b.email));
  const addable = (["viewer", "uploader", "admin"] as const).filter((r) => superadmin || r !== "admin");

  return (
    <>
      <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await put({ email, role, ...(folder && { folder }) })) { setEmail(""); setFolder(""); } }}>
        <div className="min-w-0 flex-1 basis-60">
          <label htmlFor="member-email" className="mb-1.5 block font-medium">Google account email</label>
          <input id="member-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" className={`${field} w-full`} />
        </div>
        <div className="min-w-0 basis-48 max-sm:flex-1">
          <label htmlFor="member-folder" className="mb-1.5 block font-medium">Their folder</label>
          <select id="member-folder" value={folder} onChange={(e) => setFolder(e.target.value)} className={`${field} w-full`}>
            <option value="">None yet</option>
            {unlinked.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as MemberRole)} className={field}>
          {addable.map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}
        </select>
        <button type="submit" className="btn bg-forest text-white hover:bg-forest-deep"><UserPlus size={18} aria-hidden /> Add user</button>
      </form>
      {foldersMissing && <p role="alert" className="mt-2 text-sm text-clay">The folders could not be loaded. Reload the page to link them.</p>}
      {unlinked.length > 0 && <p className="mt-2 max-w-prose break-words text-sm text-muted">Folders without a Google account: {unlinked.join(", ")}.</p>}
      {members.length > 0 && (
        <ul className="mt-5 divide-y divide-line rounded-lg border border-line bg-surface">
          {members.map((m) => {
            const locked = m.role === "admin" && !superadmin;
            return (
              <li key={m.email} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate font-medium">{m.name || m.email}</p>
                  <p className="break-words text-sm text-muted">{m.name && `${m.email} · `}{m.lastSignIn ? `Last login ${when(m.lastSignIn)}` : "Has not logged in yet"}</p>
                </div>
                {locked ? <span className="text-muted">Admin</span> : (
                  <>
                    <select aria-label={`Folder of ${m.name || m.email}`} value={m.folder ?? ""} onChange={(e) => put({ email: m.email, role: m.role, folder: e.target.value || null })} className={`${field} min-w-0 max-w-52`}>
                      <option value="">No folder linked</option>
                      {[...new Set([...(m.folder ? [m.folder] : []), ...folders])].map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                    <select aria-label={`Role of ${m.name || m.email}`} value={m.role} onChange={(e) => put({ email: m.email, role: e.target.value as MemberRole })} className={`${field} ${m.role === "pending" ? "border-ochre text-ochre" : ""}`}>
                      {(Object.keys(ROLE_NAMES) as MemberRole[]).filter((r) => superadmin || r !== "admin").map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}
                    </select>
                    <button type="button" onClick={() => change(() => send("admin/members", "DELETE", { email: m.email }))} className="grid size-11 place-items-center rounded-md text-clay hover:bg-moss" aria-label={`Remove ${m.name || m.email}`}><Trash2 size={18} /></button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
