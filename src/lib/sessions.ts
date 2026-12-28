import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DATA_DIR } from "./settings";

export type SignInKind = "guest" | "google" | "owner";

/** One sign-in on one device. The cookie only holds its id, so it can be ended here at any time. */
export type SignInRecord = {
  id: string;
  kind: SignInKind;
  /** Must still match the current passcode or admin password. */
  version: string;
  email: string | null;
  name: string | null;
  /** The folder this device last uploaded to. The only hint of who a passcode visitor is. */
  folder: string | null;
  device: string;
  signedInAt: string;
  lastSeenAt: string;
  expiresAt: string;
  ended: boolean;
};

const FILE = join(DATA_DIR, "sessions.json");
const KEEP_MS = 180 * 86_400_000;
const MAX_RECORDS = 5000;

const shared = globalThis as typeof globalThis & {
  tripshotsSessions?: Promise<Map<string, SignInRecord>>;
  tripshotsSessionWrites?: Promise<unknown>;
  tripshotsSessionTimer?: NodeJS.Timeout;
};

function records(): Promise<Map<string, SignInRecord>> {
  return (shared.tripshotsSessions ??= (async () => {
    try {
      const saved: SignInRecord[] = JSON.parse(await readFile(FILE, "utf8"));
      return new Map(saved.map((record) => [record.id, record]));
    } catch (error) {
      // Without the list nobody counts as signed in, so this never opens a protected site.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.error("The list of sign-ins cannot be read, so everyone has to sign in again:", error);
      return new Map();
    }
  })());
}

function save(): Promise<void> {
  clearTimeout(shared.tripshotsSessionTimer);
  shared.tripshotsSessionTimer = undefined;
  const result = (shared.tripshotsSessionWrites ?? Promise.resolve()).then(async () => {
    const all = await records();
    const oldest = Date.now() - KEEP_MS;
    for (const [id, record] of all) if (Date.parse(record.lastSeenAt) < oldest) all.delete(id);
    if (all.size > MAX_RECORDS) {
      const extra = [...all.values()].sort((a, b) => a.lastSeenAt.localeCompare(b.lastSeenAt)).slice(0, all.size - MAX_RECORDS);
      extra.forEach((record) => all.delete(record.id));
    }
    await mkdir(DATA_DIR, { recursive: true });
    const temporary = `${FILE}.${randomBytes(4).toString("hex")}`;
    await writeFile(temporary, JSON.stringify([...all.values()]), { mode: 0o600 });
    await rename(temporary, FILE);
  });
  shared.tripshotsSessionWrites = result.catch(() => {});
  return result;
}

const logged = (error: unknown) => console.error("The list of sign-ins cannot be written:", error);

/** "Last seen" changes with every request, so it is written at most once a minute. */
function saveSoon() {
  shared.tripshotsSessionTimer ??= setTimeout(() => save().catch(logged), 60_000).unref();
}

export async function startSession(input: Pick<SignInRecord, "kind" | "version" | "email" | "name" | "device">, seconds: number): Promise<string> {
  const now = Date.now();
  const id = randomBytes(18).toString("base64url");
  (await records()).set(id, {
    ...input, id, folder: null, ended: false,
    signedInAt: new Date(now).toISOString(), lastSeenAt: new Date(now).toISOString(), expiresAt: new Date(now + seconds * 1000).toISOString(),
  });
  // A full disk should not keep the owner out. The sign-in then lasts until the next restart.
  await save().catch(logged);
  return id;
}

const isCurrent = (record: SignInRecord) => !record.ended && Date.parse(record.expiresAt) > Date.now();

export async function resumeSession(id: string, kind: SignInKind): Promise<SignInRecord | null> {
  const record = (await records()).get(id);
  if (!record || record.kind !== kind || !isCurrent(record)) return null;
  record.lastSeenAt = new Date().toISOString();
  saveSoon();
  return record;
}

export async function setSessionFolder(id: string, folder: string): Promise<void> {
  const record = (await records()).get(id);
  if (!record || record.folder === folder) return;
  record.folder = folder;
  saveSoon();
}

/** Resolves only once the change is stored, so a restart cannot bring the sign-in back. */
export async function endSession(id: string): Promise<boolean> {
  const record = (await records()).get(id);
  if (!record || record.ended) return false;
  record.ended = true;
  await save();
  return true;
}

export const findSession = async (id: string) => (await records()).get(id) ?? null;
export const allSessions = async () => [...(await records()).values()];
export const currentSessions = async () => (await allSessions()).filter(isCurrent);

/** A short name such as "iPhone, Safari". Nothing more precise is kept. */
export function deviceName(agent: string | null): string {
  const ua = agent ?? "";
  const first = (options: [RegExp, string][]) => options.find(([pattern]) => pattern.test(ua))?.[1];
  const system = first([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Macintosh/, "Mac"], [/Linux/, "Linux"]]);
  const browser = first([[/Edg(iOS|A)?\//, "Edge"], [/FxiOS|Firefox/, "Firefox"], [/CriOS|Chrome/, "Chrome"], [/Safari/, "Safari"]]);
  return [system, browser].filter(Boolean).join(", ") || "Unknown device";
}
