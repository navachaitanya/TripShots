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
import { REACTIONS, type Reaction, type Social, type SocialPeople, type VisitorsView } from "./types";

/** One browser that has opened the site. Fields that were added later can be missing. */
type Visitor = {
  id: string;
  /** The folder it uploads to */
  name: string | null;
  /** The name of the Google account or the personal passcode */
  account?: string | null;
  /** Shared links it opened, first one first */
  links?: string[];
  /** Folders it created */
  folders?: string[];
  uploaded?: number;
  downloaded?: number;
  device: string;
  firstSeenAt: string;
  lastSeenAt: string;
};
type Link = { id: string; name: string; by: string; at: string };
type ItemSocial = { views: Set<string>; reactions: Map<string, Reaction> };
type State = { visitors: Map<string, Visitor>; items: Map<string, ItemSocial>; links: Map<string, Link> };
type Presence = { at: number; view: "gallery" | "upload"; left: number };

const NAME = "social.json";
const COOKIE = "tripshots_visitor";
const COOKIE_SECONDS = 400 * 86_400;
const KEEP_MS = 180 * 86_400_000;
const MAX_VISITORS = 2000;
const MAX_LINKS = 1000;
/** Pages report every 30 seconds, and only once a minute in the background. */
const ONLINE_MS = 100_000;

const shared = globalThis as typeof globalThis & {
  tripshotsSocial?: Promise<State>;
  tripshotsSocialTimer?: NodeJS.Timeout;
  tripshotsSocialWrites?: Promise<unknown>;
  tripshotsPresence?: Map<string, Presence>;
  tripshotsCounted?: Set<string>;
};
const presence = () => (shared.tripshotsPresence ??= new Map<string, Presence>());

function state(): Promise<State> {
  return (shared.tripshotsSocial ??= (async () => {
    try {
      const saved = JSON.parse(await readFile(join(DATA_DIR, NAME), "utf8")) as { visitors: Visitor[]; links?: Link[]; items: [string, string[], [string, Reaction][]][] };
      return {
        visitors: new Map(saved.visitors.map((v) => [v.id, v])),
        links: new Map((saved.links ?? []).map((l) => [l.id, l])),
        items: new Map(saved.items.map(([id, views, reactions]) => [id, { views: new Set(views), reactions: new Map(reactions) }])),
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.error("Views and reactions cannot be read. The file is kept as social.json.broken:", error);
        await rename(join(DATA_DIR, NAME), join(DATA_DIR, `${NAME}.broken`)).catch(() => {});
      }
      return { visitors: new Map(), items: new Map(), links: new Map() };
    }
  })());
}

function saveSoon() {
  shared.tripshotsSocialTimer ??= setTimeout(() => {
    shared.tripshotsSocialTimer = undefined;
    shared.tripshotsSocialWrites = (shared.tripshotsSocialWrites ?? Promise.resolve()).then(async () => {
      const { visitors, items, links } = await state();
      await writeData(NAME, JSON.stringify({ visitors: [...visitors.values()], links: [...links.values()], items: [...items].map(([id, i]) => [id, [...i.views], [...i.reactions]]) }));
    }).catch((error) => console.error("Views and reactions cannot be written:", error));
  }, 2000);
}

export const visitorId = (req: NextRequest) => unseal<{ id: string }>("visitor", req.cookies.get(COOKIE)?.value)?.id ?? null;

/** A random number that lets one browser count once. Returns null when it already has one. */
export const newVisitorCookie = (req: NextRequest) =>
  visitorId(req) ? null : cookie(req, COOKIE, seal("visitor", { id: randomBytes(12).toString("base64url") }, COOKIE_SECONDS), COOKIE_SECONDS);

/** The record of the browser that asks, which is made on its first visit. */
async function thisVisitor(req: NextRequest): Promise<Visitor | null> {
  const id = visitorId(req);
  if (!id) return null;
  const { visitors } = await state();
  const now = new Date();
  let visitor = visitors.get(id);
  if (!visitor) {
    for (const [key, v] of visitors) if (Date.parse(v.lastSeenAt) < now.getTime() - KEEP_MS) visitors.delete(key);
    if (visitors.size >= MAX_VISITORS) return null;
    visitors.set(id, (visitor = { id, name: null, device: "", firstSeenAt: now.toISOString(), lastSeenAt: "" }));
  }
  visitor.device = deviceName(req.headers.get("user-agent"));
  visitor.lastSeenAt = now.toISOString();
  saveSoon();
  return visitor;
}

export async function reportActivity(req: NextRequest, report: { account: string | null; folder: string | null; link: string | null; view: Presence["view"]; left: number }): Promise<void> {
  const visitor = await thisVisitor(req);
  if (!visitor) return;
  visitor.name = report.folder ?? visitor.name;
  visitor.account = report.account ?? visitor.account;
  const link = report.link && (await state()).links.get(report.link);
  // Trying out a link that you made yourself does not count.
  if (link && link.by !== visitor.id && !visitor.links?.includes(link.id)) visitor.links = [...(visitor.links ?? []), link.id].slice(0, 20);
  presence().set(visitor.id, { at: Date.now(), view: report.view, left: report.left });
}

export async function noteDownload(req: NextRequest, files: number): Promise<void> {
  const visitor = await thisVisitor(req);
  if (visitor) visitor.downloaded = (visitor.downloaded ?? 0) + files;
}

/** The end of an upload can be reported twice when the connection drops, but counts once. */
export async function noteUpload(req: NextRequest, itemId: string): Promise<void> {
  const counted = (shared.tripshotsCounted ??= new Set());
  if (counted.has(itemId)) return;
  counted.add(itemId);
  const visitor = await thisVisitor(req);
  if (visitor) visitor.uploaded = (visitor.uploaded ?? 0) + 1;
}

export async function noteFolderCreated(req: NextRequest, name: string): Promise<void> {
  const visitor = await thisVisitor(req);
  if (visitor && !visitor.folders?.includes(name)) visitor.folders = [...(visitor.folders ?? []), name].slice(0, 20);
}

/** Someone who logs in is known best. After that the folder says more than a link, which can be passed on. */
function nameOf(visitor: Visitor, links: State["links"]): string | null {
  const link = visitor.links?.map((id) => links.get(id)).find(Boolean);
  return visitor.account ?? visitor.name ?? link?.name ?? null;
}

/** The browser chooses the id, so the phone's share menu can open without waiting for the server. */
export async function addLink(req: NextRequest, id: unknown, name: string): Promise<void> {
  if (typeof id !== "string" || !/^[\w-]{12}$/.test(id) || !name) throw new DriveError(400, "bad_request", "Enter a name first.");
  const visitor = await thisVisitor(req);
  if (!visitor) throw new DriveError(400, "no_visitor", "Your browser blocks cookies, so this cannot be saved.");
  const { links } = await state();
  const old = links.get(id);
  if (old && old.by !== visitor.id) throw new DriveError(409, "taken", "Try again.");
  if (!old && links.size >= MAX_LINKS) throw new DriveError(400, "too_many", "There are too many named links. The owner can remove old ones.");
  links.set(id, { id, name, by: visitor.id, at: old?.at ?? new Date().toISOString() });
  saveSoon();
}

/** The link still opens the trips, but nothing is counted for it any more. */
export async function removeLink(id: string): Promise<void> {
  const { links, visitors } = await state();
  if (!links.delete(id)) return;
  for (const v of visitors.values()) if (v.links?.includes(id)) v.links = v.links.filter((l) => l !== id);
  saveSoon();
}

export async function peopleOf(req: NextRequest, itemId: string): Promise<SocialPeople> {
  const { visitors, items, links } = await state();
  const item = items.get(itemId);
  const own = visitorId(req);
  const ids = new Set([...(item?.reactions.keys() ?? []), ...(item?.views ?? [])]);
  const known = [...ids].map((id) => visitors.get(id)).filter((v) => v !== undefined);
  const people = known.map((v) => ({ name: nameOf(v, links), device: v.device, reaction: item?.reactions.get(v.id) ?? null, own: v.id === own }));
  people.sort((a, b) => Number(Boolean(b.reaction)) - Number(Boolean(a.reaction)) || Number(Boolean(b.name)) - Number(Boolean(a.name)) || (a.name ?? "").localeCompare(b.name ?? ""));
  return { people, others: ids.size - known.length };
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
  await thisVisitor(req);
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
  const { visitors, items, links } = await state();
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
    .map((v) => {
      const { id, device, firstSeenAt, lastSeenAt } = v;
      const p = online.get(id);
      return {
        device, firstSeenAt, lastSeenAt, name: nameOf(v, links), uploaded: v.uploaded ?? 0, downloaded: v.downloaded ?? 0,
        links: (v.links ?? []).map((l) => links.get(l)?.name).filter((n) => n !== undefined), key: id.slice(0, 8), own: id === own, doing: p ? (p.left ? "uploading" as const : p.view === "gallery" ? "viewing" as const : "online" as const) : null, left: p?.left ?? 0, viewed: viewed.get(id) ?? 0, reacted: reacted.get(id) ?? 0,
      };
    });
  const shares = [...links.values()].sort((a, b) => b.at.localeCompare(a.at)).map(({ id, name, by, at }) => {
    const used = [...visitors.values()].filter((v) => v.links?.includes(id));
    const maker = visitors.get(by);
    // Two browsers of one person can open the same photo, which is still one photo.
    const files = (kind: "views" | "reactions") => [...items.values()].filter((item) => used.some((v) => item[kind].has(v.id))).length;
    return {
      id, name, at, by: maker ? nameOf(maker, links) : null, own: by === own,
      browsers: used.length,
      lastSeenAt: used.map((v) => v.lastSeenAt).sort().at(-1) ?? null,
      viewed: files("views"), reacted: files("reactions"),
      uploaded: used.reduce((sum, v) => sum + (v.uploaded ?? 0), 0),
      downloaded: used.reduce((sum, v) => sum + (v.downloaded ?? 0), 0),
      folders: [...new Set(used.flatMap((v) => v.folders ?? []))],
    };
  });
  return {
    online: rows.filter((r) => r.doing).length,
    viewing: rows.filter((r) => r.doing === "viewing").length,
    uploading: rows.filter((r) => r.doing === "uploading").length,
    left: rows.reduce((sum, r) => sum + r.left, 0),
    visitors: rows,
    links: shares,
  };
}
