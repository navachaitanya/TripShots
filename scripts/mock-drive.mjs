// A small in-memory stand-in for Google Drive, for local testing only.
// Fails every 7th chunk with 503, and keeps only part of every 5th, to exercise resuming.
import { createServer } from "node:http";
import { randomUUID, createHash } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";

const PORT = 4010;
const HOST = process.env.MOCK_HOST ?? "127.0.0.1";
const BASE = process.env.MOCK_BASE ?? `http://127.0.0.1:${PORT}`;
const FOLDER = "application/vnd.google-apps.folder";
const files = new Map();
const sessions = new Map();
let chunks = 0;
const SEED_DATA = Buffer.alloc(3_400_000, "tripshots");

/** Draws a small landscape as a PNG, to stand in for a photo. */
function drawPreview(seed) {
  const W = 480, H = 360;
  const palettes = [[[242, 195, 139], [201, 120, 74], [61, 74, 58]], [[207, 224, 210], [111, 154, 124], [36, 64, 47]], [[240, 217, 181], [168, 107, 67], [74, 47, 37]], [[223, 227, 214], [138, 154, 114], [57, 69, 47]]];
  const [sky, far, near] = palettes[seed % palettes.length];
  const ridge = (x, base, size, k) => base - size * Math.abs(Math.sin(x / 90 + seed * k) + 0.4 * Math.sin(x / 37 + seed));
  const sun = 80 + ((seed * 97) % 320);
  const raw = Buffer.alloc(H * (W * 3 + 1));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const color = y > ridge(x, 320, 70, 1.7) ? near : y > ridge(x, 250, 90, 0.9) ? far : (x - sun) ** 2 + (y - 80) ** 2 < 780 ? [255, 246, 223] : sky;
      raw.set(color, y * (W * 3 + 1) + 1 + x * 3);
    }
  }
  const part = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(W, 0);
  header.writeUInt32BE(H, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), part("IHDR", header), part("IDAT", deflateSync(raw)), part("IEND", Buffer.alloc(0))]);
}
const previews = Array.from({ length: 12 }, (_, i) => drawPreview(i));

const add = (f) => (files.set(f.id, { createdTime: new Date().toISOString(), trashed: false, ...f }), files.get(f.id));
["Coorg Monsoon Weekend", "Goa December", "Hampi Ruins and Boulders", "Ladakh Road Trip 2026", "Munnar"].forEach((name, i) =>
  add({ id: `folder-${i + 1}`, name, mimeType: FOLDER, parents: ["root-folder"] }));
add({ id: "private-file", name: "private.jpg", mimeType: "image/jpeg", parents: ["other-folder"], data: Buffer.from("secret") });

const people = ["Asha", "Ravi Kumar", "Meera", null];
people.forEach((name, i) => name && add({ id: `person-${i}`, name, mimeType: FOLDER, parents: ["folder-4"] }));
for (let i = 0; i < 75; i++) {
  add({
    id: `seed-photo-${i}`, name: `IMG_${2000 + i}.HEIC`, mimeType: "image/heif", parents: [people[i % 4] ? `person-${i % 4}` : "folder-4"], size: "3400000", scene: i,
    createdTime: new Date(Date.now() - i * 2.2e6 - (i > 11 ? 8.64e7 : 0)).toISOString(),
    ...(people[i % 4] && { appProperties: { uploader: people[i % 4] } }), data: SEED_DATA,
    // Taken in another order than uploaded.
    ...(i % 5 && { imageMediaMetadata: { time: `2026:12:${String(1 + (i * 7) % 28).padStart(2, "0")} 10:00:${String(i % 60).padStart(2, "0")}` } }),
  });
}

const view = ({ data, scene: s, ...f }) => ({ ...f, ...(data && { sha256Checksum: createHash("sha256").update(data).digest("hex") }), ...(s !== undefined && { thumbnailLink: `${BASE}/thumb/${f.id}=s220` }) });
const read = async (req) => { const parts = []; for await (const c of req) parts.push(c); return Buffer.concat(parts); };

createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  const send = (status, body, headers = {}) => res.writeHead(status, { "Content-Type": "application/json", ...headers }).end(body === null ? undefined : JSON.stringify(body));
  if (url.pathname === "/authorize") {
    // A pretend sign-in page: choose who you are.
    const accounts = [["owner@example.test", "Demo Owner"], ["asha@example.test", "Asha"], ["ravi@example.test", "Ravi Kumar"]];
    const links = accounts.map(([email, name]) => {
      const back = new URL(url.searchParams.get("redirect_uri"));
      if (back.hostname !== "localhost") return "";
      back.searchParams.set("state", url.searchParams.get("state"));
      back.searchParams.set("code", Buffer.from(JSON.stringify({ email, name, nonce: url.searchParams.get("nonce"), aud: url.searchParams.get("client_id") })).toString("base64url"));
      return `<p><a href="${back.href.replaceAll("&", "&amp;")}">${name} (${email})</a></p>`;
    });
    return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>Demo sign-in</title><h1>TripShots demo sign-in</h1><p>This is not Google. Choose a pretend account:</p>${links.join("")}`);
  }
  if (url.pathname === "/token") {
    const form = new URLSearchParams((await read(req)).toString());
    if (form.get("grant_type") !== "authorization_code") return send(200, { access_token: "mock", expires_in: 3600 });
    const claims = { iss: "https://accounts.google.com", exp: Date.now() / 1000 + 600, email_verified: true, ...JSON.parse(Buffer.from(form.get("code"), "base64url").toString()) };
    return send(200, { id_token: `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x` });
  }
  if (url.pathname.startsWith("/session/")) {
    const s = sessions.get(url.pathname.split("/")[2]);
    const body = await read(req);
    if (!s) return send(404, {});
    const range = req.headers["content-range"];
    const partial = () => send(308, null, s.data.length ? { Range: `bytes=0-${s.data.length - 1}` } : {});
    if (range.startsWith("bytes */")) return s.file ? send(200, view(s.file)) : partial();
    chunks++;
    if (chunks % 7 === 0) return send(503, {});
    const [, start, end, total] = range.match(/bytes (\d+)-(\d+)\/(\d+)/).map(Number);
    if (start !== s.data.length || end - start + 1 !== body.length) return send(400, {});
    const last = end + 1 === total;
    if (!last && body.length % 262144) return send(400, {});
    s.data = Buffer.concat([s.data, !last && chunks % 5 === 0 ? body.subarray(0, 262144) : body]);
    if (s.data.length < total) return partial();
    s.file = add({ id: `file-${randomUUID()}`, ...s.meta, size: String(total), data: s.data });
    console.log("stored", s.file.name, total, "sha256", createHash("sha256").update(s.data).digest("hex"), JSON.stringify(s.meta));
    return send(200, view(s.file));
  }
  if (req.headers.authorization !== "Bearer mock") return send(401, {});
  if (url.pathname === "/upload/drive/v3/files") {
    const id = randomUUID();
    sessions.set(id, { meta: JSON.parse(await read(req)), data: Buffer.alloc(0) });
    return send(200, null, { Location: `${BASE}/session/${id}` });
  }
  if (url.pathname.startsWith("/thumb/")) {
    const f = files.get(url.pathname.slice(7).replace(/=s\d+$/, ""));
    return res.writeHead(200, { "Content-Type": "image/png" }).end(previews[f.scene % previews.length]);
  }
  if (url.pathname === "/drive/v3/about") return send(200, { storageQuota: { limit: "16106127360", usage: "9663676416" } });
  if (req.method === "PATCH") {
    const f = files.get(url.pathname.split("/").pop());
    return f ? send(200, view(Object.assign(f, JSON.parse(await read(req))))) : send(404, {});
  }
  if (url.pathname === "/drive/v3/files" && req.method === "POST") {
    return send(200, view(add({ id: `folder-${randomUUID()}`, ...JSON.parse(await read(req)) })));
  }
  if (url.pathname === "/drive/v3/files") {
    const q = url.searchParams.get("q");
    const parents = [...q.matchAll(/'([^']+)' in parents/g)].map((m) => m[1]);
    const name = q.match(/name = '(.*)'$/)?.[1].replace(/\\(.)/g, "$1");
    let found = [...files.values()].filter((f) => f.parents.some((id) => parents.includes(id)) && (q.includes(FOLDER) ? f.mimeType === FOLDER : f.mimeType !== FOLDER) && (!name || f.name === name));
    if (url.searchParams.get("orderBy")?.startsWith("createdTime")) found.sort((a, b) => b.createdTime.localeCompare(a.createdTime));
    const from = Number(url.searchParams.get("pageToken") ?? 0), size = Number(url.searchParams.get("pageSize"));
    return send(200, { files: found.slice(from, from + size).map(view), ...(found.length > from + size && { nextPageToken: String(from + size) }) });
  }
  const f = files.get(url.pathname.split("/").pop());
  if (!f) return send(404, {});
  if (!url.searchParams.has("alt")) return send(200, view(f));
  const m = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
  if (!m && f.name.startsWith("drop-")) {
    // Breaks off halfway, to exercise continuing a download.
    res.writeHead(200, { "Content-Type": f.mimeType, "Content-Length": f.data.length });
    return res.write(f.data.subarray(0, f.data.length >> 1), () => setTimeout(() => res.destroy(), 50));
  }
  if (!m) return res.writeHead(200, { "Content-Type": f.mimeType, "Content-Length": f.data.length }).end(f.data);
  const start = Number(m[1]), end = m[2] ? Math.min(Number(m[2]), f.data.length - 1) : f.data.length - 1;
  res.writeHead(206, { "Content-Type": f.mimeType, "Content-Length": end - start + 1, "Content-Range": `bytes ${start}-${end}/${f.data.length}` }).end(f.data.subarray(start, end + 1));
}).listen(PORT, HOST, () => console.log(`Mock Drive on ${BASE}`));
