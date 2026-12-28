import type { NextRequest } from "next/server";
import { getSession, requireSameSite, signOut } from "@/lib/access";
import { json, respond } from "@/lib/http";
import { newVisitorCookie } from "@/lib/social";

export const GET = (req: NextRequest) => respond(async () => {
  const res = json(await getSession(req));
  const visitor = newVisitorCookie(req);
  if (visitor) res.headers.append("Set-Cookie", visitor);
  return res;
});

/** Signs out of everything on this device. */
export const DELETE = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    const res = json({ ok: true });
    for (const value of await signOut(req)) res.headers.append("Set-Cookie", value);
    return res;
  });
