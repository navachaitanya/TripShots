import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { DriveError } from "@/lib/drive";
import { cleanFolders } from "@/lib/folder-access";
import { json, respond } from "@/lib/http";
import { cleanFolderName } from "@/lib/names";
import { changeSettings, readSettings } from "@/lib/settings";

const ROLES = ["pending", "viewer", "uploader", "admin", "blocked"];
const ACCESS = ["all", "some", "none"];

async function begin(req: NextRequest) {
  requireSameSite(req);
  const { superadmin } = await requireRole(req, "admin");
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new DriveError(400, "bad_request", "Enter a full email address.");
  // Admins manage everyone else. Who is an admin is up to the superadmin.
  const isAdmin = (await readSettings()).members.some((m) => m.email === email && m.role === "admin");
  if (!superadmin && (isAdmin || body.role === "admin")) throw new DriveError(403, "forbidden", "Only the superadmin can add, change or remove admins.");
  // Left out: the link to a folder stays as it is. null removes it.
  const folder: string | null | undefined = body.folder === undefined ? undefined : cleanFolderName(body.folder) || null;
  if (body.access !== undefined && !ACCESS.includes(body.access)) throw new DriveError(400, "bad_request", "Invalid request.");
  const folders = body.folders === undefined ? undefined : await cleanFolders(body.folders);
  return { email, role: body.role, more: { ...(folder !== undefined && { folder }), ...(body.access && { access: body.access }), ...(folders && { folders }) } };
}

/** Adds a person, or changes what they may do and which folders they see. What is left out stays as it is. */
export const PUT = (req: NextRequest) =>
  respond(async () => {
    const { email, role, more } = await begin(req);
    if (!ROLES.includes(role)) throw new DriveError(400, "bad_request", "Invalid request.");
    const { members } = await changeSettings((draft) => {
      const member = draft.members.find((m) => m.email === email);
      if (member) Object.assign(member, { role, ...more });
      else draft.members.push({ email, name: "", role, lastSignIn: null, ...more });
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
