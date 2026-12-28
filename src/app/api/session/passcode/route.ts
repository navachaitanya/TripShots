import type { NextRequest } from "next/server";
import { countTry, requireSameSite, signIn } from "@/lib/access";
import { requireCaptcha } from "@/lib/captcha";
import { DriveError } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { changeSettings, matchesPasscode, personWithCode, readSettings } from "@/lib/settings";

export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    const settings = await readSettings();
    if (!settings.passcode.enabled) throw new DriveError(400, "bad_request", "The passcode is not in use.");
    const body = await req.json().catch(() => null);
    const passcode = String(body?.passcode ?? "").trim().slice(0, 200);
    if (!passcode) throw new DriveError(400, "bad_request", "Enter the passcode.");
    const wasRight = countTry(req, "passcode");
    await requireCaptcha(settings, body?.captcha);
    const person = personWithCode(settings, passcode);
    if (!person && !(await matchesPasscode(passcode, settings.passcode.hash))) throw new DriveError(403, "wrong", "That is not the right passcode.");
    wasRight();
    const res = json({ ok: true });
    if (person) {
      await changeSettings((draft) => {
        const found = draft.people.find((p) => p.id === person.id);
        if (found) found.lastSignIn = new Date().toISOString();
      });
    }
    res.headers.append("Set-Cookie", await signIn(req, "guest", person ? { version: person.hash, name: person.name, personId: person.id } : { version: settings.passcode.version }));
    return res;
  });
