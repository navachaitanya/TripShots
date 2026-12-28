import type { NextRequest } from "next/server";
import { listItems } from "@/lib/drive";
import { json, respond } from "@/lib/http";

export const GET = (req: NextRequest) =>
  respond(async () => {
    const query = req.nextUrl.searchParams;
    return json(await listItems(query.get("folder") ?? "", query.get("page")));
  });
