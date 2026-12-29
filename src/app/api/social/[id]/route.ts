import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { DriveError } from "@/lib/drive";
import { requireVisibleFile } from "@/lib/folder-access";
import { json, respond } from "@/lib/http";
import { changeSocial, peopleOf } from "@/lib/social";
import { REACTIONS } from "@/lib/types";

/** Who opened this file and who reacted. */
export const GET = (req: NextRequest, ctx: RouteContext<"/api/social/[id]">) =>
  respond(async () => {
    await requireRole(req, "viewer");
    const file = await requireVisibleFile(req, (await ctx.params).id);
    return json(await peopleOf(req, file.id));
  });

/** Counts a view, or sets or removes a reaction. */
export const POST = (req: NextRequest, ctx: RouteContext<"/api/social/[id]">) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "viewer");
    const file = await requireVisibleFile(req, (await ctx.params).id);
    const body = await req.json().catch(() => null);
    if (body?.view === true) return json(await changeSocial(req, file, { view: true }));
    if (body?.reaction !== null && !REACTIONS.includes(body?.reaction)) throw new DriveError(400, "bad_request", "Invalid request.");
    return json(await changeSocial(req, file, { reaction: body.reaction }));
  });
