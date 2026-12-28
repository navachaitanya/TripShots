import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { requireFile } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { preparePlayable } from "@/lib/playable";

/** Asked repeatedly by the page while a copy is being made. */
export const POST = (req: NextRequest, ctx: RouteContext<"/api/playable/[id]">) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "viewer");
    return json(await preparePlayable(await requireFile((await ctx.params).id), req.nextUrl.searchParams.has("small")));
  });
