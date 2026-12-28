import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/access";
import { json, respond } from "@/lib/http";
import { listVisitors } from "@/lib/social";

export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "admin");
    return json(await listVisitors(req));
  });
