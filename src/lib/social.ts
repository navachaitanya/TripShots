import "server-only";
import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { cookie } from "./access";
import { sql } from "./db";
import { DriveError } from "./drive";
import { seal, unseal } from "./seal";
import { deviceName } from "./sessions";
import { REACTIONS, type Item, type LiveEvent, type Reaction, type SharedLink, type Social, type SocialPeople, type VisitorActivity, VisitorsView } from "./types";

/** What an open page reported last. Only in memory, because it is old after a minute. */
type Presence = {
  at: number;
  view: "gallery" | "upload";
  total: number;
  left: number;
  failed: number;
  bytesLeft: number;
  /** The photo or video that is open */
  item: { name: string; kind: Item["kind"] } | null;
  playing: boolean;
};

const COOKIE = "tripshots_visitor";
const COOKIE_SECONDS = 400 * 86_400;
const MAX_VISITORS = 5000;
const MAX_LINKS = 1000;
const DAY_MS = 86_400_000;
/** Pages report every 30 seconds, and only once a minute in the background. */
const ONLINE_MS = 100_000;
/** The same kind of action by the same browser becomes one line. */
const MERGE_MS = 10 * 60_000;

const shared = globalThis as typeof globalThis & { tripshotsPresence?: Map<string, Presence>; tripshotsCleaned?: number };

export function currentPresence(): Map<string, Presence> {
  const online = (shared.tripshotsPresence ??= new Map());
  for (const [id, p] of online) if (Date.now() - p.at > ONLINE_MS) online.delete(id);
  return online;
}

export const visitorId = (req: NextRequest) => unseal<{ id: string }>("visitor", req.cookies.get(COOKIE)?.value)?.id ?? null;

/** A random number that lets one browser count once. Returns null when it already has one. */
export const newVisitorCookie = (req: NextRequest) =>
  visitorId(req) ? null : cookie(req, COOKIE, seal("visitor", { id: randomBytes(12).toString("base64url") }, COOKIE_SECONDS), COOKIE_SECONDS);

const NO_COOKIE = () => new DriveError(400, "no_visitor", "Your browser blocks cookies, so this cannot be saved.");

/** Records that this browser is here, and returns its id. The record is made on its first visit. */
async function thisVisitor(req: NextRequest): Promise<string | null> {
  const id = visitorId(req);
  if (!id) return null;
  if (Date.now() - (shared.tripshotsCleaned ?? 0) > DAY_MS) {
    shared.tripshotsCleaned = Date.now();
    await sql("DELETE FROM visitors WHERE last_seen < now() - interval '180 days'");
  }
  const [row] = await sql<{ is_new_visit: boolean }>(
    `WITH old AS (SELECT last_seen FROM visitors WHERE id = $1)
     INSERT INTO visitors (id, device) SELECT $1, $2 WHERE EXISTS (SELECT 1 FROM old) OR (SELECT count(*) FROM visitors) < $3
     ON CONFLICT (id) DO UPDATE SET device = $2, last_seen = now()
     RETURNING coalesce((SELECT last_seen FROM old) < now() - interval '30 minutes', true) AS is_new_visit`,
    [id, deviceName(req.headers.get("user-agent")), MAX_VISITORS],
  );
  if (!row) return null;
  // Several first requests can arrive together, which is still one visit.
  if (row.is_new_visit) await sql("INSERT INTO visits (visitor_id) SELECT $1 WHERE NOT EXISTS (SELECT 1 FROM visits WHERE visitor_id = $1 AND at > now() - interval '1 minute')", [id]);
  return id;
}

/** Counting must never stop an upload or a download, so problems are only written to the log. */
const quietly = (run: () => Promise<unknown>) => run().then(() => {}, (error) => { if (!(error instanceof DriveError)) console.error("Something could not be counted:", error); });

export async function reportActivity(req: NextRequest, report: { account: string | null; folder: string | null; link: string | null } & Omit<Presence, "at">): Promise<void> {
  const cookieId = visitorId(req);
  if (!cookieId) return;
  const { account, folder, link, ...presence } = report;
  currentPresence().set(cookieId, { ...presence, at: Date.now() });
  await quietly(async () => {
    const id = await thisVisitor(req);
    if (!id) return;
    if (account || folder) await sql("UPDATE visitors SET account = coalesce($2, account), folder = coalesce($3, folder) WHERE id = $1", [id, account, folder]);
    // Trying out a link that you made yourself does not count.
    if (link) await sql("INSERT INTO link_opens (link_id, visitor_id) SELECT id, $2 FROM links WHERE id = $1 AND made_by <> $2 ON CONFLICT DO NOTHING", [link, id]);
  });
}

export const noteDownload = (req: NextRequest, files: number, name: string, size: number) =>
  quietly(async () => {
    const id = await thisVisitor(req);
    if (id) await sql("INSERT INTO downloads (visitor_id, name, files, size) VALUES ($1, $2, $3, $4)", [id, name, files, size]);
  });

/** The end of an upload can be reported twice when the connection drops, but counts once. */
export const noteUpload = (req: NextRequest, item: Item) =>
  quietly(async () => {
    const id = await thisVisitor(req);
    await sql("INSERT INTO uploads (item_id, visitor_id, folder, name, size) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING", [item.id, id, item.uploader ?? "", item.name, item.size]);
  });

export const noteFolderCreated = (req: NextRequest, name: string) =>
  quietly(async () => {
    const id = await thisVisitor(req);
    if (id) await sql("INSERT INTO folders (visitor_id, name, at) VALUES ($1, $2, now()) ON CONFLICT DO NOTHING", [id, name]);
  });

/** The browser chooses the id, so the phone's share menu can open without waiting for the server. */
export async function addLink(req: NextRequest, id: unknown, name: string): Promise<void> {
  if (typeof id !== "string" || !/^[\w-]{12}$/.test(id) || !name) throw new DriveError(400, "bad_request", "Enter a name first.");
  const visitor = await thisVisitor(req);
  if (!visitor) throw NO_COOKIE();
  const [{ made_by, full }] = await sql<{ made_by: string | null; full: boolean }>("SELECT (SELECT made_by FROM links WHERE id = $1), (SELECT count(*) FROM links) >= $2 AS full", [id, MAX_LINKS]);
  if (!made_by && full) throw new DriveError(400, "too_many", "There are too many named links. The owner can remove old ones.");
  const saved = await sql("INSERT INTO links (id, name, made_by) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET name = $2 WHERE links.made_by = $3 RETURNING id", [id, name, visitor]);
  if (!saved.length) throw new DriveError(409, "taken", "Try again.");
}

/** The link still opens the trips, but nothing is counted for it any more. */
export const removeLink = (id: string) => sql("DELETE FROM links WHERE id = $1", [id]);

export async function peopleOf(req: NextRequest, itemId: string): Promise<SocialPeople> {
  const rows = await sql<{ known: boolean; name: string | null; device: string; reaction: Reaction | null; own: boolean }>(
    `SELECT n.id IS NOT NULL AS known, n.name, n.device, r.kind AS reaction, coalesce(who.id = $2, false) AS own
     FROM (SELECT visitor_id AS id FROM views WHERE item_id = $1 UNION SELECT visitor_id FROM reactions WHERE item_id = $1) who
     LEFT JOIN visitor_names n ON n.id = who.id
     LEFT JOIN reactions r ON r.item_id = $1 AND r.visitor_id = who.id
     ORDER BY r.kind IS NULL, n.name IS NULL, lower(n.name), who.id`,
    [itemId, visitorId(req)],
  );
  const people = rows.filter((r) => r.known).map(({ name, device, reaction, own }) => ({ name, device, reaction, own }));
  return { people, others: rows.length - people.length };
}

/** Returns nothing while the database is away, so the photos show without numbers. */
export async function socialOf(ids: string[], visitor: string | null): Promise<(Social | undefined)[]> {
  if (!ids.length) return [];
  try {
    const [views, reactions] = await Promise.all([
      sql<{ item_id: string; n: number }>("SELECT item_id, count(*)::int AS n FROM views WHERE item_id = ANY($1) GROUP BY item_id", [ids]),
      sql<{ item_id: string; kind: Reaction; n: number; mine: boolean }>("SELECT item_id, kind, count(*)::int AS n, coalesce(bool_or(visitor_id = $2), false) AS mine FROM reactions WHERE item_id = ANY($1) GROUP BY item_id, kind", [ids, visitor]),
    ]);
    const found = new Map<string, Social>(ids.map((id) => [id, { views: 0, reactions: {}, mine: null }]));
    for (const { item_id, n } of views) found.get(item_id)!.views = n;
    for (const { item_id, kind, n, mine } of reactions) {
      const social = found.get(item_id)!;
      social.reactions[kind] = n;
      if (mine) social.mine = kind;
    }
    return ids.map((id) => found.get(id));
  } catch {
    return [];
  }
}

/** Counts a view once per browser, or sets the one reaction this browser gives. */
export async function changeSocial(req: NextRequest, { id: itemId, name }: { id: string; name: string }, change: { view: true } | { reaction: Reaction | null }): Promise<Social> {
  if (!("view" in change) && change.reaction !== null && !REACTIONS.includes(change.reaction)) throw new DriveError(400, "bad_request", "Invalid request.");
  const visitor = await thisVisitor(req);
  if (!visitor) throw NO_COOKIE();
  await sql("INSERT INTO items VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET name = $2 WHERE items.name <> $2", [itemId, name]);
  if ("view" in change) await sql("INSERT INTO views (item_id, visitor_id, at) VALUES ($1, $2, now()) ON CONFLICT DO NOTHING", [itemId, visitor]);
  else if (change.reaction === null) await sql("DELETE FROM reactions WHERE item_id = $1 AND visitor_id = $2", [itemId, visitor]);
  else await sql("INSERT INTO reactions (item_id, visitor_id, kind, at) VALUES ($1, $2, $3, now()) ON CONFLICT (item_id, visitor_id) DO UPDATE SET kind = $3", [itemId, visitor, change.reaction]);
  const [social] = await socialOf([itemId], visitor);
  if (!social) throw new DriveError(503, "database", "Views and reactions are not available right now.");
  return social;
}

// ---- For the admin page ----

export async function visitorNames(ids: string[]): Promise<(id: string) => { name: string | null; device: string }> {
  const rows = ids.length ? await sql<{ id: string; name: string | null; device: string }>("SELECT id, name, device FROM visitor_names WHERE id = ANY($1)", [ids]).catch(() => []) : [];
  const found = new Map(rows.map(({ id, ...who }) => [id, who]));
  return (id) => found.get(id) ?? { name: null, device: "" };
}

export async function recentEvents(): Promise<LiveEvent[]> {
  const latest = (table: string, columns: string, join = "") => `(SELECT t.visitor_id, t.at, ${columns} FROM ${table} t ${join} WHERE t.at > now() - interval '30 days' ORDER BY t.at DESC LIMIT 1000)`;
  const rows = await sql<{ visitor_id: string | null; at: Date; what: LiveEvent["what"]; detail: string | null; n: number; reaction: Reaction | null; name: string | null; device: string | null }>(
    `SELECT e.*, coalesce(v.name, e.folder) AS name, v.device FROM (
       ${latest("visits", "'visited' AS what, NULL AS detail, 1 AS n, NULL AS reaction, NULL AS folder")} UNION ALL
       ${latest("views", "'viewed', i.name, 1, NULL, NULL", "LEFT JOIN items i ON i.id = t.item_id")} UNION ALL
       ${latest("reactions", "'reacted', i.name, 1, t.kind, NULL", "LEFT JOIN items i ON i.id = t.item_id")} UNION ALL
       ${latest("uploads", "'uploaded', t.name, 1, NULL, nullif(t.folder, '')")} UNION ALL
       ${latest("downloads", "'downloaded', t.name, t.files, NULL, NULL")} UNION ALL
       ${latest("folders", "'folder', t.name, 1, NULL, NULL")}
     ) e LEFT JOIN visitor_names v ON v.id = e.visitor_id
     WHERE v.id IS NOT NULL OR e.what = 'uploaded' ORDER BY e.at DESC`,
  );
  const lines: LiveEvent[] = [];
  /** The line of each browser that can still grow, and the time of its earliest action */
  const open = new Map<string, { line: LiveEvent; from: number }>();
  for (const { visitor_id, at, what, detail, n, reaction, name, device } of rows) {
    const key = visitor_id ?? `folder:${name}`;
    const last = open.get(key);
    if (last && last.line.what === what && last.from - at.getTime() < MERGE_MS) {
      last.line.n += n;
      last.from = at.getTime();
      continue;
    }
    const line: LiveEvent = { at: at.toISOString(), what, detail, n, reaction, name, device: device ?? "" };
    lines.push(line);
    open.set(key, { line, from: at.getTime() });
  }
  return lines.slice(0, 40);
}

export const databaseSize = () => sql<{ size: number }>("SELECT pg_database_size(current_database())::float8 AS size").then(([row]) => row.size, () => null);

const ACTIVITY = 300;

/** `visitor` is the start of a browser's id, as the admin page knows it. */
export async function activityOf(of: { visitor: string } | { link: string }): Promise<VisitorActivity> {
  const found = "visitor" in of
    ? await sql<{ id: string }>("SELECT id FROM visitors WHERE left(id, 8) = $1", [of.visitor])
    : await sql<{ id: string }>("SELECT visitor_id AS id FROM link_opens WHERE link_id = $1", [of.link]);
  const values = [found.map((v) => v.id), ACTIVITY];
  type Row = { id: string; name: string | null; at: Date | null };
  const [viewed, reacted, uploaded, downloaded, visits] = await Promise.all([
    sql<Row>("SELECT v.item_id AS id, max(i.name) AS name, max(v.at) AS at FROM views v LEFT JOIN items i ON i.id = v.item_id WHERE v.visitor_id = ANY($1) GROUP BY v.item_id ORDER BY 3 DESC NULLS LAST, 1 LIMIT $2", values),
    sql<Row & { reaction: Reaction }>("SELECT * FROM (SELECT DISTINCT ON (r.item_id) r.item_id AS id, i.name, r.at, r.kind AS reaction FROM reactions r LEFT JOIN items i ON i.id = r.item_id WHERE r.visitor_id = ANY($1) ORDER BY r.item_id, r.at DESC NULLS LAST) x ORDER BY at DESC NULLS LAST, id LIMIT $2", values),
    sql<{ id: string; name: string; folder: string; size: number; at: Date }>("SELECT item_id AS id, name, folder, size::float8 AS size, at FROM uploads WHERE visitor_id = ANY($1) ORDER BY at DESC LIMIT $2", values),
    sql<{ name: string; files: number; size: number; at: Date }>("SELECT name, files, size::float8 AS size, at FROM downloads WHERE visitor_id = ANY($1) ORDER BY at DESC LIMIT $2", values),
    sql<{ at: Date }>("SELECT DISTINCT at FROM visits WHERE visitor_id = ANY($1) ORDER BY at DESC LIMIT $2", values),
  ]);
  const text = <T extends { at: Date | null }>(row: T) => ({ ...row, at: row.at?.toISOString() ?? null });
  const dated = <T extends { at: Date }>(row: T) => ({ ...row, at: row.at.toISOString() });
  return { limit: ACTIVITY, viewed: viewed.map(text), reacted: reacted.map(text), uploaded: uploaded.map(dated), downloaded: downloaded.map(dated), visits: visits.map((v) => v.at.toISOString()) };
}

type VisitorRow = { id: string; name: string | null; device: string; first_seen: Date; last_seen: Date; viewed: number; reacted: number; uploaded: number; downloaded: number; links: string[] };
type LinkRow = Omit<SharedLink, "at" | "lastSeenAt"> & { at: Date; last_seen: Date | null };

export async function listVisitors(req: NextRequest): Promise<VisitorsView> {
  const own = visitorId(req);
  const [visitors, links] = await Promise.all([
    sql<VisitorRow>(
      `SELECT v.id, n.name, v.device, v.first_seen, v.last_seen,
         (SELECT count(*) FROM views WHERE visitor_id = v.id)::int AS viewed,
         (SELECT count(*) FROM reactions WHERE visitor_id = v.id)::int AS reacted,
         (v.uploaded_before + (SELECT count(*) FROM uploads WHERE visitor_id = v.id))::int AS uploaded,
         (v.downloaded_before + (SELECT coalesce(sum(files), 0) FROM downloads WHERE visitor_id = v.id))::int AS downloaded,
         ARRAY(SELECT l.name FROM link_opens o JOIN links l ON l.id = o.link_id WHERE o.visitor_id = v.id ORDER BY o.opened_at) AS links
       FROM visitors v JOIN visitor_names n USING (id) ORDER BY v.last_seen DESC LIMIT 1000`,
    ),
    // Two browsers of one person can open the same photo, which is still one photo.
    sql<LinkRow>(
      `SELECT l.id, l.name, l.created_at AS at, maker.name AS by, coalesce(l.made_by = $1, false) AS own, used.*,
         (SELECT count(DISTINCT item_id) FROM views WHERE visitor_id = ANY(used.ids))::int AS viewed,
         (SELECT count(DISTINCT item_id) FROM reactions WHERE visitor_id = ANY(used.ids))::int AS reacted,
         (used.uploaded_before + (SELECT count(*) FROM uploads WHERE visitor_id = ANY(used.ids)))::int AS uploaded,
         (used.downloaded_before + (SELECT coalesce(sum(files), 0) FROM downloads WHERE visitor_id = ANY(used.ids)))::int AS downloaded,
         ARRAY(SELECT DISTINCT f.name FROM folders f WHERE f.visitor_id = ANY(used.ids)) AS folders
       FROM links l LEFT JOIN visitor_names maker ON maker.id = l.made_by
       CROSS JOIN LATERAL (
         SELECT count(*)::int AS browsers, max(v.last_seen) AS last_seen, coalesce(array_agg(v.id), '{}') AS ids,
           coalesce(sum(v.uploaded_before), 0) AS uploaded_before, coalesce(sum(v.downloaded_before), 0) AS downloaded_before
         FROM link_opens o JOIN visitors v ON v.id = o.visitor_id WHERE o.link_id = l.id
       ) used ORDER BY l.created_at DESC`,
      [own],
    ),
  ]);
  const online = currentPresence();
  const rows = visitors.map(({ id, first_seen, last_seen, ...v }) => {
    const p = online.get(id);
    return {
      ...v, key: id.slice(0, 8), own: id === own, firstSeenAt: first_seen.toISOString(), lastSeenAt: last_seen.toISOString(),
      doing: p ? (p.left ? "uploading" as const : p.view === "gallery" ? "viewing" as const : "online" as const) : null, left: p?.left ?? 0,
    };
  });
  return {
    online: rows.filter((r) => r.doing).length,
    viewing: rows.filter((r) => r.doing === "viewing").length,
    uploading: rows.filter((r) => r.doing === "uploading").length,
    left: rows.reduce((sum, r) => sum + r.left, 0),
    visitors: rows,
    links: links.map(({ id, name, at, by, own, browsers, last_seen, viewed, reacted, uploaded, downloaded, folders }) => ({ id, name, at: at.toISOString(), by, own, browsers, lastSeenAt: last_seen?.toISOString() ?? null, viewed, reacted, uploaded, downloaded, folders })),
  };
}
