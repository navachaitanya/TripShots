import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { markedTrips } from "@/lib/download-rules";
import { DriveError, requirePlace } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { changeSettings } from "@/lib/settings";

export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "admin");
    return json({ trips: await markedTrips() });
  });

/** Opens or closes downloads for a trip, or for the folder of one person. */
export const PATCH = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "admin");
    const body = await req.json().catch(() => null);
    if (typeof body?.id !== "string" || typeof body.allowed !== "boolean") throw new DriveError(400, "bad_request", "Invalid request.");
    await requirePlace(body.id);
    await changeSettings((draft) => {
      draft.noDownloads = draft.noDownloads.filter((id) => id !== body.id);
      if (!body.allowed) draft.noDownloads.push(body.id);
    });
    return json({ trips: await markedTrips() });
  });
