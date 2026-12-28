import type { NextRequest } from "next/server";
import { requireMediaAccess } from "@/lib/access";
import { fetchContent, requireFile, toDriveError } from "@/lib/drive";
import { attachment, respond } from "@/lib/http";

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
      "Content-Disposition": attachment(file.name, download ? "attachment" : "inline"),
    });
    const range = res.headers.get("content-range");
    if (range) headers.set("Content-Range", range);
    const size = res.headers.get("content-length");
    // See src/instrumentation.ts. The size is only right when nothing was unpacked on the way.
    if (size && !res.headers.has("content-encoding")) headers.set("X-File-Size", size);
    return new Response(res.body, { status: res.status, headers });
  });
