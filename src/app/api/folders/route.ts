import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { markedTrips } from "@/lib/download-rules";
import { createPerson, DriveError } from "@/lib/drive";
import { limitOf, reaches, requireVisiblePlace } from "@/lib/folder-access";
import { json, respond } from "@/lib/http";
import { cleanFolderName } from "@/lib/names";
import { changeSettings } from "@/lib/settings";
import { noteFolderCreated } from "@/lib/social";

export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "viewer");
    return json({ trips: await markedTrips(await limitOf(req)) });
  });

/** Creates a folder for a person inside a trip. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    const { email } = await requireRole(req, "uploader");
    const body = await req.json().catch(() => null);
    const name = cleanFolderName(body?.name);
    if (!name) throw new DriveError(400, "bad_request", "Enter your name first.");
    const tripId = String(body?.tripId ?? "");
    const { trip } = await requireVisiblePlace(req, tripId);
    const { folder, created } = await createPerson(tripId, name);
    const limit = await limitOf(req);
    if (limit && !reaches(limit, { trip, person: folder })) {
      // Asking for a name must not open the folder that somebody else has under it.
      if (!created) throw new DriveError(403, "taken", "There is already a folder with this name, and you cannot open it. Use another name or ask the owner.");
      await changeSettings((draft) => {
        const member = draft.members.find((m) => m.email === email);
        if (member?.access === "some") member.folders = [...(member.folders ?? []), folder.id];
      });
    }
    if (created) await noteFolderCreated(req, folder.name);
    return json({ folder });
  });
