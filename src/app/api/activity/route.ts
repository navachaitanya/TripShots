import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { requireVisibleFile, requireVisiblePlace } from "@/lib/folder-access";
import { json, respond } from "@/lib/http";
import { reportActivity } from "@/lib/social";

/** Open pages report what they are doing, so the owner can see who is viewing or uploading. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    const session = await requireRole(req, "viewer");
    const body = await req.json().catch(() => null);
    const folder = body?.folderId ? await requireVisiblePlace(req, String(body.folderId)).catch(() => null) : null;
    const number = (value: unknown, max: number) => Math.min(max, Math.max(0, Math.trunc(Number(value)) || 0));
    const left = number(body?.left, 100_000);
    const open = typeof body?.item === "string" ? await requireVisibleFile(req, body.item).catch(() => null) : null;
    await reportActivity(req, {
      account: session.name,
      folder: folder?.person?.name ?? null,
      link: typeof body?.link === "string" ? body.link : null,
      view: body?.view === "upload" ? "upload" : "gallery",
      left,
      total: Math.max(left, number(body?.total, 100_000)),
      failed: number(body?.failed, 100_000),
      bytesLeft: number(body?.bytesLeft, 1e15),
      item: open && { name: open.name, kind: open.mimeType.startsWith("video/") ? "video" : "photo" },
      playing: body?.playing === true,
    });
    return json({ ok: true });
  });
