import type { NextRequest } from "next/server";
import { createPerson, DriveError, listTrips } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { cleanFolderName } from "@/lib/names";

export const dynamic = "force-dynamic";

export const GET = () => respond(async () => json({ trips: await listTrips() }));

/** Creates a folder for a person inside a trip. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    const body = await req.json().catch(() => null);
    const name = cleanFolderName(body?.name);
    if (!name) throw new DriveError(400, "bad_request", "Enter your name first.");
    return json({ folder: await createPerson(String(body?.tripId ?? ""), name) });
  });
