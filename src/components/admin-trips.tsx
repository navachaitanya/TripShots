"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Folder as FolderIcon, FolderPlus, MapPinPlus, Pencil } from "lucide-react";
import { api } from "@/lib/client";
import type { Folder, Trip } from "@/lib/types";
import { Panel } from "./admin-details";
import { Collapsible, count, field, messageOf, send, Toggle } from "./admin-parts";
import { Loader } from "./brand";

/** A name being entered: a new one for a trip or folder, or a folder to add to `trip`. */
type Editing = { title: string; label: string; text?: string; start: string; max: number; save: (name: string) => Promise<Trip[]> };

/** Creates trips, and lists the ones that are there. */
export function Trips({ attempt }: { attempt: (run: () => Promise<void>) => Promise<boolean> }) {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    api<{ trips: Trip[] }>("admin/trips").then((result) => setTrips(result.trips), (cause) => setError(messageOf(cause)));
  }, []);
  useEffect(load, [load]);

  const [editing, setEditing] = useState<Editing | null>(null);
  const rename = (id: string) => async (next: string) => (await send<{ trips: Trip[] }>("admin/trips", "PATCH", { id, name: next })).trips;
  const editTrip = (trip: Trip) => setEditing({ title: "Rename the trip", label: "Name of the trip", start: trip.name, max: 80, save: rename(trip.id) });
  const editFolder = (folder: Folder) => {
    const others = (trips ?? []).filter((t) => t.people.some((p) => p.id !== folder.id && p.name.toLowerCase() === folder.name.toLowerCase())).length;
    setEditing({ title: "Rename the folder", label: "Name of the person", text: others ? `${folder.name} also has a folder in ${count(others, "other trip")}. That keeps its name, and TripShots then counts them as two people.` : undefined, start: folder.name, max: 40, save: rename(folder.id) });
  };
  const addFolder = (trip: Trip) => setEditing({
    title: `Add a folder to ${trip.name}`, label: "Name of the person", start: "", max: 40,
    save: async (next) => {
      await send("folders", "POST", { tripId: trip.id, name: next });
      return (await api<{ trips: Trip[] }>("admin/trips")).trips;
    },
  });
  const setDownloads = (id: string, allowed: boolean) => attempt(async () => setTrips((await send<{ trips: Trip[] }>("admin/downloads", "PATCH", { id, allowed })).trips));

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setCreated(null);
    await attempt(async () => {
      const result = await send<{ trip: Trip; trips: Trip[] }>("admin/trips", "POST", { name });
      setTrips(result.trips);
      setCreated(result.trip.name);
      setName("");
    });
    setBusy(false);
  }

  return (
    <>
      <form onSubmit={create} className="mt-4 flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-60">
          <label htmlFor="trip-name" className="mb-1.5 block font-medium">Name of the new trip</label>
          <input id="trip-name" required maxLength={80} value={name} onChange={(e) => { setName(e.target.value); setCreated(null); }} autoComplete="off" className={`${field} w-full`} />
        </div>
        <button type="submit" disabled={busy} className="btn bg-forest text-white hover:bg-forest-deep disabled:opacity-60"><MapPinPlus size="1.125rem" aria-hidden /> {busy ? "Creating" : "Create trip"}</button>
      </form>
      <p role="status" className="mt-2 break-words text-sm font-semibold text-forest">{created && `${created} is ready. Friends see it when they open or reload TripShots.`}</p>
      {error ? (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-4 rounded-md border border-line bg-surface px-4 py-3">
          <p className="text-clay">{error}</p>
          <button type="button" onClick={load} className="btn border border-line hover:bg-moss">Try again</button>
        </div>
      ) : !trips ? <div className="grid justify-center py-12"><Loader label="Finding the trips" /></div> : !trips.length ? <p className="mt-4 text-muted">There are no trips yet.</p> : (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
          {trips.map((trip) => (
            <li key={trip.id}>
              <Collapsible
                title={trip.name}
                note={trip.people.length ? count(trip.people.length, "folder") : "No folders yet"}
                action={<div className="flex shrink-0 items-center gap-1"><button type="button" onClick={() => editTrip(trip)} className="inline-flex min-h-11 items-center gap-2 rounded-md px-2.5 font-semibold text-forest hover:bg-moss" aria-label={`Edit ${trip.name}`}><Pencil size="1.0625rem" aria-hidden /><span className="max-sm:hidden">Edit</span></button><Link href={`/?trip=${encodeURIComponent(trip.id)}`} className="inline-flex min-h-11 shrink-0 items-center rounded-md px-2.5 font-semibold text-forest hover:bg-moss" aria-label={`Open ${trip.name}`}>Open</Link></div>}
              >
                {trip.people.length ? (
                  <ul>
                    {trip.people.map((p) => (
                      <li key={p.id} className="flex items-center gap-1 pr-4"><Link href={`/?${new URLSearchParams({ trip: trip.id, person: p.id })}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-md py-1.5 pl-11 pr-4 hover:bg-moss"><FolderIcon size="1.0625rem" className="shrink-0 text-muted" aria-hidden /><span className="min-w-0 break-words">{p.name}</span></Link><button type="button" onClick={() => editFolder(p)} className="grid size-11 shrink-0 place-items-center rounded-md text-forest hover:bg-moss" aria-label={`Rename ${p.name} in ${trip.name}`}><Pencil size="1.0625rem" aria-hidden /></button></li>
                    ))}
                  </ul>
                ) : <p className="pb-4 pl-11 pr-4 text-sm text-muted">Friends create their folder when they upload.</p>}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3 pl-11 pr-4">
                  <button type="button" onClick={() => addFolder(trip)} className="btn -ml-2.5 px-2.5 text-forest hover:bg-moss"><FolderPlus size="1.125rem" aria-hidden /> Add a folder</button>
                  <div className="flex items-center gap-3"><span className="font-medium" aria-hidden>Downloads</span><Toggle on={!trip.noDownload} label={`Allow downloads from ${trip.name}`} onChange={(on) => setDownloads(trip.id, on)} /></div>
                </div>
              </Collapsible>
            </li>
          ))}
        </ul>
      )}
      <Panel title={editing?.title ?? ""} text={editing?.text} open={Boolean(editing)} onClose={() => setEditing(null)}>
        {editing && <NameForm editing={editing} onDone={(next) => { setTrips(next); setEditing(null); }} />}
      </Panel>
    </>
  );
}

function NameForm({ editing, onDone }: { editing: Editing; onDone: (trips: Trip[]) => void }) {
  const [name, setName] = useState(editing.start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          onDone(await editing.save(name));
        } catch (cause) {
          setError(messageOf(cause));
          setBusy(false);
        }
      }}
    >
      <label htmlFor="edit-name" className="mb-1.5 block font-medium">{editing.label}</label>
      <input id="edit-name" required maxLength={editing.max} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} autoComplete="off" aria-invalid={Boolean(error)} aria-describedby={error ? "edit-error" : undefined} className={`${field} w-full`} />
      {error && <p id="edit-error" role="alert" className="mt-1.5 text-sm font-semibold text-clay">{error}</p>}
      <button type="submit" disabled={busy} className="btn mt-4 bg-forest text-white hover:bg-forest-deep disabled:opacity-60">{busy ? "Saving" : "Save"}</button>
    </form>
  );
}
