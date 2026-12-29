// Checks a running demo: uploads through failures, compares every byte, and tries what must be refused.
// Usage: node scripts/smoke-test.mjs [address]      Run it against the demo only, because it adds files
// and switches settings on and off.
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { crc32 } from "node:zlib";

const site = process.argv[2] ?? "http://127.0.0.1:3101/TripShots/";
const api = new URL("api/", site).href;
let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${JSON.stringify(detail)}`}`);
  if (!ok) failed++;
};
const sha = (data) => createHash("sha256").update(data).digest("hex");
const request = async (path, init) => {
  const res = await fetch(api + path, { signal: AbortSignal.timeout(20_000), ...init });
  return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) };
};
const begin = (file) =>
  request("uploads", { method: "POST", body: JSON.stringify({ folderId: mine?.id, type: "", ...file }) });
const createFolder = (name, tripId = "folder-1") => request("folders", { method: "POST", body: JSON.stringify({ tripId, name }) });
let mine, shownPlan, converted;

const folders = await request("folders");
check("trips are listed", folders.body?.trips?.length > 0, folders);
if (!folders.body?.trips?.some((f) => f.id === "folder-1")) {
  console.error("This is not the demo, so nothing was uploaded.");
  process.exit(1);
}

const run = randomBytes(4).toString("hex");
const person = `Smoke ${run}`;
// The same name twice at once, and in other capitals, must give one folder.
const created = await Promise.all([createFolder(person), createFolder(`  ${person.toUpperCase()} `)]);
mine = created[0].body?.folder;
check("a person can create a folder", created[0].status === 200 && mine?.name === person, created[0]);
check("the same name gives the same folder", created[1].body?.folder?.id === mine?.id, created[1]);
check("the new folder is listed in its trip", (await request("folders")).body.trips.find((t) => t.id === "folder-1").people.some((p) => p.id === mine.id));
check("folders need a name", (await createFolder(" / ")).status === 400);
check("folders outside the trips cannot be created", (await createFolder("x", "other-folder")).status === 404);
check("folders inside a person's folder cannot be created", (await createFolder("x", mine.id)).status === 400);
for (const [name, size] of [[`it's ${run}.HEIC`, 70_001], [`${run}.MOV`, 12 * 1024 * 1024 + 7]]) {
  const data = randomBytes(size);
  const headers = { "x-upload-ticket": (await begin({ name, size })).body.ticket };
  let offset = 0, item, interruptions = 0;
  while (!item && interruptions < 20) {
    const sent = await request("uploads", {
      method: "PUT", headers: { ...headers, "x-upload-offset": String(offset) }, body: data.subarray(offset, offset + 1024 * 1024),
    });
    if (sent.status !== 200) interruptions++;
    const state = sent.status === 200 ? sent.body : (await request("uploads", { headers })).body;
    if (state.done) item = state.item;
    else offset = state.received;
  }
  check(`${name} uploads (${interruptions} interruptions)`, Boolean(item) && item.uploader === person, item);
  if (!item) continue;
  const saved = await fetch(`${api}media/${item.id}?download`);
  const back = Buffer.from(await saved.arrayBuffer());
  check(`${name} says its size, so browsers can show progress`, Number(saved.headers.get("content-length")) === size && !saved.headers.has("x-file-size"));
  check(`${name} comes back identical`, sha(back) === sha(data));
  const part = await fetch(`${api}media/${item.id}`, { headers: { Range: "bytes=100-199" } });
  check(`${name} supports seeking`, part.status === 206 && (await part.arrayBuffer()).byteLength === 100, part.status);
  check(`${name} is checked before it is stored twice`, (await begin({ name, size })).body.needsChecksum && (await begin({ name, size, sha: sha(data) })).body.duplicate?.name === name);
}

{
  const send = async (file, data) => {
    const started = (await begin({ size: data.length, ...file })).body;
    let item;
    for (let i = 0; i < 5 && started.ticket && !item; i++) item = (await request("uploads", { method: "PUT", headers: { "x-upload-ticket": started.ticket, "x-upload-offset": "0" }, body: data })).body?.item;
    return { ...started, item };
  };
  const previous = mine;
  mine = (await createFolder(`Names ${run}`, "folder-2")).body.folder;
  const [a, b, c] = [randomBytes(900), randomBytes(901), randomBytes(902)];
  const three = await Promise.all([a, b, c].map((data, i) => send({ name: i ? "photo.JPG" : "Photo.jpg", key: `k${i}` }, data)));
  const names = three.map((t) => t.item?.name.toLowerCase()).sort();
  check("different files with one name get -1 and -2, also at the same time", JSON.stringify(names) === '["photo-1.jpg","photo-2.jpg","photo.jpg"]', names);
  check("the same upload keeps its name when it starts again", (await begin({ name: "new.jpg", size: 5, key: "same" })).body.name === "new.jpg" && (await begin({ name: "new.jpg", size: 5, key: "same" })).body.name === "new.jpg" && (await begin({ name: "new.jpg", size: 5, key: "other" })).body.name === "new-1.jpg");
  const replaced = await send({ name: "Beach.jpg", sha: sha(a), onDuplicate: "replace" }, a);
  check("replacing an identical file gives it the new name", replaced.replaced?.name === "Beach.jpg" && replaced.replaced.id === three[0].item.id, replaced);
  check("keeping both stores a second copy", (await send({ name: "Beach.jpg", sha: sha(a), onDuplicate: "keep" }, a)).item?.name === "Beach-1.jpg");
  check("a file with other contents cannot be renamed this way", Boolean((await begin({ name: "x.jpg", size: 900, sha: sha(b), onDuplicate: "replace" })).body.ticket));
  check("nothing was lost", (await request(`items?folder=${mine.id}`)).body.items.length === 4);
  const elsewhere = mine;
  mine = (await createFolder(`Other ${run}`, "folder-2")).body.folder;
  check("the same file and name are fine in another folder", (await send({ name: "Beach.jpg", sha: sha(a) }, a)).item?.name === "Beach.jpg" && elsewhere.id !== mine.id);
  mine = previous;
}

{
  const previous = mine;
  mine = (await createFolder(`Sorted ${run}`, "folder-3")).body.folder;
  const files = [["IMG_10.jpg", 500], ["img_9.jpg", 900], ["20261220_143001.mp4", 700], ["VID-20261224-WA0003.mp4", 100], ["beach.png", 300], ["20260231_9.jpg", 200]];
  for (const [name, size] of files) {
    const data = randomBytes(size);
    const { ticket } = (await begin({ name, size, lastModified: Date.UTC(2026, 11, 22) })).body;
    for (let i = 0, done; i < 5 && !done; i++) done = (await request("uploads", { method: "PUT", headers: { "x-upload-ticket": ticket, "x-upload-offset": "0" }, body: data })).body?.done;
  }
  const order = async (sort) => (await request(`items?folder=${mine.id}&sort=${sort}`)).body.items.map((i) => i.name);
  const sameAs = (list, indexes) => JSON.stringify(list) === JSON.stringify(indexes.map((i) => files[i][0]));
  const results = { "size-asc": [3, 5, 4, 0, 2, 1], "size-desc": [1, 2, 0, 4, 5, 3], "name-asc": [2, 5, 4, 1, 0, 3].sort((a, b) => files[a][0].localeCompare(files[b][0], undefined, { numeric: true, sensitivity: "base" })), "namedate-asc": [2, 3] , "taken-asc": [2], "added-asc": [0, 1, 2, 3, 4, 5] };
  for (const [sort, wanted] of Object.entries(results)) {
    const got = await order(sort);
    check(`sorting by ${sort}`, got.length === 6 && sameAs(got.slice(0, wanted.length), wanted), got);
  }
  const numbers = await order("number-asc"), down = await order("number-desc"), types = await order("type-asc");
  check("sorting by number puts files without one last", numbers.indexOf("VID-20261224-WA0003.mp4") === 0 && numbers.indexOf("img_9.jpg") < numbers.indexOf("IMG_10.jpg") && numbers.at(-1) === "beach.png" && down.at(-1) === "beach.png", [numbers, down]);
  check("sorting by type puts photos before videos", types.slice(4).every((n) => n.endsWith(".mp4")) && types[3] === "beach.png", types);
  const taken = (await request("items?folder=folder-4&sort=taken-desc")).body;
  const rest = (await request(`items?folder=folder-4&sort=taken-desc&page=${taken.nextPageToken}`)).body;
  const dates = [...taken.items, ...rest.items].map((i) => i.date);
  check("the date taken is sorted across pages without gaps", new Set([...taken.items, ...rest.items].map((i) => i.id)).size === 75 && dates.every((d, i) => d && (!i || d <= dates[i - 1])), dates.slice(0, 5));
  mine = previous;
}

const countOf = async () => (await request("counts")).body?.counts?.[mine.id];
check("photos and videos are counted per folder", JSON.stringify(await countOf()) === JSON.stringify({ photos: 1, videos: 1 }), await countOf());

// ---- ZIP downloads ----

/** Reads a ZIP file from its directory at the end, like an unpacking program. */
function unzip(data) {
  const end = data.length - 22, files = new Map();
  if (data.readUInt32LE(end) !== 0x06054b50) return files;
  let at = data.readUInt32LE(end + 16);
  for (let n = data.readUInt16LE(end + 10); n > 0; n--) {
    const [crc, size, name, extra, offset] = [data.readUInt32LE(at + 16), data.readUInt32LE(at + 24), data.readUInt16LE(at + 28), data.readUInt16LE(at + 30), data.readUInt32LE(at + 42)];
    const start = offset + 30 + data.readUInt16LE(offset + 26) + data.readUInt16LE(offset + 28);
    const content = data.subarray(start, start + size);
    files.set(data.toString("utf8", at + 46, at + 46 + name), { content, intact: crc32(content) === crc });
    at += 46 + name + extra;
  }
  return files;
}
const plan = (body) => request("downloads", { method: "POST", body: JSON.stringify(body) });
async function fetchZip(id, part = 1) {
  const res = await fetch(`${api}downloads/${id}?part=${part}`, { signal: AbortSignal.timeout(60_000) });
  const data = Buffer.from(await res.arrayBuffer());
  return { files: unzip(data), sizeRight: Number(res.headers.get("content-length")) === data.length, name: decodeURIComponent(res.headers.get("content-disposition") ?? "") };
}
{
  const store = async (name, data) => {
    const { ticket } = (await begin({ name, size: data.length })).body;
    for (let i = 0; i < 5; i++) {
      const sent = await request("uploads", { method: "PUT", headers: { "x-upload-ticket": ticket, "x-upload-offset": "0" }, body: data });
      if (sent.body?.done) return sent.body.item;
    }
  };
  const dropped = randomBytes(3_000_000);
  const item = await store(`drop-${run}.jpg`, dropped);
  check("a new upload is counted at once", (await countOf())?.photos === 2, await countOf());
  const folder = (await plan({ folderId: mine.id })).body;
  const zipped = await fetchZip(folder.id);
  const path = (name) => `Coorg Monsoon Weekend/${person}/${name}`;
  check("a folder downloads as one ZIP file", folder.parts.length === 1 && zipped.files.size === 3 && zipped.sizeRight && zipped.name.endsWith(`Coorg Monsoon Weekend - ${person}.zip`), [folder.parts, [...zipped.files.keys()], zipped.sizeRight, zipped.name]);
  check("everything in it is intact", [...zipped.files.values()].every((f) => f.intact));
  check("a broken connection to Drive is continued", sha(zipped.files.get(path(`drop-${run}.jpg`))?.content ?? "") === sha(dropped));
  const some = (await plan({ folderId: "folder-1", ids: [item.id, item.id] })).body;
  check("a selection holds only what was selected", (await fetchZip(some.id)).files.size === 1);
  const whole = (await plan({ folderId: "folder-4" })).body;
  const names = [...(await fetchZip(whole.id)).files.keys()];
  check("all folders download with a folder per person", names.length >= 75 && names.some((n) => n.startsWith("Ladakh Road Trip 2026/Asha/")) && names.some((n) => /^Ladakh Road Trip 2026\/[^/]+$/.test(n)), names.slice(0, 4));
  check("files outside the trips cannot be put in a ZIP", (await plan({ folderId: "folder-1", ids: ["private-file"] })).status === 404 && (await plan({ folderId: "other-folder" })).status === 404);
  check("odd download requests are refused", (await plan({ folderId: "folder-1", ids: [] })).status === 400 && (await plan({ folderId: "folder-1", ids: [1] })).status === 400 && (await request("downloads/nothing")).status === 410);
  shownPlan = some.id;
}

check("files outside the trips are refused", (await request("media/private-file")).status === 404);
check("folders outside the trips are refused", (await request("items?folder=other-folder")).status === 404);
check("other file types are refused", (await begin({ name: "a.txt", size: 5 })).status === 400);
check("SVG files are refused", (await begin({ name: "a.svg", size: 5, type: "image/svg+xml" })).status === 400);
check("uploads need a person's folder", (await begin({ name: "a.jpg", size: 5, folderId: "folder-1" })).status === 400);
const inTrip = (await request("items?folder=folder-1")).body.items.filter((i) => i.uploader === person).length;
const inFolder = (await request(`items?folder=${mine.id}`)).body.items.length;
check("uploads show in the person's folder and in the trip", inTrip === 3 && inFolder === 3, { inTrip, inFolder });
check("forged tickets are refused", (await request("uploads", { headers: { "x-upload-ticket": "abcd" } })).status === 410);
check("nothing can be deleted", (await request("media/private-file", { method: "DELETE" })).status === 405);
check("the page loads", (await fetch(site)).status === 200);

// ---- Passcode, Google sign-in and the admin page ----

/** Remembers cookies like a browser. */
function visitor(address = "10.0.0.1") {
  const jar = new Map();
  return async (path, { method = "GET", body, headers } = {}) => {
    const res = await fetch(new URL(path, api), {
      method, redirect: "manual", signal: AbortSignal.timeout(20_000), body: body && JSON.stringify(body),
      headers: { "x-real-ip": address, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...headers },
    });
    for (const line of res.headers.getSetCookie()) {
      const [, name, value] = line.match(/^([^=]+)=([^;]*)/);
      if (value) jar.set(name, value); else jar.delete(name);
      if (!/HttpOnly; SameSite=Lax/.test(line)) check(`cookie ${name} is protected`, false, line);
    }
    return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) };
  };
}
const statuses = async (visit) => {
  const upload = { method: "POST", body: { folderId: mine.id, name: `${run}.jpg`, size: 5 } };
  const calls = [["counts"], ["folders"], ["items?folder=folder-1"], [`media/${sample.id}`], [`preview/${sample.id}`], ["folders", { method: "POST", body: { tripId: "folder-1", name: person } }], ["uploads", upload], ["uploads"], ["uploads", { method: "PUT" }], ["admin"], ["admin", { method: "PATCH", body: { uploads: true } }], ["admin/members", { method: "PUT", body: { email: "x@example.test", role: "admin" } }]];
  const result = [];
  for (const [path, init] of calls) result.push((await visit(path, init)).status);
  return result;
};
// ---- Views, reactions, visitors and playable copies ----

const sample = (await request(`items?folder=${mine.id}`)).body.items[0];
const friend = visitor("10.0.0.21"), other2 = visitor("10.0.0.22");
const social = (who, body, id = sample.id) => who(`social/${id}`, { method: "POST", body });
check("views need a visitor cookie", (await social(visitor(), { view: true })).status === 400);
for (const who of [friend, other2]) await who("session");
await social(friend, { view: true });
await social(friend, { view: true });
check("a browser counts as one view", (await social(other2, { view: true })).body.views === 2);
await social(friend, { reaction: "like" });
await social(friend, { reaction: "heart" });
const reacted = (await social(other2, { reaction: "heart" })).body;
check("one reaction per browser, which can be changed", JSON.stringify(reacted.reactions) === '{"heart":2}' && reacted.mine === "heart", reacted);
check("a reaction can be taken back", (await social(friend, { reaction: null })).body.reactions.heart === 1);
check("odd reactions and other files are refused", (await social(friend, { reaction: "<b>" })).status === 400 && (await social(friend, { view: true }, "private-file")).status === 404);
const listed = (await other2(`items?folder=${mine.id}`)).body.items.find((i) => i.id === sample.id).social;
check("the gallery shows views and reactions", listed.views === 2 && listed.reactions.heart === 1 && listed.mine === "heart", listed);
const activity = (who, body) => who("activity", { method: "POST", body });
await activity(friend, { view: "upload", folderId: mine.id, left: 7 });
await activity(other2, { view: "gallery", left: 0 });
{
  const data = await readFile(new URL("sample.avi", import.meta.url));
  const { ticket } = (await begin({ name: `${run}.avi`, size: data.length })).body;
  let item;
  for (let i = 0; i < 5 && !item; i++) item = (await request("uploads", { method: "PUT", headers: { "x-upload-ticket": ticket, "x-upload-offset": "0" }, body: data })).body?.item;
  let copy;
  for (let i = 0; i < 40 && !["ready", "failed"].includes(copy?.state); i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, 500));
    copy = (await request(`playable/${item.id}`, { method: "POST" })).body;
  }
  check("an old video format gets a playable copy", copy.state === "ready", copy);
  const part = await fetch(`${api}playable/${item.id}/file`, { headers: { Range: "bytes=4-7" } });
  check("the copy is an MP4 that supports seeking", part.status === 206 && (await part.text()) === "ftyp" && part.headers.get("content-length") === "4", part.status);
  let small;
  for (let i = 0; i < 40 && !["ready", "failed"].includes(small?.state); i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, 500));
    small = (await request(`playable/${item.id}?small`, { method: "POST" })).body;
  }
  const sent = await fetch(`${api}playable/${item.id}/file?small&share`);
  check("a video gets a smaller copy for sharing", small.state === "ready" && sent.status === 200 && (await sent.arrayBuffer()).byteLength > 500, small);
  check("copies are only made of videos in the trips", (await request(`playable/${sample.id}`, { method: "POST" })).status === (sample.kind === "video" ? 200 : 400) && (await request("playable/private-file", { method: "POST" })).status === 404);
  converted = item;
}

// ---- Who it was, and named links ----

const [sharer, ravi] = [visitor("10.0.0.31"), visitor("10.0.0.32")];
const linkId = randomBytes(9).toString("base64url");
const share = (who, body) => who("links", { method: "POST", body });
{
  check("a named link needs a visitor cookie", (await share(visitor(), { id: linkId, name: "Ravi" })).status === 400);
  for (const who of [sharer, ravi]) await who("session");
  check("a link can be made for a person", (await share(sharer, { id: linkId, name: `Ravi ${run}` })).status === 200);
  check("a link cannot be taken over or be odd", (await share(ravi, { id: linkId, name: "Me" })).status === 409 && (await share(sharer, { id: "<b>", name: "X" })).status === 400 && (await share(sharer, { id: linkId, name: " " })).status === 400);
  await activity(sharer, { view: "gallery", link: linkId });
  await activity(ravi, { view: "gallery", link: linkId });
  await activity(ravi, { view: "gallery", link: "unknown-link" });
  await social(ravi, { view: true });
  await social(ravi, { reaction: "wow" });
  const get = async (path, range) => (await ravi(path, { headers: range && { range } })).status;
  await get(`media/${sample.id}?download`);
  await get(`media/${sample.id}?download`, "bytes=100-");
  await get(`media/${sample.id}`);
  const zip = (await ravi("downloads", { method: "POST", body: { folderId: mine.id } })).body;
  await get(`downloads/${zip.id}?part=1`);
  await ravi("folders", { method: "POST", body: { tripId: "folder-2", name: `Made ${run}` } });
  await ravi("folders", { method: "POST", body: { tripId: "folder-1", name: person } });
  const who = (await ravi(`social/${sample.id}`)).body;
  const me = who.people.find((p) => p.own);
  check("the list shows who viewed and reacted", who.others === 0 && me?.name === `Ravi ${run}` && me.reaction === "wow" && who.people.some((p) => p.name === person) && who.people.length === 3, who);
  check("the list holds no ids", JSON.stringify(Object.keys(me).sort()) === '["device","name","own","reaction"]', me);
  check("the list is only for files in the trips", (await ravi("social/private-file")).status === 404);
}

const owner = visitor("10.0.0.9");
check("the admin page needs a sign-in", (await owner("admin")).status === 403);
check("a wrong admin password is refused", (await owner("admin/session", { method: "POST", body: { username: "superadmin", password: "wrong" } })).status === 403);
check("a wrong admin username is refused", (await owner("admin/session", { method: "POST", body: { username: "admin", password: "demo-admin-password" } })).status === 403);
check("the superadmin can sign in", (await owner("admin/session", { method: "POST", body: { username: "superadmin", password: "demo-admin-password" } })).status === 200);
const before = (await owner("admin")).body;
check("everything starts switched off", !before.passcode.enabled && !before.google.enabled && !before.captcha.enabled && before.uploads, before);
const stats = (await owner("admin/stats?fresh")).body;
const mineStats = stats?.people.find((p) => p.name === person);
check("uploads are counted per person", mineStats?.photos === 2 && mineStats.videos === 2 && mineStats.photoBytes === 3_070_001 && mineStats.videoBytes === 12 * 1024 * 1024 + 7 + converted.size && Boolean(mineStats.lastUpload), mineStats);
const sum = (key) => stats.people.reduce((n, p) => n + p[key], 0);
check("the totals match the people", ["photos", "videos", "photoBytes", "videoBytes"].every((key) => stats.total[key] === sum(key)), stats.total);
check("files are counted once each", stats.total.photos >= 76 && stats.people.some((p) => p.name === null && p.photos === 18), stats.total);
const visitors = (await owner("admin/visitors")).body;
{
  const make = (name) => owner("admin/trips", { method: "POST", body: { name } });
  const [one, two] = await Promise.all([make(`Zanskar ${run}`), make(`  ZANSKAR ${run} `)]);
  check("a trip is created once, also when sent twice", [one.status, two.status].sort().join() === "200,400", [one.body, two.body]);
  const trip = (one.status === 200 ? one : two).body.trip;
  check("the new trip is listed for everyone", (await request("folders")).body.trips.some((t) => t.id === trip.id));
  check("a person can add a folder to the new trip", (await createFolder(person, trip.id)).status === 200);
  check("a trip needs a name", (await make(" / ")).status === 400);
  const rename = (who, id, name) => who("admin/trips", { method: "PATCH", body: { id, name } });
  const folder = (await createFolder(`Old ${run}`, trip.id)).body.folder;
  await owner("admin/members", { method: "PUT", body: { email: "y@example.test", role: "viewer", folder: `Old ${run}` } });
  check("a trip can be renamed", (await rename(owner, trip.id, `Leh ${run}`)).status === 200 && (await request("folders")).body.trips.some((t) => t.id === trip.id && t.name === `Leh ${run}`));
  check("a trip cannot take the name of another", (await rename(owner, trip.id, "munnar")).body.code === "exists");
  check("a folder can be renamed, and the linked account follows", (await rename(owner, folder.id, `New ${run}`)).body.trips.find((t) => t.id === trip.id).people.some((p) => p.name === `New ${run}`) && (await owner("admin")).body.members.find((m) => m.email === "y@example.test").folder === `New ${run}`);
  check("a folder cannot take the name of another", (await rename(owner, folder.id, person)).body.code === "exists");
  check("only trips and their folders can be renamed", (await rename(owner, "other-folder", "x")).status === 404 && (await rename(visitor("10.0.0.66"), trip.id, "x")).status === 403);
  await owner("admin/members", { method: "DELETE", body: { email: "y@example.test" } });

  const amounts = ["photos", "videos", "photoBytes", "videoBytes"];
  const add = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
  check("the trips add up to the total", amounts.every((k) => add(stats.byTrip, k) === stats.total[k]));
  check("the folders add up to each person", stats.people.every((p) => amounts.every((k) => add(p.places, k) === p[k])));
  for (const v of visitors.visitors.slice(0, 5)) {
    const did = (await owner(`admin/activity?visitor=${v.key}`)).body;
    check(`the details match the numbers of ${v.name ?? "a visitor"}`, did.viewed.length === v.viewed && did.reacted.length === v.reacted && did.uploaded.length === v.uploaded && add(did.downloaded, "files") === v.downloaded, [v, did]);
  }
  check("only admins see details", (await visitor("10.0.0.67")(`admin/activity?visitor=${visitors.visitors[0].key}`)).status === 403 && (await owner("admin/activity")).status === 400);
  check("visitors cannot create trips", (await visitor("10.0.0.65")("admin/trips", { method: "POST", body: { name: "No" } })).status === 403);
}
const busy = visitors.visitors.find((v) => v.name === person);
check("the admin sees who is viewing and uploading", busy?.doing === "uploading" && busy.left === 7 && visitors.uploading >= 1 && visitors.viewing >= 1, visitors);
{
  const inFolderNow = (await request(`items?folder=${mine.id}`)).body.items.length;
  const link = visitors.links.find((l) => l.id === linkId);
  check("the admin sees what was done through a link", link?.browsers === 1 && link.viewed === 1 && link.reacted === 1 && link.downloaded === 1 + inFolderNow && link.uploaded === 0 && link.folders.join() === `Made ${run}`, [link, inFolderNow]);
  check("only admins can remove links", (await ravi("admin/links", { method: "DELETE", body: { id: linkId } })).status === 403);
  await owner("admin/links", { method: "DELETE", body: { id: linkId } });
  check("a removed link takes its name away", (await ravi(`social/${sample.id}`)).body.people.find((p) => p.own).name === null);
}
{
  // An upload that is half done, an open video and a slow download must show on the live page.
  const watcher = visitor("10.0.0.51");
  await watcher("session");
  const big = 20 * 1024 * 1024;
  const half = (await begin({ name: `live-${run}.mp4`, size: big })).body;
  let sent;
  for (let i = 0; i < 5 && !sent?.body?.received; i++) sent = await request("uploads", { method: "PUT", headers: { "x-upload-ticket": half.ticket, "x-upload-offset": "0" }, body: randomBytes(8 * 1024 * 1024) });
  await activity(watcher, { view: "upload", folderId: mine.id, left: 3, total: 10, failed: 2, bytesLeft: 5000, item: converted.id, playing: true });
  await social(watcher, { view: true });
  const slow = await fetch(`${api}downloads/${(await plan({ folderId: "folder-1" })).body.id}?part=1`);
  const reader = slow.body.getReader();
  await reader.read();
  const live = (await owner("admin/live")).body;
  const file = live.uploads.flatMap((u) => u.files).find((f) => f.name === `live-${run}.mp4`);
  check("the live page shows an upload with its progress", file?.received === 8 * 1024 * 1024 && file.size === big && !file.stalled && live.up > 0, live.uploads);
  check("the live page shows how far a person is", live.uploads.some((u) => u.name === person && u.total === 10 && u.left === 3 && u.failed === 2), live.uploads);
  check("the live page shows who plays a video", live.watching.some((w) => w.name === person && w.file === converted.name && w.kind === "video" && w.playing), live.watching);
  check("the live page shows a download", live.downloads.some((d) => d.files > 1 && d.sent > 0 && d.sent < d.size), live.downloads);
  check("the live page lists recent activity", ["visited", "viewed", "reacted", "folder", "downloaded"].every((what) => live.events.some((e) => e.what === what)), live.events);
  check("the live page shows free space", live.drive?.limit > live.drive?.used && live.disk?.total > 0, [live.drive, live.disk]);
  check("the live page holds no visitor ids", !JSON.stringify(live).includes('"visitor"'));
  const status = await request("status");
  check("the server can tell that people are busy", status.body?.busy === true && /[1-9] uploading.*1 downloading, 1 playing/.test(status.body.text) && live.workload.playing === 1, status.body);
  check("the status is not given to the outside", (await request("status", { headers: { "x-real-ip": "10.0.0.1" } })).status === 404);
  await reader.cancel();
  await activity(watcher, { view: "gallery", left: 0, item: "private-file" });
  await new Promise((resolve) => setTimeout(resolve, 500));
  const after = (await owner("admin/live")).body;
  check("a stopped download leaves the live page", after.downloads.length === 0, after.downloads);
  check("files outside the trips are not shown as open", !after.watching.some((w) => w.name === person), after.watching);
  check("the live page is for admins", (await watcher("admin/live")).status === 403);
}
const signedIn = async () => (await owner("admin/sessions")).body.sessions;
check("the superadmin is listed as logged in", (await signedIn()).some((s) => s.own && s.kind === "owner"));
const set = async (body) => {
  const result = await owner("admin", { method: "PATCH", body });
  if (result.status >= 500) check(`settings can be saved: ${JSON.stringify(body)}`, false, result.body);
  return result;
};
try {
  // Downloads per folder
  const allow = (who, id, allowed) => who("admin/downloads", { method: "PATCH", body: { id, allowed } });
  const viewer = visitor("10.0.0.61");
  await viewer("session");
  const planOf = (who, body) => who("downloads", { method: "POST", body });
  const inMine = (await owner(`items?folder=${mine.id}`)).body.items;
  const photo = inMine.find((i) => i.kind === "photo"), clip = inMine.find((i) => i.kind === "video");
  const ways = async (who) => (await Promise.all([who(`media/${photo.id}?download`), who(`media/${photo.id}`), who(`media/${clip.id}?download`), who(`preview/${photo.id}?w=2048&share`), who(`playable/${clip.id}?small`, { method: "POST" }), who(`playable/${clip.id}/file?small`), who(`playable/${clip.id}/file?share`), planOf(who, { folderId: mine.id }), planOf(who, { folderId: "folder-1", ids: [photo.id] })])).map((r) => r.status);
  const early = (await planOf(viewer, { folderId: mine.id })).body.id;
  check("only admins can turn downloads off", (await allow(viewer, mine.id, false)).status !== 200 && (await viewer("admin/downloads")).status !== 200);
  check("downloads are only set for folders in the trips", (await allow(owner, "other-folder", false)).status === 404 && (await allow(owner, mine.id, "no")).status === 400);
  check("downloads can be turned off for one folder", (await allow(owner, mine.id, false)).status === 200 && (await viewer("folders")).body.trips.find((t) => t.id === "folder-1").people.find((p) => p.id === mine.id).noDownload === true);
  const refusedWays = await ways(viewer);
  check("then every way to download is refused", refusedWays.every((s) => s === 403), refusedWays);
  check("a download that was prepared before is refused", (await viewer(`downloads/${early}?part=1`)).status === 403);
  // New files in the demo have no preview, so that part uses a photo that was there before.
  await allow(owner, "person-0", false);
  const views = (await Promise.all([viewer("preview/seed-photo-0?w=2048"), viewer(`media/${clip.id}`), viewer(`items?folder=${mine.id}`)])).map((r) => r.status);
  check("viewing still works", views.every((s) => s === 200), views);
  const rest = (await planOf(viewer, { folderId: "folder-4" })).body;
  check("a whole trip downloads without the closed folder", rest.skipped === 19 && rest.parts?.reduce((sum, p) => sum + p.files, 0) === 56, rest);
  await allow(owner, "person-0", true);
  check("admins can still download", (await owner(`media/${photo.id}?download`)).status === 200 && (await planOf(owner, { folderId: mine.id })).body.skipped === 0);
  await allow(owner, mine.id, true);
  await allow(owner, "folder-1", false);
  const refusedTrip = await ways(viewer);
  check("turning off a trip covers its folders", refusedTrip.every((s) => s === 403) && (await planOf(viewer, { folderId: "folder-1" })).status === 403, refusedTrip);
  check("other trips are not affected", (await planOf(viewer, { folderId: "folder-4" })).status === 200);
  await allow(owner, "folder-1", true);
  check("downloads can be turned on again", (await viewer(`media/${photo.id}?download`)).status === 200 && (await viewer(`downloads/${early}?part=1`)).status === 200);

  check("the passcode cannot be switched on before it is set", before.passcode.isSet || (await set({ passcode: true })).status === 400);
  check("short passcodes are refused", (await set({ newPasscode: "short" })).status === 400);
  check("other sites cannot change settings", (await owner("admin", { method: "PATCH", body: { uploads: false }, headers: { origin: "https://evil.example" } })).status === 403);
  check("the passcode is never sent back", !JSON.stringify((await set({ newPasscode: "three green hills", passcode: true, passcodeRole: "uploader" })).body).includes("hash"));

  const guest = visitor("10.0.0.2");
  const blocked = await statuses(guest);
  check("without the passcode every route is closed", blocked.every((status) => status === 401), blocked);
  check("without the passcode ZIP files are closed too", (await guest(`downloads/${shownPlan}`)).status === 401 && (await guest("downloads", { method: "POST", body: { folderId: mine.id } })).status === 401);
  const closed = await Promise.all([guest(`social/${sample.id}`, { method: "POST", body: { view: true } }), guest("activity", { method: "POST", body: {} }), guest(`playable/${converted.id}`, { method: "POST" }), guest(`playable/${converted.id}/file`), guest("admin/visitors"), guest(`social/${sample.id}`), share(guest, { id: linkId, name: "X" }), guest("admin/people", { method: "POST", body: { name: "X", role: "viewer" } }), guest("admin/links", { method: "DELETE", body: {} })]);
  check("without the passcode views, activity and copies are closed too", closed.every((r) => r.status === 401), closed.map((r) => r.status));
  check("a ticket opens one file for a TV", (await guest(`media/${sample.id}?t=${sample.ticket}`)).status === 200);
  const other = (await owner(`items?folder=${mine.id}`)).body.items.find((i) => i.id !== sample.id);
  check("a ticket does not open another file", (await guest(`media/${other.id}?t=${sample.ticket}`)).status === 401);
  check("a changed ticket is refused", (await guest(`media/${sample.id}?t=${sample.ticket.slice(0, -4)}AAAA`)).status === 401);
  check("a wrong passcode is refused", (await guest("session/passcode", { method: "POST", body: { passcode: "three blue hills" } })).status === 403);
  check("the right passcode works", (await guest("session/passcode", { method: "POST", body: { passcode: " three green hills " } })).status === 200);
  check("a guest can view and upload, but not manage", JSON.stringify(await statuses(guest)) === JSON.stringify([200, 200, 200, 200, 404, 200, 200, 410, 410, 403, 403, 403]), await statuses(guest));
  const seen = (await signedIn()).find((s) => s.kind === "guest" && s.folder === person);
  check("a passcode login is listed with its folder", Boolean(seen), await signedIn());
  check("the last login shows for the person", (await owner("admin/stats")).body.people.find((p) => p.name === person)?.lastSignIn === seen?.signedInAt);
  check("guests cannot see or end logins", (await Promise.all([guest("admin/stats"), guest("admin/visitors"), guest("admin/sessions"), guest("admin/sessions", { method: "DELETE", body: { id: seen?.id } })])).every((r) => r.status === 403));
  await owner("admin/sessions", { method: "DELETE", body: { id: seen?.id } });
  check("an ended login no longer works", (await guest("folders")).status === 401 && !(await signedIn()).some((s) => s.id === seen?.id));
  const copied = await guest("session/passcode", { method: "POST", body: { passcode: "three green hills" } });
  const cookie = copied.headers.getSetCookie()[0].split(";")[0];
  const works = (await visitor()("folders", { headers: { cookie } })).status;
  await guest("session", { method: "DELETE" });
  check("signing out also ends a copied cookie", works === 200 && (await visitor()("folders", { headers: { cookie } })).status === 401, works);
  await guest("session/passcode", { method: "POST", body: { passcode: "three green hills" } });
  await set({ passcodeRole: "viewer" });
  check("a guest can be limited to viewing", JSON.stringify((await statuses(guest)).slice(5, 9)) === "[403,403,403,403]");
  await set({ passcodeRole: "uploader", uploads: false });
  check("closing uploads stops everyone but admins", (await statuses(guest))[6] === 403 && (await statuses(owner))[6] === 200);
  await set({ uploads: true, newPasscode: "three other hills" });
  check("a new passcode signs everyone out", (await guest("folders")).status === 401);

  // Personal passcodes
  const people = (method, body) => owner("admin/people", { method, body });
  const meera = visitor("10.0.0.41");
  const enter = (who, passcode) => who("session/passcode", { method: "POST", body: { passcode } });
  const madeFor = await people("POST", { name: `Meera ${run}`, role: "viewer" });
  const personId = madeFor.body.people?.find((p) => p.name === `Meera ${run}`)?.id;
  check("a personal passcode is made and only shown once", /^[a-z2-9]{4}-[a-z2-9]{4}$/.test(madeFor.body.code) && !/hash|code/.test(JSON.stringify((await owner("admin")).body.people)), madeFor.body);
  check("a name has one personal passcode", (await people("POST", { name: `MEERA ${run}`, role: "viewer" })).status === 400);
  await set({ newPasscode: null });
  check("without a shared passcode it does not work any more", (await enter(visitor("10.0.0.42"), "three other hills")).status === 403);
  check("the personal passcode works, also in capitals and without the dash", (await enter(meera, madeFor.body.code.toUpperCase().replace("-", " "))).status === 200);
  const known = (await meera("session")).body;
  check("the person is known by name and has the right role", known.name === `Meera ${run}` && known.role === "viewer" && (await signedIn()).some((s) => s.name === `Meera ${run}`), known);
  await activity(meera, { view: "gallery" });
  await social(meera, { reaction: "like" });
  check("their reactions carry the name", (await meera(`social/${sample.id}`)).body.people.some((p) => p.own && p.name === `Meera ${run}` && p.reaction === "like"));
  check("people cannot manage passcodes", (await meera("admin/people", { method: "POST", body: { name: "X", role: "uploader" } })).status === 403);
  await people("PATCH", { id: personId, role: "uploader" });
  check("a changed role applies at once", (await meera("session")).body.role === "uploader");
  const renewed = (await people("PATCH", { id: personId, renew: true })).body.code;
  check("a new personal passcode ends the old one", (await meera("folders")).status === 401 && (await enter(meera, madeFor.body.code)).status === 403 && (await enter(meera, renewed)).status === 200);
  await people("DELETE", { id: personId });
  check("a removed person is locked out", (await meera("folders")).status === 401 && (await enter(meera, renewed)).status === 403);
  check("a closed site stays closed without any passcode", (await request("folders")).status === 401);
  await set({ newPasscode: "three other hills" });

  await set({ passcode: false, google: true, newAccounts: "pending" });
  const googleSignIn = async (visit, account) => {
    const start = await visit("auth/google", { method: "POST" });
    const page = await (await fetch(start.body.url)).text();
    const back = [...page.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&")).find((url) => Buffer.from(new URL(url).searchParams.get("code"), "base64url").includes(account));
    return { back, done: await visit(back) };
  };
  const asha = visitor("10.0.0.3");
  const { back, done } = await googleSignIn(asha, "asha@example.test");
  const page = async (path) => (await fetch(`${site}${path}`)).text();
  check("the plain address shows the landing page, a shared link does not", (await page("")).includes("closing-title") && !(await page("?trip=folder-4")).includes("closing-title"));
  check("Google sign-in returns to the site", done.status === 302 && done.headers.get("location") === "/TripShots/?view=gallery", done.headers.get("location"));
  const session = (await asha("session")).body;
  check("a new account waits for approval", session.waiting && session.role === null && (await asha("folders")).status === 401, session);
  check("a sign-in answer cannot be used by someone else", (await visitor()(back)).headers.get("location").endsWith("signin=failed"));
  const role = (value) => owner("admin/members", { method: "PUT", body: { email: "asha@example.test", role: value } });
  const allowed = {};
  for (const value of ["viewer", "uploader", "admin", "blocked"]) {
    await role(value);
    const result = await statuses(asha);
    allowed[value] = [result[0], result[6], result[9]].join();
  }
  check("roles apply at once", JSON.stringify(allowed) === JSON.stringify({ viewer: "200,403,403", uploader: "200,200,403", admin: "200,200,200", blocked: "401,401,401" }), allowed);
  const linkedTo = (body) => owner("admin/members", { method: "PUT", body: { email: "asha@example.test", role: "uploader", ...body } });
  await linkedTo({ folder: person });
  check("a Google account can be linked to an existing folder", (await asha("session")).body.folder === person && (await asha("session")).body.name === person);
  await linkedTo({});
  check("changing the role keeps the linked folder", (await asha("session")).body.folder === person);
  check("only admins can create trips", (await asha("admin/trips", { method: "POST", body: { name: "No" } })).status === 403);
  {
    // Folders per person: `mine` in folder-1 is hidden, person-0 in folder-4 is allowed.
    await linkedTo({ folder: null, access: "some", folders: ["person-0", "does-not-exist"] });
    check("folders that do not exist are left out", (await owner("admin")).body.members.find((m) => m.email === "asha@example.test").folders.join() === "person-0");
    const seen = (await asha("folders")).body.trips;
    check("only chosen folders are listed", seen.length === 1 && seen[0].id === "folder-4" && seen[0].people.map((p) => p.id).join() === "person-0" && (await asha("session")).body.limited, seen);
    const all = (await owner("items?folder=folder-4&sort=name-asc")).body.items;
    const hidden = all.find((i) => i.folderId !== "person-0"), shown = all.find((i) => i.folderId === "person-0");
    const lists = await Promise.all(["items?folder=folder-4", "items?folder=folder-4&sort=name-asc"].map((path) => asha(path)));
    check("a trip shows only files from the chosen folders, in every order", lists.every((l) => l.body.items.length && l.body.items.every((i) => i.folderId === "person-0")));
    check("counts leave out hidden folders", Object.keys((await asha("counts")).body.counts).join() === "person-0");
    const open = (id) => [[`media/${id}?download`], [`preview/${id}`], [`social/${id}`], [`social/${id}`, { method: "POST", body: { view: true } }], [`playable/${id}`, { method: "POST" }], ["downloads", { method: "POST", body: { folderId: "folder-4", ids: [id] } }]];
    const codes = async (id) => (await Promise.all(open(id).map(([path, init]) => asha(path, init)))).map((r) => r.status);
    const [no, yes] = [await codes(hidden.id), await codes(shown.id)];
    check("nothing of a hidden file can be opened", no.every((s) => s === 404), no);
    check("files in chosen folders can be opened", yes.slice(0, 4).every((s) => s === 200) && yes[5] === 200, yes);
    check("hidden folders cannot be listed, downloaded or uploaded to", (await Promise.all([asha("items?folder=folder-1"), asha(`items?folder=${mine.id}`), asha("downloads", { method: "POST", body: { folderId: "folder-1" } }), asha("uploads", { method: "POST", body: { folderId: mine.id, name: "a.jpg", size: 5 } }), asha("folders", { method: "POST", body: { tripId: "folder-1", name: "Asha X" } })])).every((r) => r.status === 404));
    const plan = (await asha("downloads", { method: "POST", body: { folderId: "folder-4" } })).body;
    check("a ZIP of the trip holds only chosen folders", plan.parts.reduce((n, p) => n + p.files, 0) === Object.values((await owner("counts")).body.counts["person-0"]).reduce((a, b) => a + b), plan);
    const taken = await asha("folders", { method: "POST", body: { tripId: "folder-4", name: (await owner("folders")).body.trips.find((t) => t.id === "folder-4").people.find((p) => p.id !== "person-0").name } });
    check("naming a hidden folder does not open it", taken.status === 403 && taken.body.code === "taken", taken.body);
    const own = await asha("folders", { method: "POST", body: { tripId: "folder-4", name: `Own ${run}` } });
    check("a folder they create is theirs to use", own.status === 200 && (await asha("uploads", { method: "POST", body: { folderId: own.body.folder.id, name: "a.jpg", size: 5 } })).status === 200, own.body);
    const started = (await asha("uploads", { method: "POST", body: { folderId: "person-0", name: `late ${run}.jpg`, size: 5 } })).body;
    await linkedTo({ access: "none" });
    const none = await asha("folders");
    check("without folders they are in, but see nothing", none.status === 200 && none.body.trips.length === 0 && (await asha(`preview/${shown.id}`)).status === 404 && (await asha(`downloads/${plan.id}?part=1`)).status === 404);
    check("an upload stops when its folder is taken away", (await asha("uploads", { headers: { "x-upload-ticket": started.ticket } })).status === 404);
    await linkedTo({ access: "some", folders: ["folder-4", "person-0"] });
    check("a whole trip covers its folders", (await owner("admin")).body.members.find((m) => m.email === "asha@example.test").folders.join() === "folder-4" && (await asha("items?folder=folder-4&sort=name-asc")).body.items.length === all.length);
    await linkedTo({ folder: person, folders: [] });
    check("the linked folder is always one of the chosen ones", (await asha("folders")).body.trips.every((t) => t.people.every((p) => p.name === person)) && (await asha(`items?folder=${mine.id}`)).status === 200);
    await owner("admin/members", { method: "PUT", body: { email: "asha@example.test", role: "admin" } });
    check("admins are not limited", (await asha("folders")).body.trips.length > 1);
    check("a wrong kind of access is refused", (await linkedTo({ access: "most" })).status === 400);
    await linkedTo({ access: "all" });
  }
  await linkedTo({ folder: null });
  check("the link to a folder can be removed", (await asha("session")).body.folder === null && (await asha("session")).body.name === "Asha");
  await role("admin");
  const byAsha = (method, email, value) => asha("admin/members", { method, body: { email, role: value } });
  const ownerId = (await signedIn()).find((s) => s.kind === "owner").id;
  const refused = await Promise.all([byAsha("PUT", "x@example.test", "admin"), byAsha("DELETE", "asha@example.test"), asha("admin/sessions", { method: "DELETE", body: { id: ownerId } })]);
  check("admins cannot make admins, remove admins or sign out the superadmin", refused.every((r) => r.status === 403), refused.map((r) => r.status));
  check("admins can manage other people", (await byAsha("PUT", "y@example.test", "viewer")).status === 200);
  check("a Google login is listed", (await signedIn()).some((s) => s.email === "asha@example.test"));
  await owner("admin/members", { method: "DELETE", body: { email: "asha@example.test" } });
  check("a removed person is signed out", (await asha("folders")).status === 401);

  // Cloudflare's test keys accept only this answer.
  const captcha = "XXXX.DUMMY.TOKEN.XXXX";
  const turnOn = (body) => owner("admin", { method: "PATCH", body });
  const untried = await turnOn({ captcha: true });
  check("the security check only goes on after it worked once", untried.status === 400 && untried.body.code === "captcha" && !(await owner("admin")).body.captcha.enabled, untried.body);
  await set({ google: true, passcode: true, captcha: true, captchaAnswer: captcha });
  const admin = { username: "superadmin", password: "demo-admin-password" };
  const signIns = [["session/passcode", { passcode: "three other hills" }], ["auth/google", {}], ["admin/session", admin]];
  for (const [i, [path, body]] of signIns.entries()) {
    const who = visitor(`10.0.0.${60 + i}`);
    const without = await who(path, { method: "POST", body });
    const answered = await who(path, { method: "POST", body: { ...body, captcha } });
    check(`${path} needs the security check`, without.body.code === "captcha" && !without.headers.getSetCookie().length && answered.status === 200, [without.body, answered.body]);
  }
  check("a right check does not replace the password", (await visitor("10.0.0.63")("admin/session", { method: "POST", body: { ...admin, password: "wrong", captcha } })).status === 403);
  check("Google sign-in cannot start around the check", (await visitor("10.0.0.64")("auth/google")).status === 405);
  await set({ google: false });
  check("the security check cannot be skipped", (await visitor("10.0.0.5")("session/passcode", { method: "POST", body: { passcode: "three other hills" } })).body.code === "captcha");
  await set({ captcha: false });
  const guesser = visitor("10.0.0.6");
  for (let i = 0; i < 10; i++) await guesser("session/passcode", { method: "POST", body: { passcode: `guess number ${i}` } });
  check("guessing is stopped after 10 tries", (await guesser("session/passcode", { method: "POST", body: { passcode: "three other hills" } })).status === 429);
  check("others can still sign in", (await visitor("10.0.0.7")("session/passcode", { method: "POST", body: { passcode: "three other hills" } })).status === 200);
} finally {
  for (const email of ["x@example.test", "y@example.test"]) await owner("admin/members", { method: "DELETE", body: { email } });
  for (const id of ["folder-1", "person-0", mine.id]) await owner("admin/downloads", { method: "PATCH", body: { id, allowed: true } });
  await set({ passcode: false, google: false, captcha: false, uploads: true });
}
check("the site is open again", (await request("folders")).status === 200);

console.log(failed ? `${failed} checks failed` : "All checks passed");
process.exit(failed ? 1 : 0);
