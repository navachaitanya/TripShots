// Checks a running demo: uploads through failures, compares every byte, and tries what must be refused.
// Usage: node scripts/smoke-test.mjs [address]      Run it against the demo only, because it adds files.
import { createHash, randomBytes } from "node:crypto";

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
let mine;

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
  const back = Buffer.from(await (await fetch(`${api}media/${item.id}?download`)).arrayBuffer());
  check(`${name} comes back identical`, sha(back) === sha(data));
  const part = await fetch(`${api}media/${item.id}`, { headers: { Range: "bytes=100-199" } });
  check(`${name} supports seeking`, part.status === 206 && (await part.arrayBuffer()).byteLength === 100, part.status);
  check(`${name} is not stored twice`, Boolean((await begin({ name, size })).body.duplicate));
}

check("files outside the trips are refused", (await request("media/private-file")).status === 404);
check("folders outside the trips are refused", (await request("items?folder=other-folder")).status === 404);
check("other file types are refused", (await begin({ name: "a.txt", size: 5 })).status === 400);
check("SVG files are refused", (await begin({ name: "a.svg", size: 5, type: "image/svg+xml" })).status === 400);
check("uploads need a person's folder", (await begin({ name: "a.jpg", size: 5, folderId: "folder-1" })).status === 400);
const inTrip = (await request("items?folder=folder-1")).body.items.filter((i) => i.uploader === person).length;
const inFolder = (await request(`items?folder=${mine.id}`)).body.items.length;
check("uploads show in the person's folder and in the trip", inTrip === 2 && inFolder === 2, { inTrip, inFolder });
check("forged tickets are refused", (await request("uploads", { headers: { "x-upload-ticket": "abcd" } })).status === 410);
check("nothing can be deleted", (await request("media/private-file", { method: "DELETE" })).status === 405);
check("the page loads", (await fetch(site)).status === 200);

console.log(failed ? `${failed} checks failed` : "All checks passed");
process.exit(failed ? 1 : 0);
