import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { requireDownload } from "@/lib/download-rules";
import { requireVisibleFile } from "@/lib/folder-access";
import { json, respond } from "@/lib/http";
import { preparePlayable } from "@/lib/playable";

/** Asked repeatedly by the page while a copy is being made. */
export const POST = (req: NextRequest, ctx: RouteContext<"/api/playable/[id]">) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "viewer");
    const file = await requireVisibleFile(req, (await ctx.params).id);
    const small = req.nextUrl.searchParams.has("small");
    if (small) await requireDownload(req, file);
    return json(await preparePlayable(file, small));
  });
