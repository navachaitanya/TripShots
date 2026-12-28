import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { markedTrips } from "@/lib/download-rules";
import { createTrip, DriveError } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { cleanFolderName } from "@/lib/names";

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
