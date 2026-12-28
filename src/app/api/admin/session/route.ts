import type { NextRequest } from "next/server";
import { adminReady, checkAdminPassword, countTry, requireSameSite, signIn } from "@/lib/access";
import { DriveError } from "@/lib/drive";
import { json, respond } from "@/lib/http";

export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    if (!adminReady()) throw new DriveError(503, "not_configured", "No admin password is set on the server. ADMIN_PASSWORD needs at least 12 characters.");
    const body = await req.json().catch(() => null);
    const wasRight = countTry(req, "admin");
    const owner = checkAdminPassword(String(body?.password ?? ""));
    if (!owner) throw new DriveError(403, "wrong", "That is not the right password.");
    wasRight();
    const res = json({ ok: true });
    res.headers.append("Set-Cookie", signIn(req, "owner", owner));
    return res;
  });
