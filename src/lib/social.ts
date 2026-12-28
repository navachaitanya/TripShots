import "server-only";
import { randomBytes } from "node:crypto";
import { readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import type { NextRequest } from "next/server";
import { cookie } from "./access";
import { DriveError } from "./drive";
import { seal, unseal } from "./seal";
import { deviceName } from "./sessions";
import { DATA_DIR, writeData } from "./store";
import { REACTIONS, type Reaction, type Social, type VisitorsView } from "./types";

/** One browser that has opened the site. The name is the folder it uploads to, when it has one. */
type Visitor = { id: string; name: string | null; device: string; firstSeenAt: string; lastSeenAt: string };
type ItemSocial = { views: Set<string>; reactions: Map<string, Reaction> };
type State = { visitors: Map<string, Visitor>; items: Map<string, ItemSocial> };
type Presence = { at: number; view: "gallery" | "upload"; left: number };

const NAME = "social.json";
const COOKIE = "tripshots_visitor";
const COOKIE_SECONDS = 400 * 86_400;
const KEEP_MS = 180 * 86_400_000;
const MAX_VISITORS = 2000;
/** Pages report every 30 seconds, and only once a minute in the background. */
const ONLINE_MS = 100_000;

const shared = globalThis as typeof globalThis & {
  tripshotsSocial?: Promise<State>;
  tripshotsSocialTimer?: NodeJS.Timeout;
  tripshotsSocialWrites?: Promise<unknown>;
  tripshotsPresence?: Map<string, Presence>;
};
const presence = () => (shared.tripshotsPresence ??= new Map<string, Presence>());

function state(): Promise<State> {
  return (shared.tripshotsSocial ??= (async () => {
    try {
      const saved = JSON.parse(await readFile(join(DATA_DIR, NAME), "utf8")) as { visitors: Visitor[]; items: [string, string[], [string, Reaction][]][] };
      return {
        visitors: new Map(saved.visitors.map((v) => [v.id, v])),
        items: new Map(saved.items.map(([id, views, reactions]) => [id, { views: new Set(views), reactions: new Map(reactions) }])),
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.error("Views and reactions cannot be read. The file is kept as social.json.broken:", error);
        await rename(join(DATA_DIR, NAME), join(DATA_DIR, `${NAME}.broken`)).catch(() => {});
      }
      return { visitors: new Map(), items: new Map() };
    }
  })());
}

function saveSoon() {
  shared.tripshotsSocialTimer ??= setTimeout(() => {
    shared.tripshotsSocialTimer = undefined;
    shared.tripshotsSocialWrites = (shared.tripshotsSocialWrites ?? Promise.resolve()).then(async () => {
      const { visitors, items } = await state();
      await writeData(NAME, JSON.stringify({ visitors: [...visitors.values()], items: [...items].map(([id, i]) => [id, [...i.views], [...i.reactions]]) }));
    }).catch((error) => console.error("Views and reactions cannot be written:", error));
  }, 2000);
}

export const visitorId = (req: NextRequest) => unseal<{ id: string }>("visitor", req.cookies.get(COOKIE)?.value)?.id ?? null;

/** A random number that lets one browser count once. Returns null when it already has one. */
export const newVisitorCookie = (req: NextRequest) =>
  visitorId(req) ? null : cookie(req, COOKIE, seal("visitor", { id: randomBytes(12).toString("base64url") }, COOKIE_SECONDS), COOKIE_SECONDS);

export async function reportActivity(req: NextRequest, name: string | null, view: Presence["view"], left: number): Promise<void> {
  const id = visitorId(req);
  if (!id) return;
  const { visitors } = await state();
  const now = new Date();
  const known = visitors.get(id);
  if (!known) {
    for (const [key, v] of visitors) if (Date.parse(v.lastSeenAt) < now.getTime() - KEEP_MS) visitors.delete(key);
    if (visitors.size >= MAX_VISITORS) return;
  }
  visitors.set(id, { id, name: name ?? known?.name ?? null, device: deviceName(req.headers.get("user-agent")), firstSeenAt: known?.firstSeenAt ?? now.toISOString(), lastSeenAt: now.toISOString() });
  presence().set(id, { at: now.getTime(), view, left });
  saveSoon();
}

function summary(item: ItemSocial | undefined, visitor: string | null): Social {
  const reactions: Social["reactions"] = {};
  for (const kind of item?.reactions.values() ?? []) reactions[kind] = (reactions[kind] ?? 0) + 1;
  return { views: item?.views.size ?? 0, reactions, mine: (visitor && item?.reactions.get(visitor)) || null };
}

export async function socialOf(ids: string[], visitor: string | null): Promise<Social[]> {
  const { items } = await state();
  return ids.map((id) => summary(items.get(id), visitor));
}

/** Counts a view once per browser, or sets the one reaction this browser gives. */
export async function changeSocial(req: NextRequest, itemId: string, change: { view: true } | { reaction: Reaction | null }): Promise<Social> {
  const visitor = visitorId(req);
  if (!visitor) throw new DriveError(400, "no_visitor", "Your browser blocks cookies, so this cannot be saved.");
  const { items } = await state();
  const item = items.get(itemId) ?? { views: new Set<string>(), reactions: new Map<string, Reaction>() };
  if ("view" in change) {
    if (item.views.size < MAX_VISITORS) item.views.add(visitor);
  } else if (change.reaction === null) item.reactions.delete(visitor);
  else if (REACTIONS.includes(change.reaction) && item.reactions.size < MAX_VISITORS) item.reactions.set(visitor, change.reaction);
  items.set(itemId, item);
  saveSoon();
  return summary(item, visitor);
}

export async function listVisitors(req: NextRequest): Promise<VisitorsView> {
  const { visitors, items } = await state();
  const own = visitorId(req);
  const viewed = new Map<string, number>(), reacted = new Map<string, number>();
  for (const item of items.values()) {
    for (const id of item.views) viewed.set(id, (viewed.get(id) ?? 0) + 1);
    for (const id of item.reactions.keys()) reacted.set(id, (reacted.get(id) ?? 0) + 1);
  }
  const online = presence();
  for (const [id, p] of online) if (Date.now() - p.at > ONLINE_MS) online.delete(id);
  const rows = [...visitors.values()]
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
    .map(({ id, ...v }) => {
      const p = online.get(id);
      return { ...v, key: id.slice(0, 8), own: id === own, doing: p ? (p.left ? "uploading" as const : p.view === "gallery" ? "viewing" as const : "online" as const) : null, left: p?.left ?? 0, viewed: viewed.get(id) ?? 0, reacted: reacted.get(id) ?? 0 };
    });
  return {
    online: rows.filter((r) => r.doing).length,
    viewing: rows.filter((r) => r.doing === "viewing").length,
    uploading: rows.filter((r) => r.doing === "uploading").length,
    left: rows.reduce((sum, r) => sum + r.left, 0),
    visitors: rows,
  };
}
