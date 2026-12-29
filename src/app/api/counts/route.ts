import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/access";
import { listStoredFiles } from "@/lib/drive";
import { foldersIn, limitOf, visibleTrips } from "@/lib/folder-access";
import { json, respond } from "@/lib/http";
import type { Counts } from "@/lib/types";

/** The number of photos and videos directly in each folder. */
export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "viewer");
    const counts: Counts = {};
    const [{ trips, files }, limit] = await Promise.all([listStoredFiles(false), limitOf(req)]);
    const visible = limit && new Set(visibleTrips(trips, limit).flatMap((trip) => foldersIn({ trip, person: null }, limit)));
    for (const { folderId, video } of files) {
      if (visible && !visible.has(folderId)) continue;
      const folder = (counts[folderId] ??= { photos: 0, videos: 0 });
      folder[video ? "videos" : "photos"]++;
    }
    return json({ counts });
  });
