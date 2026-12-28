import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { requirePlace } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { reportActivity } from "@/lib/social";

/** Open pages report what they are doing, so the owner can see who is viewing or uploading. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    const session = await requireRole(req, "viewer");
    const body = await req.json().catch(() => null);
    const folder = body?.folderId ? await requirePlace(String(body.folderId)).catch(() => null) : null;
    const left = Math.min(100_000, Math.max(0, Math.trunc(Number(body?.left)) || 0));
    await reportActivity(req, {
      account: session.name,
      folder: folder?.person?.name ?? null,
      link: typeof body?.link === "string" ? body.link : null,
      view: body?.view === "upload" ? "upload" : "gallery",
      left,
    });
    return json({ ok: true });
  });
