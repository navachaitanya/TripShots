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
  request("uploads", { method: "POST", body: JSON.stringify({ folderId: "folder-1", uploader: "Smoke test", type: "", ...file }) });

const folders = await request("folders");
check("trips are listed", folders.body?.folders?.length > 0, folders);
if (!folders.body?.folders?.some((f) => f.id === "folder-1")) {
  console.error("This is not the demo, so nothing was uploaded.");
  process.exit(1);
}

const run = randomBytes(4).toString("hex");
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
  check(`${name} uploads (${interruptions} interruptions)`, Boolean(item) && item.uploader === "Smoke test", item);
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
check("a name is required", (await begin({ name: "a.jpg", size: 5, uploader: " " })).status === 400);
check("forged tickets are refused", (await request("uploads", { headers: { "x-upload-ticket": "abcd" } })).status === 410);
check("nothing can be deleted", (await request("media/private-file", { method: "DELETE" })).status === 405);
check("the page loads", (await fetch(site)).status === 200);

console.log(failed ? `${failed} checks failed` : "All checks passed");
process.exit(failed ? 1 : 0);
