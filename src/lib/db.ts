import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { DriveError } from "./drive";
import { DATA_DIR } from "./store";

/**
 * PostgreSQL holds who visited, viewed, reacted, uploaded and downloaded. Photos are in Google Drive, and the
 * settings that protect the site are in /data, so both keep working when the database does not.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE IF NOT EXISTS visitors (
  id text PRIMARY KEY,
  account text,                    -- name of the Google account or the personal passcode
  folder text,                     -- the folder this browser uploads to
  device text NOT NULL DEFAULT '',
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  uploaded_before integer NOT NULL DEFAULT 0,   -- counted before there was a database
  downloaded_before integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS visits (
  visitor_id text NOT NULL REFERENCES visitors ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS visits_visitor ON visits (visitor_id, at);
CREATE INDEX IF NOT EXISTS visits_at ON visits (at);
CREATE TABLE IF NOT EXISTS links (
  id text PRIMARY KEY,
  name text NOT NULL,
  made_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS link_opens (
  link_id text NOT NULL REFERENCES links ON DELETE CASCADE,
  visitor_id text NOT NULL REFERENCES visitors ON DELETE CASCADE,
  opened_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (link_id, visitor_id)
);
CREATE INDEX IF NOT EXISTS link_opens_visitor ON link_opens (visitor_id);
-- Views and reactions stay when a visitor is deleted, so the numbers under the photos do not change.
CREATE TABLE IF NOT EXISTS views (
  item_id text NOT NULL,
  visitor_id text NOT NULL,
  at timestamptz,
  PRIMARY KEY (item_id, visitor_id)
);
CREATE INDEX IF NOT EXISTS views_visitor ON views (visitor_id);
CREATE INDEX IF NOT EXISTS views_at ON views (at);
CREATE TABLE IF NOT EXISTS reactions (
  item_id text NOT NULL,
  visitor_id text NOT NULL,
  kind text NOT NULL,
  at timestamptz,
  PRIMARY KEY (item_id, visitor_id)
);
CREATE INDEX IF NOT EXISTS reactions_visitor ON reactions (visitor_id);
CREATE INDEX IF NOT EXISTS reactions_at ON reactions (at);
CREATE TABLE IF NOT EXISTS uploads (
  item_id text PRIMARY KEY,
  visitor_id text REFERENCES visitors ON DELETE SET NULL,
  folder text NOT NULL,
  name text NOT NULL,
  size bigint NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS uploads_visitor ON uploads (visitor_id);
CREATE INDEX IF NOT EXISTS uploads_at ON uploads (at);
CREATE TABLE IF NOT EXISTS downloads (
  visitor_id text NOT NULL REFERENCES visitors ON DELETE CASCADE,
  name text NOT NULL,
  files integer NOT NULL,
  size bigint NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS downloads_visitor ON downloads (visitor_id);
CREATE INDEX IF NOT EXISTS downloads_at ON downloads (at);
CREATE TABLE IF NOT EXISTS folders (
  visitor_id text NOT NULL REFERENCES visitors ON DELETE CASCADE,
  name text NOT NULL,
  at timestamptz,
  PRIMARY KEY (visitor_id, name)
);
-- File names that views and reactions were about, for the list of recent activity.
CREATE TABLE IF NOT EXISTS items (id text PRIMARY KEY, name text NOT NULL);
-- Someone who logs in is known best. After that the folder says more than a link, which can be passed on.
CREATE OR REPLACE VIEW visitor_names AS
  SELECT v.id, v.device, coalesce(v.account, v.folder, (
    SELECT l.name FROM link_opens o JOIN links l ON l.id = o.link_id WHERE o.visitor_id = v.id ORDER BY o.opened_at LIMIT 1
  )) AS name FROM visitors v;
`;

const shared = globalThis as typeof globalThis & { tripshotsDb?: { pool: Pool; ready: Promise<void> | null; failedAt: number } };

function db() {
  if (!shared.tripshotsDb) {
    const pool = new Pool({
      ...(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : { host: process.env.DB_SOCKET ?? "/var/run/postgresql", user: "tripshots", database: "tripshots" }),
      max: 10,
      connectionTimeoutMillis: 3000,
      statement_timeout: 10_000,
    });
    // Without this, a restart of the database would stop the whole app.
    pool.on("error", (error) => console.error("The database closed a connection:", error.message));
    shared.tripshotsDb = { pool, ready: null, failedAt: 0 };
  }
  return shared.tripshotsDb;
}

export async function transaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db().pool.connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    client.release();
    return result;
  } catch (error) {
    // A connection that cannot even roll back is not used again.
    await client.query("ROLLBACK").then(() => client.release(), (problem) => client.release(problem));
    throw error;
  }
}

async function prepare(): Promise<void> {
  await transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(7461)");
    await client.query(SCHEMA);
    await importOld(client);
  });
}

type OldVisitor = { id: string; name: string | null; account?: string | null; links?: string[]; folders?: string[]; uploaded?: number; downloaded?: number; device: string; firstSeenAt: string; lastSeenAt: string };
type OldData = { visitors: OldVisitor[]; links?: { id: string; name: string; by: string; at: string }[]; items: [string, string[], [string, string][]][] };

/** Takes over what earlier versions kept in social.json, once. The file stays as a backup. */
async function importOld(client: PoolClient): Promise<void> {
  if ((await client.query("SELECT 1 FROM meta WHERE key = 'imported'")).rowCount) return;
  let old: OldData;
  try {
    old = JSON.parse(await readFile(join(DATA_DIR, "social.json"), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.error("social.json cannot be read, so it is not imported:", (error as Error).message);
    return;
  }
  const rows = (table: string, columns: string, types: string, data: unknown[][]) =>
    data.length ? client.query(`INSERT INTO ${table} (${columns}) SELECT * FROM unnest(${types.split(",").map((t, i) => `$${i + 1}::${t}[]`).join(",")}) ON CONFLICT DO NOTHING`, types.split(",").map((_, i) => data.map((row) => row[i]))) : null;
  const known = new Set(old.visitors.map((v) => v.id));
  const links = new Set((old.links ?? []).map((l) => l.id));
  await rows("visitors", "id,account,folder,device,first_seen,last_seen,uploaded_before,downloaded_before", "text,text,text,text,timestamptz,timestamptz,int,int",
    old.visitors.map((v) => [v.id, v.account ?? null, v.name, v.device, v.firstSeenAt, v.lastSeenAt, v.uploaded ?? 0, v.downloaded ?? 0]));
  await rows("links", "id,name,made_by,created_at", "text,text,text,timestamptz", (old.links ?? []).map((l) => [l.id, l.name, l.by, l.at]));
  await rows("link_opens", "link_id,visitor_id,opened_at", "text,text,timestamptz",
    // The order in which links were opened decides the name, so it is kept.
    old.visitors.flatMap((v) => (v.links ?? []).filter((id) => links.has(id)).map((id, i) => [id, v.id, new Date(Date.parse(v.firstSeenAt) + i).toISOString()])));
  await rows("folders", "visitor_id,name", "text,text", old.visitors.flatMap((v) => (v.folders ?? []).map((name) => [v.id, name])));
  await rows("views", "item_id,visitor_id", "text,text", old.items.flatMap(([item, views]) => views.map((v) => [item, v])));
  await rows("reactions", "item_id,visitor_id,kind", "text,text,text", old.items.flatMap(([item, , reactions]) => reactions.map(([v, kind]) => [item, v, kind])));
  await client.query("INSERT INTO meta VALUES ('imported', $1)", [new Date().toISOString()]);
  console.log(`Imported ${known.size} visitors and the views and reactions of ${old.items.length} files into the database.`);
}

const RETRY_MS = 5000;

/** Runs one statement. Fails quickly while the database is away, so pages do not wait for it again and again. */
export async function sql<T extends QueryResultRow>(text: string, values: unknown[] = []): Promise<T[]> {
  const state = db();
  try {
    if (!state.ready) {
      if (Date.now() - state.failedAt < RETRY_MS) throw new Error("still away");
      state.ready = prepare();
      state.ready.catch(() => {
        state.ready = null;
        state.failedAt = Date.now();
      });
    }
    await state.ready;
    return (await state.pool.query<T>(text, values)).rows;
  } catch (error) {
    if ((error as Error).message !== "still away") console.error("The database could not answer:", (error as Error).message);
    throw new DriveError(503, "database", "Views and reactions are not available right now. Photos and uploads still work.");
  }
}
