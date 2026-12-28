import type { NextRequest } from "next/server";
import { requireMediaAccess } from "@/lib/access";
import { fetchContent, requireFile, toDriveError } from "@/lib/drive";
import { respond } from "@/lib/http";

/** Streams the original file. Supports ranges, which video seeking and iOS playback need. */
export const GET = (req: NextRequest, ctx: RouteContext<"/api/media/[id]">) =>
  respond(async () => {
    const { id } = await ctx.params;
    await requireMediaAccess(req, id);
    const file = await requireFile(id);
    const download = req.nextUrl.searchParams.has("download");
    const res = await fetchContent(file.id, req.headers.get("range"), req.signal);
    if (!res.ok && res.status !== 416) throw await toDriveError(res);

    const headers = new Headers({
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
      // Browsers refuse the QuickTime label, although most can play what is inside.
      "Content-Type": !download && file.mimeType === "video/quicktime" ? "video/mp4" : file.mimeType,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
    });
    for (const name of ["content-length", "content-range"]) {
      const value = res.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(res.body, { status: res.status, headers });
  });
