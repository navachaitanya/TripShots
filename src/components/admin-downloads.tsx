"use client";

import { useCallback, useEffect, useState } from "react";
import { Folder as FolderIcon } from "lucide-react";
import { api } from "@/lib/client";
import type { Trip } from "@/lib/types";
import { Collapsible, count, messageOf, send, Toggle } from "./admin-parts";
import { Loader } from "./brand";

const offIn = (trip: Trip) => trip.people.filter((p) => p.noDownload).length;

/** A switch for every trip, and for every person's folder in it. */
export function Downloads({ attempt }: { attempt: (run: () => Promise<void>) => Promise<boolean> }) {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    api<{ trips: Trip[] }>("admin/downloads").then((result) => setTrips(result.trips), (cause) => setError(messageOf(cause)));
  }, []);
  useEffect(load, [load]);
  const change = (id: string, allowed: boolean) => attempt(async () => setTrips((await send<{ trips: Trip[] }>("admin/downloads", "PATCH", { id, allowed })).trips));

  if (error) {
    return (
      <div role="alert" className="mt-5 flex flex-wrap items-center gap-4 rounded-md border border-line bg-surface px-4 py-3">
        <p className="text-clay">{error}</p>
        <button type="button" onClick={load} className="btn border border-line hover:bg-moss">Try again</button>
      </div>
    );
  }
  if (!trips) return <div className="grid justify-center py-12"><Loader label="Finding the folders" /></div>;
  if (!trips.length) return <p className="mt-5 text-muted">There are no trips yet.</p>;

  return (
    <div className="mt-5 grid gap-3">
      {trips.map((trip) => (
        <section key={trip.id} aria-label={trip.name} className="rounded-lg border border-line bg-surface">
          <Collapsible
            title={trip.name}
            note={trip.noDownload ? "Off for the whole trip" : offIn(trip) ? `Off for ${count(offIn(trip), "folder")}` : "On for everything"}
            startOpen={trips.length === 1}
            action={<Toggle on={!trip.noDownload} label={`Allow downloads from ${trip.name}`} onChange={(on) => change(trip.id, on)} />}
          >
            {trip.people.length ? (
              <ul className="divide-y divide-line border-t border-line">
                {trip.people.map((person) => (
                  <li key={person.id} className="flex items-center justify-between gap-5 py-2.5 pl-11 pr-4">
                    <span className="flex min-w-0 items-center gap-2.5 font-medium"><FolderIcon size="1.125rem" className="shrink-0 text-muted" aria-hidden /><span className="min-w-0 break-words">{person.name}</span></span>
                    {/* Keeps its own setting while the trip is off, and uses it again afterwards. */}
                    <Toggle on={!trip.noDownload && !person.noDownload} disabled={trip.noDownload} label={`Allow downloads from ${person.name} in ${trip.name}`} onChange={(on) => change(person.id, on)} />
                  </li>
                ))}
              </ul>
            ) : <p className="pb-4 pl-11 pr-4 text-sm text-muted">No folders in it yet.</p>}
          </Collapsible>
        </section>
      ))}
    </div>
  );
}
