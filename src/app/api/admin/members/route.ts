import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { DriveError } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { changeSettings, readSettings } from "@/lib/settings";

const ROLES = ["pending", "viewer", "uploader", "admin", "blocked"];

async function begin(req: NextRequest) {
  requireSameSite(req);
  const { superadmin } = await requireRole(req, "admin");
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new DriveError(400, "bad_request", "Enter a full email address.");
  // Admins manage everyone else. Who is an admin is up to the superadmin.
  const isAdmin = (await readSettings()).members.some((m) => m.email === email && m.role === "admin");
  if (!superadmin && (isAdmin || body.role === "admin")) throw new DriveError(403, "forbidden", "Only the superadmin can add, change or remove admins.");
  return { email, role: body.role };
}

/** Adds a person, or changes what they may do. */
export const PUT = (req: NextRequest) =>
  respond(async () => {
    const { email, role } = await begin(req);
    if (!ROLES.includes(role)) throw new DriveError(400, "bad_request", "Invalid request.");
    const { members } = await changeSettings((draft) => {
      const member = draft.members.find((m) => m.email === email);
      if (member) member.role = role;
      else draft.members.push({ email, name: "", role, lastSignIn: null });
    });
    return json({ members });
  });

export const DELETE = (req: NextRequest) =>
  respond(async () => {
    const { email } = await begin(req);
    const { members } = await changeSettings((draft) => {
      draft.members = draft.members.filter((m) => m.email !== email);
    });
    return json({ members });
  });
