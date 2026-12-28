import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { DriveError } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { cleanFolderName } from "@/lib/names";
import { changeSettings, codeHash, newCode, peopleView, type Settings } from "@/lib/settings";
import type { PasscodeRole } from "@/lib/types";

const MAX_PEOPLE = 200;
const bad = (message: string) => new DriveError(400, "bad_request", message);

async function begin(req: NextRequest) {
  requireSameSite(req);
  await requireRole(req, "admin");
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") throw bad("Invalid request.");
  return body;
}

function roleFrom(value: unknown): PasscodeRole {
  if (value !== "viewer" && value !== "uploader") throw bad("Invalid request.");
  return value;
}

function find(draft: Settings, id: unknown) {
  const person = draft.people.find((p) => p.id === id);
  if (!person) throw new DriveError(404, "not_found", "This person is not in the list any more.");
  return person;
}

/** Makes a passcode for one person. It is only in this answer, because just a hash of it is kept. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    const body = await begin(req);
    const name = cleanFolderName(body.name);
    const role = roleFrom(body.role);
    if (!name) throw bad("Enter a name first.");
    const code = newCode();
    const saved = await changeSettings((draft) => {
      if (draft.people.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw bad(`${name} already has a passcode. Make a new one in the list, or use another name.`);
      if (draft.people.length >= MAX_PEOPLE) throw bad(`At most ${MAX_PEOPLE} people can have their own passcode.`);
      draft.people.push({ id: randomBytes(6).toString("hex"), name, role, hash: codeHash(code), createdAt: new Date().toISOString(), lastSignIn: null });
    });
    return json({ people: peopleView(saved), code });
  });

/** Changes what a person may do, or replaces the passcode, which signs the person out. */
export const PATCH = (req: NextRequest) =>
  respond(async () => {
    const body = await begin(req);
    const code = body.renew === true ? newCode() : null;
    const saved = await changeSettings((draft) => {
      const person = find(draft, body.id);
      if ("role" in body) person.role = roleFrom(body.role);
      if (code) person.hash = codeHash(code);
    });
    return json({ people: peopleView(saved), code });
  });

export const DELETE = (req: NextRequest) =>
  respond(async () => {
    const body = await begin(req);
    const saved = await changeSettings((draft) => {
      draft.people = draft.people.filter((p) => p.id !== body.id);
    });
    return json({ people: peopleView(saved) });
  });
