import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/access";
import { json, respond } from "@/lib/http";
import { liveView } from "@/lib/live";

/** What is being uploaded, watched and downloaded right now. */
export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "admin");
    return json(await liveView());
  });
