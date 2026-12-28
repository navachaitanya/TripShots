import "server-only";
import { createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { DriveError } from "./drive";
import { DATA_DIR, writeData } from "./store";
import type { AdminView, MemberRole, NewAccountRole, PasscodeRole } from "./types";

/** `folder` is the name of the folders this person uploads to, once an admin has linked it. */
export type Member = { email: string; name: string; role: MemberRole; lastSignIn: string | null; folder?: string | null };

/** Someone with a passcode of their own. A new passcode changes the hash, which ends the old logins. */
export type PasscodePerson = { id: string; name: string; role: PasscodeRole; hash: string; createdAt: string; lastSignIn: string | null };

export type Settings = {
  /** When false, only admins can upload. */
  uploads: boolean;
  /** Trips and folders whose files can only be viewed */
  noDownloads: string[];
  /** `version` changes with every new passcode, which signs out everyone who used the old one. */
  passcode: { enabled: boolean; hash: string | null; version: string; role: PasscodeRole };
  captcha: { enabled: boolean };
  google: { enabled: boolean; newAccounts: NewAccountRole };
  members: Member[];
  people: PasscodePerson[];
};

// Everything starts switched off, so the site is open until the owner decides otherwise.
const DEFAULTS: Settings = {
  uploads: true,
  noDownloads: [],
  passcode: { enabled: false, hash: null, version: "", role: "uploader" },
  captcha: { enabled: false },
  google: { enabled: false, newAccounts: "pending" },
  members: [],
  people: [],
};

const FILE = join(DATA_DIR, "settings.json");

// Routes can be bundled separately, so what they must share lives on globalThis.
const shared = globalThis as typeof globalThis & {
  tripshotsSettings?: { modified: number; value: Settings };
  tripshotsWrites?: Promise<unknown>;
};

export async function readSettings(): Promise<Settings> {
  try {
    const { mtimeMs } = await stat(FILE);
    if (shared.tripshotsSettings?.modified !== mtimeMs) {
      const saved = JSON.parse(await readFile(FILE, "utf8"));
      shared.tripshotsSettings = { modified: mtimeMs, value: { ...DEFAULTS, ...saved } };
    }
    return shared.tripshotsSettings.value;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return DEFAULTS;
    // A damaged file must not open a protected site.
    console.error("The settings file cannot be read:", error);
    throw new DriveError(503, "settings", "The site settings cannot be read. The owner needs to check the server.");
  }
}

/** Applies changes one after another, and replaces the file in one step. */
export function changeSettings(change: (draft: Settings) => void | Promise<void>): Promise<Settings> {
  const result = (shared.tripshotsWrites ?? Promise.resolve()).then(async () => {
    const draft = structuredClone(await readSettings());
    await change(draft);
    try {
      await writeData("settings.json", JSON.stringify(draft, null, 2));
    } catch (error) {
      console.error("The settings file cannot be written:", error);
      throw new DriveError(500, "settings", "The change could not be saved, so nothing has changed. Check the server log.");
    }
    shared.tripshotsSettings = undefined;
    return draft;
  });
  shared.tripshotsWrites = result.catch(() => {});
  return result;
}

const derive = (passcode: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => scrypt(passcode.normalize("NFKC"), salt, 32, (error, key) => (error ? reject(error) : resolve(key))));

export async function hashPasscode(passcode: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}.${(await derive(passcode, salt)).toString("base64url")}`;
}

export async function matchesPasscode(passcode: string, hash: string | null): Promise<boolean> {
  if (!hash) return false;
  const [salt, key] = hash.split(".").map((part) => Buffer.from(part, "base64url"));
  return timingSafeEqual(await derive(passcode, salt), key);
}

// Personal passcodes are made here at random, so a keyed hash protects them and finds the person at once.
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
export const newCode = () => Array.from({ length: 9 }, (_, i) => (i === 4 ? "-" : LETTERS[randomInt(LETTERS.length)])).join("");
export const codeHash = (code: string) =>
  createHmac("sha256", process.env.APP_SECRET ?? "").update(`passcode:${code.toLowerCase().replace(/[^a-z0-9]/g, "")}`).digest("base64url");
export const personWithCode = (settings: Settings, code: string) => {
  const hash = codeHash(code);
  return settings.people.find((p) => p.hash === hash) ?? null;
};
export const peopleView = (settings: Settings): AdminView["people"] => settings.people.map(({ hash: _, ...person }) => person);

/** Which optional features have their keys in the environment. */
export const ready = {
  google: () => Boolean(process.env.GOOGLE_WEB_CLIENT_ID && process.env.GOOGLE_WEB_CLIENT_SECRET && process.env.SITE_URL),
  captcha: () => Boolean(process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY),
};

export const captchaActive = (settings: Settings) => settings.captcha.enabled && ready.captcha();
