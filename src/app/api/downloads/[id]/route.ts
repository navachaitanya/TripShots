import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/access";
import { closedFolders } from "@/lib/download-rules";
import { openPart } from "@/lib/downloads";
import { limitOf } from "@/lib/folder-access";
import { attachment, respond } from "@/lib/http";
import { counted } from "@/lib/live";
import { noteDownload } from "@/lib/social";
import { zip, zipSize } from "@/lib/zip";

/** Sends one ZIP file while it is being read from Drive. Nothing is stored on the server. */
export const GET = (req: NextRequest, ctx: RouteContext<"/api/downloads/[id]">) =>
  respond(async () => {
    await requireRole(req, "viewer");
    const { id } = await ctx.params;
    const { name, entries } = await openPart(id, Number(req.nextUrl.searchParams.get("part") ?? 1), await closedFolders(req), await limitOf(req));
    await noteDownload(req, entries.length, entries.length === 1 ? entries[0].path.split("/").pop()! : name, zipSize(entries));
    const stop = new AbortController();
    const pieces = zip(entries, AbortSignal.any([req.signal, stop.signal]));
    // Reads only as fast as the visitor downloads, so memory use stays small.
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await pieces.next();
          if (done) controller.close();
          else controller.enqueue(value);
        } catch (error) {
          if (!req.signal.aborted && !stop.signal.aborted) console.error("A download stopped:", (error as Error).message);
          controller.error(error);
        }
      },
      cancel() {
        stop.abort();
      },
    });
    return new Response(counted(req, body, { name, files: entries.length, size: zipSize(entries) }), {
      headers: {
        "Content-Type": "application/zip",
        "X-File-Size": String(zipSize(entries)),
        "Content-Disposition": attachment(name),
        "Cache-Control": "no-store",
      },
    });
  });
