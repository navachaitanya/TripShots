import { createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { cookie } from "@/lib/access";
import { DriveError } from "@/lib/drive";
import { ATTEMPT_COOKIE, AUTH_PAGE, redirectUri, type Attempt } from "@/lib/google-sign-in";
import { respond } from "@/lib/http";
import { seal } from "@/lib/seal";
import { readSettings, ready } from "@/lib/settings";

/** Sends the visitor to Google. */
export const GET = (req: NextRequest) =>
  respond(async () => {
    if (!(await readSettings()).google.enabled || !ready.google()) throw new DriveError(404, "not_found", "Google sign-in is not in use.");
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
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${AUTH_PAGE}?${query}`,
        "Cache-Control": "no-store",
        "Set-Cookie": cookie(req, ATTEMPT_COOKIE, seal("attempt", attempt, 600), 600),
      },
    });
  });
