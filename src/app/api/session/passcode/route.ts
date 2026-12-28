import type { NextRequest } from "next/server";
import { countTry, requireSameSite, signIn } from "@/lib/access";
import { DriveError } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { captchaActive, changeSettings, matchesPasscode, personWithCode, readSettings } from "@/lib/settings";

async function passesCaptcha(answer: unknown): Promise<boolean> {
  if (typeof answer !== "string" || !answer || answer.length > 2048) return false;
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!, response: answer }),
  });
  return (await res.json()).success === true;
}

export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    const settings = await readSettings();
    if (!settings.passcode.enabled) throw new DriveError(400, "bad_request", "The passcode is not in use.");
    const body = await req.json().catch(() => null);
    const passcode = String(body?.passcode ?? "").trim().slice(0, 200);
    if (!passcode) throw new DriveError(400, "bad_request", "Enter the passcode.");
    const wasRight = countTry(req, "passcode");
    if (captchaActive(settings) && !(await passesCaptcha(body?.captcha))) {
      throw new DriveError(400, "captcha", "The security check did not finish. Try again.");
    }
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
