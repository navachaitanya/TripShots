import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { DriveError } from "./drive";
import { seal, unseal } from "./seal";
import { captchaActive, readSettings, ready, type Settings } from "./settings";
import type { Role, Session } from "./types";

const DAY = 86_400;
const COOKIES = {
  guest: { name: "tripshots_guest", seconds: 60 * DAY },
  google: { name: "tripshots_google", seconds: 30 * DAY },
  owner: { name: "tripshots_owner", seconds: DAY },
} as const;
type Kind = keyof typeof COOKIES;

type Contents = {
  guest: { version: string };
  google: { email: string; name: string };
  owner: { password: string };
};

const RANK: Record<Role, number> = { viewer: 1, uploader: 2, admin: 3 };

export function cookie(req: NextRequest, name: string, value: string, seconds: number): string {
  const secure = req.headers.get("x-forwarded-proto") === "https" ? "; Secure" : "";
  return `${name}=${value}; Path=/TripShots; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`;
}

export function signIn<K extends Kind>(req: NextRequest, kind: K, contents: Contents[K]): string {
  const { name, seconds } = COOKIES[kind];
  return cookie(req, name, seal(kind, contents, seconds), seconds);
}

export const signOut = (req: NextRequest) => Object.values(COOKIES).map(({ name }) => cookie(req, name, "", 0));

const read = <K extends Kind>(req: NextRequest, kind: K) => {
  const value = req.cookies.get(COOKIES[kind].name)?.value;
  return value ? unseal<Contents[K]>(kind, value) : null;
};

const digest = (value: string) => createHash("sha256").update(value).digest();
const fingerprint = () => digest(`owner:${process.env.ADMIN_PASSWORD}`).toString("base64url");
export const adminReady = () => (process.env.ADMIN_PASSWORD ?? "").length >= 12;

export function checkAdminPassword(password: string): Contents["owner"] | null {
  if (!adminReady() || !timingSafeEqual(digest(password), digest(process.env.ADMIN_PASSWORD!))) return null;
  return { password: fingerprint() };
}

export const isOpen = (settings: Settings) => !settings.passcode.enabled && !settings.google.enabled;

/** Works out what a visitor may do. Settings are read every time, so changes apply at once. */
export async function getSession(req: NextRequest): Promise<Session> {
  const settings = await readSettings();
  const roles: Role[] = [];
  let name: string | null = null;
  let email: string | null = null;
  let waiting = false;

  if (isOpen(settings)) roles.push("uploader");

  if (settings.passcode.enabled) {
    const guest = read(req, "guest");
    if (guest && guest.version === settings.passcode.version) roles.push(settings.passcode.role);
  }

  if (settings.google.enabled) {
    const account = read(req, "google");
    const member = account && settings.members.find((m) => m.email === account.email);
    if (account && member) {
      ({ name, email } = account);
      if (member.role === "pending" || member.role === "blocked") waiting = true;
      else roles.push(member.role);
    }
  }

  const owner = read(req, "owner");
  if (owner && adminReady() && owner.password === fingerprint()) roles.push("admin");

  let role = roles.sort((a, b) => RANK[b] - RANK[a])[0] ?? null;
  if (role === "uploader" && !settings.uploads) role = "viewer";

  return {
    role,
    name,
    email,
    waiting: waiting && !role,
    open: isOpen(settings),
    signedIn: Boolean(email) || Boolean(owner) || (settings.passcode.enabled && Boolean(role)),
    passcode: settings.passcode.enabled,
    google: settings.google.enabled && ready.google(),
    captchaKey: captchaActive(settings) ? process.env.TURNSTILE_SITE_KEY! : null,
  };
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

export async function requireMediaAccess(req: NextRequest, id: string): Promise<void> {
  if (unseal<{ id: string }>("media", req.nextUrl.searchParams.get("t"))?.id === id) return;
  await requireRole(req, "viewer");
}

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
