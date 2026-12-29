import type { NextRequest } from "next/server";
import { cookie, signIn } from "@/lib/access";
import { ATTEMPT_COOKIE, redirectUri, TOKEN_URL, type Attempt } from "@/lib/google-sign-in";
import { cleanFolderName } from "@/lib/names";
import { unseal } from "@/lib/seal";
import { changeSettings, readSettings, ready } from "@/lib/settings";

const MAX_MEMBERS = 500;

async function finish(req: NextRequest): Promise<string> {
  const query = req.nextUrl.searchParams;
  const attempt = unseal<Attempt>("attempt", req.cookies.get(ATTEMPT_COOKIE)?.value);
  if (!attempt || query.get("state") !== attempt.state || !query.get("code")) throw new Error("the sign-in was cancelled or has expired");
  if (!(await readSettings()).google.enabled || !ready.google()) throw new Error("Google sign-in is off");

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_WEB_CLIENT_ID!,
      client_secret: process.env.GOOGLE_WEB_CLIENT_SECRET!,
      code: query.get("code")!,
      code_verifier: attempt.verifier,
      grant_type: "authorization_code",
      redirect_uri: redirectUri(),
    }),
  });
  const token = await res.json();
  if (!res.ok) throw new Error(`Google answered ${res.status} ${token.error ?? ""}`);
  // The token comes straight from Google over HTTPS, so its contents can be trusted after these checks.
  const claims = JSON.parse(Buffer.from(String(token.id_token).split(".")[1], "base64url").toString("utf8"));
  const valid =
    ["https://accounts.google.com", "accounts.google.com"].includes(claims.iss) &&
    claims.aud === process.env.GOOGLE_WEB_CLIENT_ID && claims.nonce === attempt.nonce &&
    claims.exp * 1000 > Date.now() && claims.email_verified === true && typeof claims.email === "string";
  if (!valid) throw new Error("the answer from Google did not match this sign-in");

  const email = claims.email.toLowerCase();
  const name = cleanFolderName(claims.name) || email.split("@")[0];
  let folder: string | null = null;
  await changeSettings((draft) => {
    const member = draft.members.find((m) => m.email === email);
    folder = member?.folder ?? null;
    if (member) Object.assign(member, { name, lastSignIn: new Date().toISOString() });
    else if (draft.members.length < MAX_MEMBERS) draft.members.push({ email, name, role: draft.google.newAccounts, lastSignIn: new Date().toISOString() });
    else throw new Error("the list of people is full");
  });
  return signIn(req, "google", { email, name: folder ?? name });
}

/** Google sends the visitor back here. */
export async function GET(req: NextRequest) {
  const headers = new Headers({ "Cache-Control": "no-store", Location: "/TripShots/?view=gallery" });
  headers.append("Set-Cookie", cookie(req, ATTEMPT_COOKIE, "", 0));
  try {
    headers.append("Set-Cookie", await finish(req));
  } catch (error) {
    console.error("Google sign-in failed:", (error as Error).message);
    headers.set("Location", "/TripShots/?signin=failed");
  }
  return new Response(null, { status: 302, headers });
}
