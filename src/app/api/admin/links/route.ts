import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { json, respond } from "@/lib/http";
import { listVisitors, removeLink } from "@/lib/social";

export const DELETE = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "admin");
    const body = await req.json().catch(() => null);
    await removeLink(String(body?.id ?? ""));
    return json(await listVisitors(req));
  });
