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

    for (const trip of trips) {
      for (const folder of trip.people) {
        const person = people.get(keyOf(folder.name)) ?? { name: folder.name, trips: [], lastUpload: null, lastSignIn: null, ...empty() };
        if (!person.trips.includes(trip.name)) person.trips.push(trip.name);
        people.set(keyOf(folder.name), person);
        owners.set(folder.id, person);
      }
    }
    // Files that the owner put straight into a trip folder in Google Drive.
    const loose: PersonStats = { name: null, trips: [], lastUpload: null, lastSignIn: null, ...empty() };
    for (const file of files) {
      const person = owners.get(file.folderId) ?? loose;
      for (const sum of [total, person]) {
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
    return json({ at: new Date(at).toISOString(), trips: trips.length, total, people: rows } satisfies AdminStats);
  });
