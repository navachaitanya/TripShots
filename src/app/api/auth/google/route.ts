import { createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { cookie, requireSameSite } from "@/lib/access";
import { requireCaptcha } from "@/lib/captcha";
import { DriveError } from "@/lib/drive";
import { ATTEMPT_COOKIE, AUTH_PAGE, redirectUri, type Attempt } from "@/lib/google-sign-in";
import { json, respond } from "@/lib/http";
import { seal } from "@/lib/seal";
import { readSettings, ready } from "@/lib/settings";

/** Starts a sign-in and returns the address at Google to go to. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    const settings = await readSettings();
    if (!settings.google.enabled || !ready.google()) throw new DriveError(404, "not_found", "Google sign-in is not in use.");
    await requireCaptcha(settings, (await req.json().catch(() => null))?.captcha);
    const random = () => randomBytes(32).toString("base64url");
    const attempt: Attempt = { state: random(), nonce: random(), verifier: random() };
    const query = new URLSearchParams({
      client_id: process.env.GOOGLE_WEB_CLIENT_ID!,
      redirect_uri: redirectUri(),
      response_type: "code",
      scope: "openid email profile",
      state: attempt.state,
      nonce: attempt.nonce,
      code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"),
      code_challenge_method: "S256",
      prompt: "select_account",
    });
    const res = json({ url: `${AUTH_PAGE}?${query}` });
    res.headers.append("Set-Cookie", cookie(req, ATTEMPT_COOKIE, seal("attempt", attempt, 600), 600));
    return res;
  });
