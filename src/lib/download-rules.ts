import "server-only";
import type { NextRequest } from "next/server";
import { getSession } from "./access";
import { DriveError, listTrips, requirePlace, type DriveFile } from "./drive";
import { visibleTrips, type Limit } from "./folder-access";
import { readSettings } from "./settings";
import type { Folder, Trip } from "./types";

/** Folders whose files this visitor may only look at. Turning a trip off covers every folder in it. */
export async function closedFolders(req: NextRequest): Promise<Set<string>> {
  const { noDownloads } = await readSettings();
  // Admins can always download, also to make a backup.
  if (!noDownloads.length || (await getSession(req)).role === "admin") return new Set();
  return new Set(noDownloads);
}

export const isClosed = (closed: Set<string>, { trip, person }: { trip: Folder; person: Folder | null }) =>
  closed.has(trip.id) || Boolean(person && closed.has(person.id));

export const REFUSED = () => new DriveError(403, "no_download", "Downloads are turned off for this folder. You can still view everything in it.");

/** Refuses when the folder of this file, or its trip, is closed for downloads. */
export async function requireDownload(req: NextRequest, file: DriveFile): Promise<void> {
  const closed = await closedFolders(req);
  if (closed.size && isClosed(closed, await requirePlace(file.parents![0]))) throw REFUSED();
}

/** The trips with a mark on every folder that is closed, so the page can hide the buttons. */
export async function markedTrips(limit: Limit = null): Promise<Trip[]> {
  const [all, { noDownloads }] = await Promise.all([listTrips(), readSettings()]);
  const trips = visibleTrips(all, limit);
  if (!noDownloads.length) return trips;
  const mark = <T extends Folder>(folder: T): T => (noDownloads.includes(folder.id) ? { ...folder, noDownload: true } : folder);
  return trips.map((trip) => mark({ ...trip, people: trip.people.map(mark) }));
}
