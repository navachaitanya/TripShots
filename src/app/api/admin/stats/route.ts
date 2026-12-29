import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/access";
import { listStoredFiles } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { allSessions } from "@/lib/sessions";
import type { AdminStats, PersonStats } from "@/lib/types";

/** What is in Drive now, counted per person. The same name in several trips is one person. */
export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "admin");
    const { at, trips, files } = await listStoredFiles(req.nextUrl.searchParams.has("fresh"));
    const empty = () => ({ photos: 0, videos: 0, photoBytes: 0, videoBytes: 0 });
    const total = empty();
    const people = new Map<string, PersonStats>();
    const owners = new Map<string, PersonStats>();
    const keyOf = (name: string) => name.toLocaleLowerCase();

    const byTrip = trips.map(({ id, name }) => ({ id, name, ...empty() }));
    // The amounts of every folder count for its trip, its person and the place itself.
    const sums = new Map<string, { trip: ReturnType<typeof empty>; place: ReturnType<typeof empty> }>();
    for (const [i, trip] of trips.entries()) {
      for (const folder of trip.people) {
        const person = people.get(keyOf(folder.name)) ?? { name: folder.name, trips: [], lastUpload: null, lastSignIn: null, places: [], ...empty() };
        const place = { tripId: trip.id, trip: trip.name, folderId: folder.id, ...empty() };
        person.places.push(place);
        sums.set(folder.id, { trip: byTrip[i], place });
        if (!person.trips.includes(trip.name)) person.trips.push(trip.name);
        people.set(keyOf(folder.name), person);
        owners.set(folder.id, person);
      }
    }
    // Files that the owner put straight into a trip folder in Google Drive.
    const loose: PersonStats = { name: null, trips: [], lastUpload: null, lastSignIn: null, places: [], ...empty() };
    for (const file of files) {
      const person = owners.get(file.folderId) ?? loose;
      if (!sums.has(file.folderId)) {
        const i = trips.findIndex((t) => t.id === file.folderId);
        if (i < 0) continue;
        const place = { tripId: trips[i].id, trip: trips[i].name, folderId: null, ...empty() };
        loose.places.push(place);
        sums.set(file.folderId, { trip: byTrip[i], place });
      }
      const { trip, place } = sums.get(file.folderId)!;
      for (const sum of [total, person, trip, place]) {
        sum[file.video ? "videos" : "photos"]++;
        sum[file.video ? "videoBytes" : "photoBytes"] += file.size;
      }
      if (!person.lastUpload || file.uploadedAt > person.lastUpload) person.lastUpload = file.uploadedAt;
    }
    for (const { folder, signedInAt } of await allSessions()) {
      const person = folder && people.get(keyOf(folder));
      if (person && (!person.lastSignIn || signedInAt > person.lastSignIn)) person.lastSignIn = signedInAt;
    }

    const bytes = (p: PersonStats) => p.photoBytes + p.videoBytes;
    const rows = [...people.values()].sort((a, b) => bytes(b) - bytes(a) || a.name!.localeCompare(b.name!));
    if (loose.lastUpload) rows.push(loose);
    return json({ at: new Date(at).toISOString(), trips: trips.length, total, people: rows, byTrip } satisfies AdminStats);
  });
