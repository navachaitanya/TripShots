import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/access";
import { listItems, listSorted } from "@/lib/drive";
import { foldersIn, limitOf, requireVisiblePlace } from "@/lib/folder-access";
import { json, respond } from "@/lib/http";
import { DEFAULT_SORT, readSort } from "@/lib/sort";
import { socialOf, visitorId } from "@/lib/social";

export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "viewer");
    const query = req.nextUrl.searchParams;
    const sort = readSort(query.get("sort"));
    const zone = Math.max(-900, Math.min(900, Math.trunc(Number(query.get("zone"))) || 0));
    const folders = foldersIn(await requireVisiblePlace(req, query.get("folder") ?? ""), await limitOf(req));
    const page = sort.by === DEFAULT_SORT.by && sort.dir === DEFAULT_SORT.dir
      ? await listItems(folders, query.get("page"))
      : await listSorted(folders, sort, query.get("page"), zone);
    const social = await socialOf(page.items.map((i) => i.id), visitorId(req));
    return json({ ...page, items: page.items.map((item, i) => ({ ...item, social: social[i] })) });
  });
