import "server-only";
import type { NextRequest } from "next/server";
import { hasMediaTicket, requireRole, visitorOf } from "./access";
import { DriveError, listTrips, requireFile, requirePlace, sameName, type DriveFile, type Place } from "./drive";
import type { Trip } from "./types";

/**
 * What a Google account may see when an admin limited it: whole trips and folders by id, and always the folder linked to it.
 * null means everything.
 */
export type Limit = { folders: string[]; own: string | null } | null;

export const limitOf = async (req: NextRequest): Promise<Limit> => (await visitorOf(req)).limit;

const wholeTrip = (limit: Limit, tripId: string) => !limit || limit.folders.includes(tripId);

export function reaches(limit: Limit, { trip, person }: Place): boolean {
  if (wholeTrip(limit, trip.id)) return true;
  return Boolean(person && (limit!.folders.includes(person.id) || (limit!.own && sameName(person.name, limit!.own))));
}

/** The trips without what is hidden. A trip stays when at least one folder in it can be seen. */
export function visibleTrips(trips: Trip[], limit: Limit): Trip[] {
  if (!limit) return trips;
  return trips.flatMap((trip) => {
    if (wholeTrip(limit, trip.id)) return [trip];
    const people = trip.people.filter((person) => reaches(limit, { trip, person }));
    return people.length ? [{ ...trip, people }] : [];
  });
}

/** The Drive folders to read for a place. Files directly in a trip belong to nobody, so they need the whole trip. */
export function foldersIn({ trip, person }: Place, limit: Limit): string[] {
  if (person) return [person.id];
  const people = trip.people.filter((p) => reaches(limit, { trip, person: p })).map((p) => p.id);
  return wholeTrip(limit, trip.id) ? [trip.id, ...people] : people;
}

/** Hidden folders look the same as ones that do not exist. */
export const HIDDEN = () => new DriveError(404, "folder_missing", "This folder no longer exists.");

export async function requireVisiblePlace(req: NextRequest, id: string): Promise<Place> {
  const place = await requirePlace(id);
  const limit = await limitOf(req);
  if (!reaches(limit, place) && !(place.person === null && foldersIn(place, limit).length)) throw HIDDEN();
  return place;
}

export async function requireVisibleFile(req: NextRequest, id: string): Promise<DriveFile> {
  const file = await requireFile(id);
  const limit = await limitOf(req);
  if (limit && !reaches(limit, await requirePlace(file.parents![0]))) throw new DriveError(404, "not_found", "File not found.");
  return file;
}

/** For a file that is shown or played. A signed link is enough, because a TV cannot sign in. */
export async function requireMedia(req: NextRequest, id: string): Promise<DriveFile> {
  if (hasMediaTicket(req, id)) return requireFile(id);
  await requireRole(req, "viewer");
  return requireVisibleFile(req, id);
}

/** Keeps the ids that exist. A whole trip already covers the folders in it. */
export async function cleanFolders(ids: unknown): Promise<string[]> {
  if (!Array.isArray(ids) || ids.length > 5000 || !ids.every((id) => typeof id === "string")) throw new DriveError(400, "bad_request", "Invalid request.");
  const wanted = new Set(ids);
  return (await listTrips()).flatMap((trip) => (wanted.has(trip.id) ? [trip.id] : trip.people.filter((p) => wanted.has(p.id)).map((p) => p.id)));
}
