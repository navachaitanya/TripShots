import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { markedTrips } from "@/lib/download-rules";
import { createTrip, DriveError, listTrips, renameFolder, sameName } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { cleanFolderName } from "@/lib/names";
import { changeSettings } from "@/lib/settings";

export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "admin");
    return json({ trips: await markedTrips() });
  });

/** Creates a trip, which is a folder in the main folder in Google Drive. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "admin");
    const name = cleanFolderName((await req.json().catch(() => null))?.name, 80);
    if (!name) throw new DriveError(400, "bad_request", "Enter a name for the trip.");
    const trip = await createTrip(name);
    return json({ trip, trips: await markedTrips() });
  });

/** Renames a trip or a person's folder. */
export const PATCH = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "admin");
    const body = await req.json().catch(() => null);
    const id = String(body?.id ?? "");
    const isTrip = (await listTrips()).some((t) => t.id === id);
    const name = cleanFolderName(body?.name, isTrip ? 80 : 40);
    if (!name) throw new DriveError(400, "bad_request", "Enter a name.");
    const old = await renameFolder(id, name);
    // Accounts are linked to folders by name. The link follows, unless the old name is still used in another trip.
    if (!isTrip && !(await listTrips()).some((t) => t.people.some((p) => sameName(p.name, old)))) {
      await changeSettings((draft) => {
        for (const member of draft.members) if (member.folder && sameName(member.folder, old)) member.folder = name;
      });
    }
    return json({ trips: await markedTrips() });
  });
