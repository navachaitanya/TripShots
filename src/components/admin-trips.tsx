"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Folder as FolderIcon, MapPinPlus } from "lucide-react";
import { api } from "@/lib/client";
import type { Trip } from "@/lib/types";
import { Collapsible, count, field, messageOf, send } from "./admin-parts";
import { Loader } from "./brand";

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
        <button type="submit" disabled={busy} className="btn bg-forest text-white hover:bg-forest-deep disabled:opacity-60"><MapPinPlus size={18} aria-hidden /> {busy ? "Creating" : "Create trip"}</button>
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
                action={<Link href={`/?trip=${encodeURIComponent(trip.id)}`} className="inline-flex min-h-11 shrink-0 items-center rounded-md px-2.5 font-semibold text-forest hover:bg-moss" aria-label={`Open ${trip.name}`}>Open</Link>}
              >
                {trip.people.length ? (
                  <ul className="pb-3">
                    {trip.people.map((p) => (
                      <li key={p.id}><Link href={`/?${new URLSearchParams({ trip: trip.id, person: p.id })}`} className="flex min-h-11 items-center gap-2.5 py-1.5 pl-11 pr-4 hover:bg-moss"><FolderIcon size={17} className="shrink-0 text-muted" aria-hidden /><span className="min-w-0 break-words">{p.name}</span></Link></li>
                    ))}
                  </ul>
                ) : <p className="pb-4 pl-11 pr-4 text-sm text-muted">Friends create their folder when they upload.</p>}
              </Collapsible>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
