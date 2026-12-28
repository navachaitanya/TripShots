import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { createPerson, DriveError, listTrips } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { cleanFolderName } from "@/lib/names";

export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "viewer");
    return json({ trips: await listTrips() });
  });

/** Creates a folder for a person inside a trip. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "uploader");
    const body = await req.json().catch(() => null);
    const name = cleanFolderName(body?.name);
    if (!name) throw new DriveError(400, "bad_request", "Enter your name first.");
    return json({ folder: await createPerson(String(body?.tripId ?? ""), name) });
  });
