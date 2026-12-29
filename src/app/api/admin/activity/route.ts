import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/access";
import { DriveError } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { activityOf } from "@/lib/social";

/** What one browser did, or everyone who opened a shared link. */
export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "admin");
    const query = req.nextUrl.searchParams;
    const visitor = query.get("visitor"), link = query.get("link");
    if (!/^[\w-]{8,64}$/.test(visitor ?? link ?? "")) throw new DriveError(400, "bad_request", "Invalid request.");
    return json(await activityOf(visitor ? { visitor } : { link: link! }));
  });
