import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import type { NextRequest } from "next/server";
import { requireMediaAccess } from "@/lib/access";
import { requireDownload } from "@/lib/download-rules";
import { DriveError, requireFile } from "@/lib/drive";
import { respond } from "@/lib/http";
import { noteDownload } from "@/lib/social";
import { markWatched, playablePath } from "@/lib/playable";

/** Sends the playable copy. Supports ranges, which seeking and iPhones need. */
export const GET = (req: NextRequest, ctx: RouteContext<"/api/playable/[id]/file">) =>
  respond(async () => {
    const { id } = await ctx.params;
    await requireMediaAccess(req, id);
    const original = await requireFile(id);
    const { id: checked, name } = original;
    const small = req.nextUrl.searchParams.has("small");
    const share = req.nextUrl.searchParams.has("share");
    // The small copy exists only for sharing.
    if (small || share) await requireDownload(req, original);
    const file = await open(playablePath(checked, small)).catch(() => {
      throw new DriveError(404, "not_found", "This copy does not exist yet.");
    });
    const { size } = await file.stat();
    const headers = new Headers({ "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "Content-Type": "video/mp4" });
    const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
    let start = 0, end = size - 1;
    if (range && (range[1] || range[2])) {
      start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
      if (start > end) {
        await file.close();
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      }
      headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    }
    headers.set("X-File-Size", String(end - start + 1));
    if (start === 0) markWatched(checked, small);
    if (share) await noteDownload(req, 1, name, size);
    const stream = file.createReadStream({ start, end });
    req.signal.addEventListener("abort", () => stream.destroy(), { once: true });
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status: range ? 206 : 200, headers });
  });
