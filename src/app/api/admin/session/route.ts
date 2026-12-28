import type { NextRequest } from "next/server";
import { adminReady, checkSuperadmin, countTry, requireSameSite, signIn } from "@/lib/access";
import { requireCaptcha } from "@/lib/captcha";
import { DriveError } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { readSettings } from "@/lib/settings";

export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    if (!adminReady()) throw new DriveError(503, "not_configured", "The admin sign-in is not set up. ADMIN_USERNAME and ADMIN_PASSWORD (at least 12 characters) have to be in .env.local on the server.");
    const body = await req.json().catch(() => null);
    const wasRight = countTry(req, "admin");
    await requireCaptcha(await readSettings(), body?.captcha);
    const version = checkSuperadmin(String(body?.username ?? ""), String(body?.password ?? ""));
    if (!version) throw new DriveError(403, "wrong", "The username or password is wrong.");
    wasRight();
    const res = json({ ok: true });
    res.headers.append("Set-Cookie", await signIn(req, "owner", { version }));
    return res;
  });
