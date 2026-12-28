import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/access";
import { openPart } from "@/lib/downloads";
import { attachment, respond } from "@/lib/http";
import { noteDownload } from "@/lib/social";
import { zip, zipSize } from "@/lib/zip";

/** Sends one ZIP file while it is being read from Drive. Nothing is stored on the server. */
export const GET = (req: NextRequest, ctx: RouteContext<"/api/downloads/[id]">) =>
  respond(async () => {
    await requireRole(req, "viewer");
    const { id } = await ctx.params;
    const { name, entries } = openPart(id, Number(req.nextUrl.searchParams.get("part") ?? 1));
    await noteDownload(req, entries.length);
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
    return new Response(body, {
      headers: {
        "Content-Type": "application/zip",
        "X-File-Size": String(zipSize(entries)),
        "Content-Disposition": attachment(name),
        "Cache-Control": "no-store",
      },
    });
  });
