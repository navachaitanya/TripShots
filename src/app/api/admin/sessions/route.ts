import type { NextRequest } from "next/server";
import { allowedIn, currentIds, requireRole, requireSameSite } from "@/lib/access";
import { DriveError } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { currentSessions, endSession, findSession } from "@/lib/sessions";
import { readSettings } from "@/lib/settings";
import type { SignedIn } from "@/lib/types";

/** Everyone who is signed in, latest activity first. */
async function list(req: NextRequest): Promise<{ sessions: SignedIn[] }> {
  const settings = await readSettings();
  const own = currentIds(req);
  const sessions = (await currentSessions())
    .filter((s) => allowedIn(s, settings))
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
    .map(({ id, kind, email, name, folder, device, signedInAt, lastSeenAt }) => ({ id, kind, email, name, folder, device, signedInAt, lastSeenAt, own: own.includes(id) }));
  return { sessions };
}

export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "admin");
    return json(await list(req));
  });

/** Signs one device out. */
export const DELETE = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    const { superadmin } = await requireRole(req, "admin");
    const body = await req.json().catch(() => null);
    const found = await findSession(String(body?.id ?? ""));
    if (found?.kind === "owner" && !superadmin) throw new DriveError(403, "forbidden", "Only the superadmin can do this.");
    if (found) {
      await endSession(found.id).catch((error) => {
        console.error("The sign-out cannot be saved:", error);
        throw new DriveError(500, "settings", "The device is signed out for now, but this could not be saved. Check the server log.");
      });
    }
    return json(await list(req));
  });
