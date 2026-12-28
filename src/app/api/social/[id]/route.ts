import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { DriveError, requireFile } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { changeSocial } from "@/lib/social";
import { REACTIONS } from "@/lib/types";

/** Counts a view, or sets or removes a reaction. */
export const POST = (req: NextRequest, ctx: RouteContext<"/api/social/[id]">) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "viewer");
    const file = await requireFile((await ctx.params).id);
    const body = await req.json().catch(() => null);
    if (body?.view === true) return json(await changeSocial(req, file.id, { view: true }));
    if (body?.reaction !== null && !REACTIONS.includes(body?.reaction)) throw new DriveError(400, "bad_request", "Invalid request.");
    return json(await changeSocial(req, file.id, { reaction: body.reaction }));
  });
