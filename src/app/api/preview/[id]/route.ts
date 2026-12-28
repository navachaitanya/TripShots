import type { NextRequest } from "next/server";
import { requireMediaAccess } from "@/lib/access";
import { fetchThumbnail, requireFile } from "@/lib/drive";
import { respond } from "@/lib/http";

const WIDTHS = [480, 2048];

/** A smaller copy made by Drive. It also lets browsers without HEIC support show iPhone photos. */
export const GET = (req: NextRequest, ctx: RouteContext<"/api/preview/[id]">) =>
  respond(async () => {
    const { id } = await ctx.params;
    await requireMediaAccess(req, id);
    const file = await requireFile(id);
    const wanted = Number(req.nextUrl.searchParams.get("w"));
    const res = await fetchThumbnail(file, WIDTHS.includes(wanted) ? wanted : 480, req.signal);
    const type = res?.headers.get("content-type") ?? "";
    if (!res || !/^image\/(jpeg|png|webp|gif)/.test(type)) {
      return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    return new Response(res.body, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=604800" } });
  });
