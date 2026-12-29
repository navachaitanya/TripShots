import type { NextRequest } from "next/server";
import { requireDownload } from "@/lib/download-rules";
import { fetchThumbnail } from "@/lib/drive";
import { requireMedia } from "@/lib/folder-access";
import { respond } from "@/lib/http";
import { noteDownload } from "@/lib/social";

const WIDTHS = [480, 800, 1280, 2048];

/** A smaller copy made by Drive. It also lets browsers without HEIC support show iPhone photos. */
export const GET = (req: NextRequest, ctx: RouteContext<"/api/preview/[id]">) =>
  respond(async () => {
    const { id } = await ctx.params;
    const file = await requireMedia(req, id);
    const share = req.nextUrl.searchParams.has("share");
    if (share) await requireDownload(req, file);
    const wanted = Number(req.nextUrl.searchParams.get("w"));
    const res = await fetchThumbnail(file, WIDTHS.includes(wanted) ? wanted : 480, req.signal);
    const type = res?.headers.get("content-type") ?? "";
    if (!res || !/^image\/(jpeg|png|webp|gif)/.test(type)) {
      return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    if (share) await noteDownload(req, 1, file.name, Number(res.headers.get("content-length")) || 0);
    return new Response(res.body, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=604800" } });
  });
