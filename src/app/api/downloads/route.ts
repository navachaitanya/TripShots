import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { closedFolders } from "@/lib/download-rules";
import { MAX_SELECTED, planDownload } from "@/lib/downloads";
import { DriveError } from "@/lib/drive";
import { limitOf } from "@/lib/folder-access";
import { json, respond } from "@/lib/http";

/** Prepares ZIP files of a whole folder, or of the files in `ids`. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "viewer");
    const body = await req.json().catch(() => null);
    const ids = body?.ids ?? null;
    if (!body || (ids !== null && !(Array.isArray(ids) && ids.length && ids.every((id) => typeof id === "string")))) {
      throw new DriveError(400, "bad_request", "Invalid request.");
    }
    if (ids?.length > MAX_SELECTED) throw new DriveError(400, "too_many", `Select at most ${MAX_SELECTED} files, or download the whole folder.`);
    return json(await planDownload(String(body.folderId ?? ""), ids, await closedFolders(req), await limitOf(req)));
  });
