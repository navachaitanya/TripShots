"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertDialog } from "radix-ui";
import { Check, Folder as FolderIcon, Trash2, UserPlus, X } from "lucide-react";
import { api } from "@/lib/client";
import type { AdminView, FolderAccess, Member, MemberRole, Trip } from "@/lib/types";
import { Collapsible, count, field, Line, Options, ROLE_NAMES, send, Toggle, when, type Change } from "./admin-parts";

type Folders = { access: FolderAccess; folders: string[]; folder: string | null };
type Update = { role: MemberRole } & Partial<Folders>;
type Notice = { id: number; ok: boolean; text: string };
type Question = { title: string; text: string; action: string; run: () => void };

const ACCESS_NAMES: Record<FolderAccess, string> = { all: "All folders", some: "Chosen folders", none: "No folders" };
const BADGE: Record<MemberRole, string> = { pending: "text-ochre", viewer: "text-muted", uploader: "text-forest", admin: "text-forest-deep", blocked: "text-clay" };
const NOW: Record<MemberRole, string> = { pending: "has to wait for approval", viewer: "can view", uploader: "can view and upload", admin: "is an admin", blocked: "is blocked" };
const foldersOf = (m: Member): Folders => ({ access: m.access ?? "all", folders: m.folders ?? [], folder: m.folder ?? null });
const same = (a: string, b: string | null) => b !== null && a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;

/** Everyone who signs in with Google: approving, what each one may do, and which folders they see. */
export function Accounts({ view, superadmin, change }: { view: AdminView; superadmin: boolean; change: Change }) {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [tripsFailed, setTripsFailed] = useState(false);
  const loadTrips = useCallback(() => {
    setTripsFailed(false);
    api<{ trips: Trip[] }>("admin/trips").then((result) => setTrips(result.trips), () => setTripsFailed(true));
  }, []);
  useEffect(loadTrips, [loadTrips]);

  const [notice, setNotice] = useState<Notice | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const counter = useRef(0);
  const tell = (ok: boolean, text: string) => setNotice({ id: ++counter.current, ok, text });
  useEffect(() => {
    if (!notice?.ok) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  /** Changes that are still being saved, shown right away so that the next click builds on them. */
  const [drafts, setDrafts] = useState<Record<string, { id: number; value: Update }>>({});
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const members = view.members.map((m) => ({ ...m, ...drafts[m.email]?.value }));

  const save = async (email: string, update: Update, done: string) => {
    const id = ++counter.current;
    setDrafts((old) => ({ ...old, [email]: { id, value: { ...old[email]?.value, ...update } } }));
    // One after another, so an earlier change cannot arrive last and win.
    const turn = queue.current.then(() => change(() => send("admin/members", "PUT", { email, ...update })));
    queue.current = turn;
    const ok = await turn;
    setDrafts((old) => {
      // After a failure the page goes back to what the server has.
      if (ok && old[email]?.id !== id) return old;
      const { [email]: _, ...rest } = old;
      return rest;
    });
    tell(ok, ok ? done : "This was not saved. The reason is at the top of the page.");
    return ok;
  };
  const remove = async (m: Member) => {
    const ok = await change(() => send("admin/members", "DELETE", { email: m.email }));
    tell(ok, ok ? `${m.name || m.email} was removed.` : "This was not saved. The reason is at the top of the page.");
  };

  /** Asks first when the change gives a lot of power or locks someone out. */
  function setRole(m: Member, role: MemberRole) {
    const who = m.name || m.email;
    const run = () => void save(m.email, { role }, `${who} ${NOW[role]} now.`);
    if (role === "admin") setQuestion({ title: `Make ${who} an admin?`, text: "Admins see every folder and can change passcodes, downloads and all other users. Only you can take this back.", action: "Make admin", run });
    else if (role === "blocked") setQuestion({ title: `Block ${who}?`, text: "They lose access at once, and signing in again does not help. Their photos stay. You can unblock them here.", action: "Block", run });
    else if (role === "pending" && m.role !== "blocked") setQuestion({ title: `Take back the approval of ${who}?`, text: "They lose access at once, until you approve them again.", action: "Take back", run });
    else run();
  }
  function setFolders(m: Member, next: Partial<Folders>) {
    const who = m.name || m.email;
    const text = next.folder !== undefined ? (next.folder ? `${who} is linked to the folder ${next.folder}.` : `${who} is not linked to a folder any more.`)
      : next.access ? `${who} sees ${next.access === "all" ? "all folders" : next.access === "none" ? "no folders" : "only the chosen folders"} now.` : `The folders of ${who} were changed.`;
    const run = () => void save(m.email, { role: m.role, ...next }, text);
    if (next.access === "none" && (m.role === "viewer" || m.role === "uploader")) setQuestion({ title: `Hide all folders from ${who}?`, text: "They can still sign in, but see no trips and cannot upload.", action: "Hide all folders", run });
    else run();
  }

  const byName = (a: Member, b: Member) => (a.name || a.email).localeCompare(b.name || b.email);
  const waiting = members.filter((m) => m.role === "pending").sort(byName);
  const order = { admin: 0, uploader: 1, viewer: 2, blocked: 3, pending: 4 };
  const others = members.filter((m) => m.role !== "pending").sort((a, b) => order[a.role] - order[b.role] || byName(a, b));
  const folderProps = { trips, failed: tripsFailed, retry: loadTrips };
  const removeButton = (m: Member) => (
    <button type="button" onClick={() => setQuestion({ title: `Remove ${m.name || m.email}?`, text: "They are signed out and disappear from this list. Their photos stay. If they sign in again, they are treated as a new account.", action: "Remove", run: () => void remove(m) })} className="-mr-2 grid size-11 shrink-0 place-items-center rounded-md text-clay hover:bg-moss" aria-label={`Remove ${m.name || m.email}`}><Trash2 size="1.125rem" /></button>
  );

  return (
    <>
      {waiting.length > 0 && (
        <section aria-labelledby="waiting-title" className="mt-5">
          <h2 id="waiting-title" className="text-lg font-bold tracking-tight">Waiting for approval <span className="tabular-nums text-ochre">{waiting.length}</span></h2>
          <ul className="mt-3 divide-y divide-line rounded-lg border border-ochre bg-surface">
            {waiting.map((m) => (
              <li key={m.email} className="px-4 py-4 sm:px-5">
                <Person member={m} remove={removeButton(m)}>
                <Line name="Decision">
                <div className="grid grid-cols-2 gap-2 max-sm:[&>:first-child]:col-span-2 sm:flex">
                  <button type="button" onClick={() => setRole(m, "uploader")} className="btn bg-forest px-4 text-white hover:bg-forest-deep"><Check size="1.125rem" aria-hidden /> Approve</button>
                  <button type="button" onClick={() => setRole(m, "viewer")} className="btn border border-line px-4 hover:bg-moss"><span className="sm:hidden">View only</span><span className="max-sm:hidden">Approve for viewing only</span></button>
                  <button type="button" onClick={() => setRole(m, "blocked")} className="btn px-4 text-clay hover:bg-moss max-sm:border max-sm:border-line">Block</button>
                </div>
                </Line>
                <FolderChoice who={m.name || m.email} value={foldersOf(m)} onChange={(next) => setFolders(m, next)} {...folderProps} />
                </Person>
              </li>
            ))}
          </ul>
        </section>
      )}

      {others.length > 0 && (
        <section aria-labelledby="users-title" className="mt-7">
          <h2 id="users-title" className="text-lg font-bold tracking-tight">{waiting.length ? "Everyone else" : "All users"}</h2>
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
            {others.map((m) => {
              const locked = m.role === "admin" && !superadmin;
              const roles = (["pending", "viewer", "uploader", "admin", "blocked"] as const).filter((r) => superadmin || r !== "admin");
              return (
                <li key={m.email} className="px-4 py-4 sm:px-5">
                  <Person member={m} remove={!locked && removeButton(m)}>
                  {locked ? <p className="text-sm text-muted">Only the superadmin can change admins.</p> : (
                    <>
                      <Line name="Access"><Options label={`Access of ${m.name || m.email}`} value={m.role} options={roles.map((r) => [r, ROLE_NAMES[r]])} onChange={(role) => setRole(m, role)} /></Line>
                      {m.role === "admin" && <Line name="Folders"><p className="text-muted lg:pt-3">Admins see every folder.</p></Line>}
                      {(m.role === "viewer" || m.role === "uploader") && <FolderChoice who={m.name || m.email} value={foldersOf(m)} onChange={(next) => setFolders(m, next)} {...folderProps} />}
                    </>
                  )}
                  </Person>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <AddUser superadmin={superadmin} known={view.members} folderProps={folderProps} onAdd={(email, update) => save(email, update, `${email} was added and ${NOW[update.role]}.`)} />

      <AlertDialog.Root open={Boolean(question)} onOpenChange={(open) => !open && setQuestion(null)}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-40 bg-night/50" />
          <AlertDialog.Content className="fixed inset-x-4 top-1/2 z-50 mx-auto max-h-[85dvh] max-w-md -translate-y-1/2 overflow-y-auto rounded-lg bg-sand px-5 py-5 outline-none sm:px-7">
            <AlertDialog.Title className="break-words text-xl font-bold tracking-tight">{question?.title}</AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-muted">{question?.text}</AlertDialog.Description>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <AlertDialog.Cancel className="btn border border-line bg-surface hover:bg-moss">Cancel</AlertDialog.Cancel>
              <AlertDialog.Action onClick={() => question?.run()} className="btn bg-forest text-white hover:bg-forest-deep">{question?.action}</AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>

      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-[max(16px,env(safe-area-inset-bottom))] z-30 flex justify-center">
        {notice && (
          <div key={notice.id} className={`pointer-events-auto flex max-w-md items-center gap-3 rounded-md py-1.5 pl-4 pr-1.5 text-white shadow-[0_8px_28px_rgb(28_42_34/0.25)] ${notice.ok ? "bg-forest-deep" : "bg-clay"}`}>
            <p className="min-w-0 break-words text-[0.9375rem] font-medium">{notice.text}</p>
            <button type="button" onClick={() => setNotice(null)} className="grid size-10 shrink-0 place-items-center rounded-sm hover:bg-white/15" aria-label="Close this message"><X size="1.125rem" /></button>
          </div>
        )}
      </div>
    </>
  );
}

/** One person: who it is on the left, the choices in rows next to it on wide screens. */
const Person = ({ member, remove, children }: { member: Member; remove: React.ReactNode; children: React.ReactNode }) => (
  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-3 2xl:grid-cols-[17rem_minmax(0,1fr)_auto]">
    <Who member={member} />
    <div className="2xl:order-last">{remove}</div>
    <div className="col-span-2 grid gap-3 2xl:col-span-1">{children}</div>
  </div>
);

function Who({ member: m }: { member: Member }) {
  return (
    <div className="min-w-0">
      <p className="break-words font-semibold">{m.name || m.email} <span className={`block text-sm ${BADGE[m.role]}`}>{ROLE_NAMES[m.role]}</span></p>
      <p className="break-words text-sm text-muted">{m.name && `${m.email} · `}{m.lastSignIn ? `Last login ${when(m.lastSignIn)}` : "Has not logged in yet"}</p>
    </div>
  );
}

type FolderProps = { trips: Trip[] | null; failed: boolean; retry: () => void };

/** All, chosen or no folders. The folder linked to a person is always one of the chosen ones. */
function FolderChoice({ who, value, onChange, trips, failed, retry }: { who: string; value: Folders; onChange: (next: Partial<Folders>) => void } & FolderProps) {
  const { access, folders, folder } = value;
  const chosen = new Set(folders);
  const isOn = (trip: Trip, id: string, name: string) => chosen.has(trip.id) || chosen.has(id) || same(name, folder);
  const shown = (trip: Trip) => (chosen.has(trip.id) ? trip.people.length : trip.people.filter((p) => isOn(trip, p.id, p.name)).length);
  const names = [...new Map((trips ?? []).flatMap((t) => t.people).map((p) => [p.name.toLowerCase(), p.name])).values()].sort((a, b) => a.localeCompare(b));

  function setTrip(trip: Trip, on: boolean) {
    const rest = folders.filter((id) => id !== trip.id && !trip.people.some((p) => p.id === id));
    onChange({ folders: on ? [...rest, trip.id] : rest });
  }
  const setFolder = (id: string, on: boolean) => onChange({ folders: on ? [...folders, id] : folders.filter((old) => old !== id) });

  const problem = failed
    ? <p role="alert" className="mt-2 text-sm text-clay">The folders could not be loaded. <button type="button" onClick={retry} className="min-h-11 font-semibold underline underline-offset-4">Try again</button></p>
    : !trips && <p className="mt-2 text-sm text-muted">Finding the folders</p>;

  return (
    <>
      <Line name="Folders">
      <Options label={`Folders of ${who}`} value={access} options={(Object.keys(ACCESS_NAMES) as FolderAccess[]).map((key) => [key, ACCESS_NAMES[key]])} onChange={(next) => onChange({ access: next })} />
      {access === "some" && (problem || (
        <div className="mt-3 divide-y divide-line rounded-md border border-line">
          {trips!.map((trip) => {
            const all = chosen.has(trip.id);
            const n = shown(trip);
            return (
              <Collapsible
                key={trip.id}
                title={trip.name}
                note={all ? "The whole trip" : n ? `${n} of ${count(trip.people.length, "folder")}` : "Hidden"}
                action={<Toggle on={all} label={`${who} can open all of ${trip.name}`} onChange={async (on) => { setTrip(trip, on); return true; }} />}
              >
                {trip.people.length ? (
                  <ul className="pb-2">
                    {trip.people.map((p) => {
                      const own = same(p.name, folder);
                      return (
                        <li key={p.id} className="flex items-center justify-between gap-4 py-1.5 pl-11 pr-4">
                          <span className="flex min-w-0 items-center gap-2.5"><FolderIcon size="1.0625rem" className="shrink-0 text-muted" aria-hidden /><span className="min-w-0 break-words">{p.name}{own && <span className="text-sm text-muted"> Their own</span>}</span></span>
                          <Toggle on={isOn(trip, p.id, p.name)} disabled={all || own} label={`${who} can open ${p.name} in ${trip.name}`} onChange={async (on) => { setFolder(p.id, on); return true; }} />
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="pb-3 pl-11 pr-4 text-sm text-muted">No folders in it yet. Turn on the whole trip to let them create theirs.</p>}
              </Collapsible>
            );
          })}
          {!trips!.length && <p className="px-4 py-3 text-sm text-muted">There are no trips yet.</p>}
        </div>
      ))}
      </Line>
      {access !== "none" && (
        <Line name="Own folder">
        <div className="rounded-md border border-line">
          <Collapsible title={folder ?? "Not linked"}>
            {problem || (
              <div className="px-4 pb-4">
                <p className="mb-2 text-sm text-muted">It is chosen for them when they upload, in every trip that has a folder with this name.</p>
                <Options many label={`Own folder of ${who}`} value={names.find((name) => same(name, folder)) ?? folder ?? ""} options={[["", "Not linked"], ...(folder && !names.some((name) => same(name, folder)) ? [[folder, folder] as [string, string]] : []), ...names.map((name): [string, string] => [name, name])]} onChange={(name) => onChange({ folder: name || null })} />
              </div>
            )}
          </Collapsible>
        </div>
        </Line>
      )}
    </>
  );
}

const NEW: Folders = { access: "all", folders: [], folder: null };

function AddUser({ superadmin, known, folderProps, onAdd }: { superadmin: boolean; known: Member[]; folderProps: FolderProps; onAdd: (email: string, update: Update) => Promise<boolean> }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("uploader");
  const [folders, setFolders] = useState<Folders>(NEW);
  const [busy, setBusy] = useState(false);
  const exists = known.some((m) => m.email === email.trim().toLowerCase());
  return (
    <section aria-labelledby="add-title" className="mt-7">
      <h2 id="add-title" className="text-lg font-bold tracking-tight">Add a user</h2>
      <form
        className="mt-3 grid gap-3 rounded-lg border border-line bg-surface px-4 py-4 sm:px-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (exists) return;
          setBusy(true);
          if (await onAdd(email.trim(), { role, ...folders })) {
            setEmail("");
            setFolders(NEW);
          }
          setBusy(false);
        }}
      >
        <div>
        <label htmlFor="member-email" className="mb-1.5 block font-medium">Google account email</label>
        <input id="member-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" aria-describedby={exists ? "member-exists" : undefined} className={`${field} w-full max-w-md`} />
        {exists && <p id="member-exists" role="alert" className="mt-1.5 text-sm font-semibold text-clay">This person is already in the list above.</p>}
        </div>
        <Line name="Access"><Options label="Access of the new user" value={role} options={(["viewer", "uploader", "admin"] as const).filter((r) => superadmin || r !== "admin").map((r) => [r, ROLE_NAMES[r]])} onChange={setRole} /></Line>
        {role !== "admin" && <FolderChoice who="the new user" value={folders} onChange={(next) => setFolders((old) => ({ ...old, ...next }))} {...folderProps} />}
        <button type="submit" disabled={busy || exists} className="btn mt-1 justify-self-stretch bg-forest text-white hover:bg-forest-deep disabled:opacity-60 sm:justify-self-start"><UserPlus size="1.125rem" aria-hidden /> {busy ? "Adding" : "Add user"}</button>
      </form>
    </section>
  );
}
