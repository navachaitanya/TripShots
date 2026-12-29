import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { DriveError } from "./drive";
import { seal, unseal } from "./seal";
import { deviceName, endSession, setSessionFolder, startSession, resumeSession, type SignInRecord } from "./sessions";
import { captchaActive, readSettings, ready, type Settings } from "./settings";
import type { Limit } from "./folder-access";
import type { Role, Session } from "./types";

const DAY = 86_400;
const COOKIES = {
  guest: { name: "tripshots_guest", seconds: 60 * DAY },
  google: { name: "tripshots_google", seconds: 30 * DAY },
  owner: { name: "tripshots_owner", seconds: DAY },
} as const;
type Kind = keyof typeof COOKIES;

const RANK: Record<Role, number> = { viewer: 1, uploader: 2, admin: 3 };

export function cookie(req: NextRequest, name: string, value: string, seconds: number): string {
  const secure = req.headers.get("x-forwarded-proto") === "https" ? "; Secure" : "";
  return `${name}=${value}; Path=/TripShots; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`;
}

const KINDS = Object.keys(COOKIES) as Kind[];
const idFrom = (req: NextRequest, kind: Kind) => unseal<{ id: string }>(kind, req.cookies.get(COOKIES[kind].name)?.value)?.id ?? null;
export const currentIds = (req: NextRequest) => KINDS.map((kind) => idFrom(req, kind)).filter((id) => id !== null);

/** Records the sign-in and returns its cookie. */
export async function signIn(req: NextRequest, kind: Kind, who: { version?: string; email?: string; name?: string; personId?: string }): Promise<string> {
  const { name, seconds } = COOKIES[kind];
  const old = idFrom(req, kind);
  if (old) await endSession(old).catch(() => {});
  const id = await startSession({ kind, version: who.version ?? "", email: who.email ?? null, name: who.name ?? null, personId: who.personId ?? null, device: deviceName(req.headers.get("user-agent")) }, seconds);
  return cookie(req, name, seal(kind, { id }, seconds), seconds);
}

export async function signOut(req: NextRequest): Promise<string[]> {
  for (const id of currentIds(req)) await endSession(id).catch((error) => console.error("The sign-out cannot be saved:", error));
  return Object.values(COOKIES).map(({ name }) => cookie(req, name, "", 0));
}

const read = async (req: NextRequest, kind: Kind) => {
  const id = idFrom(req, kind);
  return id ? resumeSession(id, kind) : null;
};

/** Remembers which folder a signed-in device uploads to, for the admin page. */
export async function noteFolder(req: NextRequest, folder: string): Promise<void> {
  for (const id of currentIds(req)) await setSessionFolder(id, folder);
}

const digest = (value: string) => createHash("sha256").update(value).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));
const superadmin = () => ({ username: process.env.ADMIN_USERNAME?.trim() ?? "", password: process.env.ADMIN_PASSWORD ?? "" });
/** Changes with the username or password, which signs the superadmin out everywhere. */
const adminVersion = () => createHmac("sha256", process.env.APP_SECRET ?? "").update(JSON.stringify(superadmin())).digest("base64url");
export const adminReady = () => Boolean(superadmin().username) && superadmin().password.length >= 12;

/** Returns the version to sign in with, or null when the username or password is wrong. */
export function checkSuperadmin(username: string, password: string): string | null {
  if (!adminReady()) return null;
  const right = superadmin();
  const results = [same(username.trim(), right.username), same(password, right.password)];
  return results.every(Boolean) ? adminVersion() : null;
}

const personOf = (record: SignInRecord, settings: Settings) => settings.people.find((p) => p.id === record.personId);

/** Whether a sign-in still counts under the current settings. */
export function allowedIn(record: SignInRecord, settings: Settings): boolean {
  if (record.kind === "owner") return adminReady() && record.version === adminVersion();
  if (record.kind === "guest") {
    if (!settings.passcode.enabled) return false;
    return record.personId ? personOf(record, settings)?.hash === record.version : record.version === settings.passcode.version;
  }
  const role = settings.google.enabled && settings.members.find((m) => m.email === record.email)?.role;
  return Boolean(role) && role !== "pending" && role !== "blocked";
}

export const isOpen = (settings: Settings) => !settings.passcode.enabled && !settings.google.enabled;

export const getSession = async (req: NextRequest): Promise<Session> => (await visitorOf(req)).session;

/** Works out what a visitor may do and see. Settings are read every time, so changes apply at once. */
export async function visitorOf(req: NextRequest): Promise<{ session: Session; limit: Limit }> {
  const settings = await readSettings();
  const roles: Role[] = [];
  let name: string | null = null;
  let email: string | null = null;
  let folder: string | null = null;
  let waiting = false;
  let limit: Limit = null;

  if (isOpen(settings)) roles.push("uploader");

  if (settings.passcode.enabled) {
    const guest = await read(req, "guest");
    if (guest && allowedIn(guest, settings)) {
      const person = personOf(guest, settings);
      roles.push((person ?? settings.passcode).role);
      name = person?.name ?? null;
    }
  }

  if (settings.google.enabled) {
    const account = await read(req, "google");
    const member = account && settings.members.find((m) => m.email === account.email);
    if (account && member) {
      email = account.email;
      folder = member.folder ?? null;
      name = folder ?? account.name;
      if (member.role === "pending" || member.role === "blocked") waiting = true;
      else {
        roles.push(member.role);
        // Also applies when this device knows the passcode.
        if (member.access === "none") limit = { folders: [], own: null };
        else if (member.access === "some") limit = { folders: member.folders ?? [], own: folder };
      }
    }
  }

  const ownerRecord = await read(req, "owner");
  const owner = Boolean(ownerRecord && allowedIn(ownerRecord, settings));
  if (owner) roles.push("admin");

  let role = roles.sort((a, b) => RANK[b] - RANK[a])[0] ?? null;
  if (role === "uploader" && !settings.uploads) role = "viewer";
  if (role === "admin") limit = null;

  const session: Session = {
    role,
    name,
    email,
    folder,
    limited: Boolean(limit),
    waiting: waiting && !role,
    open: isOpen(settings),
    superadmin: owner,
    signedIn: Boolean(email) || owner || (settings.passcode.enabled && Boolean(role)),
    passcode: settings.passcode.enabled,
    google: settings.google.enabled && ready.google(),
    captchaKey: captchaActive(settings) ? process.env.TURNSTILE_SITE_KEY! : null,
  };
  return { session, limit };
}

export async function requireRole(req: NextRequest, needed: Role): Promise<Session> {
  const session = await getSession(req);
  if (!session.role) throw new DriveError(401, "sign_in", "Sign in to continue.");
  if (RANK[session.role] < RANK[needed]) {
    throw needed === "admin"
      ? new DriveError(403, "forbidden", "Only an admin can do this.")
      : new DriveError(403, "forbidden", "Uploading is closed for you. Ask the owner if you still have photos to add.");
  }
  return session;
}

/** A link that shows one file without signing in, because a TV has no way to sign in. */
export const linkTicket = (id: string) => seal("media", { id }, DAY / 2);

export const hasMediaTicket = (req: NextRequest, id: string) => unseal<{ id: string }>("media", req.nextUrl.searchParams.get("t"))?.id === id;

/** Browsers say where a request comes from. Other sites must not be able to act for a visitor. */
export function requireSameSite(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && URL.parse(origin)?.host !== req.headers.get("host")) throw new DriveError(403, "forbidden", "This request came from another site.");
}

// ---- Limit on wrong passcodes and passwords ----

const WINDOW = 15 * 60_000;
const shared = globalThis as typeof globalThis & { tripshotsTries?: Map<string, { count: number; until: number }> };

/** Counts a try before it is checked. Call the returned function when it was right. */
export function countTry(req: NextRequest, what: string, limit = 10): () => void {
  const tries = (shared.tripshotsTries ??= new Map());
  const now = Date.now();
  if (tries.size > 10_000) for (const [key, entry] of tries) if (entry.until < now) tries.delete(key);
  // nginx sets this header. Without nginx there is one shared limit.
  const key = `${what}:${req.headers.get("x-real-ip") ?? "all"}`;
  let entry = tries.get(key);
  if (!entry || entry.until < now) tries.set(key, (entry = { count: 0, until: now + WINDOW }));
  if (entry.count >= limit) throw new DriveError(429, "too_many_tries", "Too many tries. Wait 15 minutes and try again.");
  entry.count++;
  return () => void tries.delete(key);
}
