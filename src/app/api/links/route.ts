import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { json, respond } from "@/lib/http";
import { cleanFolderName } from "@/lib/names";
import { addLink } from "@/lib/social";

/** Remembers who a shared link is for. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "viewer");
    const body = await req.json().catch(() => null);
    await addLink(req, body?.id, cleanFolderName(body?.name));
    return json({ ok: true });
  });
