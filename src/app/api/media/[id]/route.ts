import type { NextRequest } from "next/server";
import { requireMediaAccess } from "@/lib/access";
import { requireDownload } from "@/lib/download-rules";
import { fetchContent, requireFile, toDriveError } from "@/lib/drive";
import { attachment, respond } from "@/lib/http";
import { counted } from "@/lib/live";
import { noteDownload } from "@/lib/social";

/** Streams the original file. Supports ranges, which video seeking and iOS playback need. */
export const GET = (req: NextRequest, ctx: RouteContext<"/api/media/[id]">) =>
  respond(async () => {
    const { id } = await ctx.params;
    await requireMediaAccess(req, id);
    const file = await requireFile(id);
    const download = req.nextUrl.searchParams.has("download");
    // Photos are shown as previews, so their originals are only for downloading. Videos need the original to play.
    if (download || file.mimeType.startsWith("image/")) await requireDownload(req, file);
    const res = await fetchContent(file.id, req.headers.get("range"), req.signal);
    if (!res.ok && res.status !== 416) throw await toDriveError(res);
    // A continued download asks for the rest of the file, which is not another download.
    if (download && res.ok && /^(bytes=0-)?$/.test(req.headers.get("range") ?? "")) await noteDownload(req, 1, file.name, Number(file.size ?? 0));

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
    // The server's own video converter reads files here too, which nobody is watching.
    const body = res.body && !req.headers.get("user-agent")?.startsWith("Lavf")
      ? counted(req, res.body, download && res.ok ? { name: file.name, files: 1, size: Number(size ?? file.size ?? 0) } : null)
      : res.body;
    return new Response(body, { status: res.status, headers });
  });
