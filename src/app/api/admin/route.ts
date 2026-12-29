import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { requireRole, requireSameSite } from "@/lib/access";
import { checkCaptcha } from "@/lib/captcha";
import { DriveError } from "@/lib/drive";
import { redirectUri } from "@/lib/google-sign-in";
import { json, respond } from "@/lib/http";
import { changeSettings, hashPasscode, peopleView, readSettings, ready, type Settings } from "@/lib/settings";
import type { AdminView } from "@/lib/types";

const view = (s: Settings): AdminView => ({
  uploads: s.uploads,
  passcode: { enabled: s.passcode.enabled, isSet: Boolean(s.passcode.hash), role: s.passcode.role },
  captcha: { enabled: s.captcha.enabled, ready: ready.captcha(), siteKey: process.env.TURNSTILE_SITE_KEY || null },
  google: { enabled: s.google.enabled, ready: ready.google(), keys: Boolean(process.env.GOOGLE_WEB_CLIENT_ID && process.env.GOOGLE_WEB_CLIENT_SECRET), newAccounts: s.google.newAccounts, redirectUri: process.env.SITE_URL ? redirectUri() : null },
  members: s.members,
  people: peopleView(s),
});

export const GET = (req: NextRequest) =>
  respond(async () => {
    await requireRole(req, "admin");
    return json(view(await readSettings()));
  });

/** Changes only the settings that are sent. */
export const PATCH = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "admin");
    const body = await req.json().catch(() => null);
    const bad = (message: string) => new DriveError(400, "bad_request", message);
    if (!body || typeof body !== "object") throw bad("Invalid request.");
    const flag = (value: unknown) => {
      if (typeof value !== "boolean") throw bad("Invalid request.");
      return value;
    };

    // It also guards the admin sign-in, so it only goes on after it worked once with these keys.
    if (body.captcha === true && ready.captcha() && !(await readSettings()).captcha.enabled) await checkCaptcha(body.captchaAnswer);

    const saved = await changeSettings(async (draft) => {
      if ("uploads" in body) draft.uploads = flag(body.uploads);
      if (body.newPasscode === null) {
        draft.passcode.hash = null;
        draft.passcode.version = randomBytes(8).toString("hex");
      } else if ("newPasscode" in body) {
        const passcode = String(body.newPasscode).trim();
        if (passcode.length < 8 || passcode.length > 200) throw bad("Use at least 8 characters, for example three words.");
        draft.passcode.hash = await hashPasscode(passcode);
        draft.passcode.version = randomBytes(8).toString("hex");
      }
      if ("passcodeRole" in body) {
        if (!["viewer", "uploader"].includes(body.passcodeRole)) throw bad("Invalid request.");
        draft.passcode.role = body.passcodeRole;
      }
      if ("passcode" in body) {
        if (flag(body.passcode) && !draft.passcode.hash && !draft.people.length) throw bad("Set a passcode first.");
        draft.passcode.enabled = body.passcode;
      }
      if ("captcha" in body) {
        if (flag(body.captcha) && !ready.captcha()) throw bad("The Turnstile keys are not set on the server.");
        draft.captcha.enabled = body.captcha;
      }
      if ("newAccounts" in body) {
        if (!["pending", "viewer", "uploader"].includes(body.newAccounts)) throw bad("Invalid request.");
        draft.google.newAccounts = body.newAccounts;
      }
      if ("google" in body) {
        if (flag(body.google) && !ready.google()) throw bad("The Google sign-in keys are not set on the server.");
        draft.google.enabled = body.google;
      }
    });
    return json(view(saved));
  });
