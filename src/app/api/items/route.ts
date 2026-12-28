import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/access";
import { listItems } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { socialOf, visitorId } from "@/lib/social";

export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "viewer");
    const query = req.nextUrl.searchParams;
    const page = await listItems(query.get("folder") ?? "", query.get("page"));
    const social = await socialOf(page.items.map((i) => i.id), visitorId(req));
    return json({ ...page, items: page.items.map((item, i) => ({ ...item, social: social[i] })) });
  });
