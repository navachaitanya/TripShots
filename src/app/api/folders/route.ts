import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { markedTrips } from "@/lib/download-rules";
import { createPerson, DriveError, listTrips } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { cleanFolderName } from "@/lib/names";
import { noteFolderCreated } from "@/lib/social";

export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "viewer");
    return json({ trips: await markedTrips() });
  });

/** Creates a folder for a person inside a trip. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "uploader");
    const body = await req.json().catch(() => null);
    const name = cleanFolderName(body?.name);
    if (!name) throw new DriveError(400, "bad_request", "Enter your name first.");
    const tripId = String(body?.tripId ?? "");
    const existed = (await listTrips()).find((t) => t.id === tripId)?.people.map((p) => p.id) ?? [];
    const folder = await createPerson(tripId, name);
    if (!existed.includes(folder.id)) await noteFolderCreated(req, folder.name);
    return json({ folder });
  });
