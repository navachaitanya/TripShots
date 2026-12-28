// One-time setup: connects your Google Drive and saves the settings in .env.local.
// On your PC:       npm run drive:auth
// On the server:    setup-deploy-run.sh runs it for you. You can sign in to Google on any device.
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

const FILE = ".env.local";
let text = readFileSync(existsSync(FILE) ? FILE : ".env.example", "utf8").replace(/\r\n/g, "\n");
const get = (key) => text.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1].trim() ?? "";
function save(key, value) {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, "m");
  text = pattern.test(text) ? text.replace(pattern, () => line) : `${text.trimEnd()}\n${line}\n`;
  writeFileSync(`${FILE}.new`, text, { mode: 0o600 });
  renameSync(`${FILE}.new`, FILE);
}

let hidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const terminal = createInterface({ input: process.stdin, output, terminal: Boolean(process.stdin.isTTY) });
const waiting = new AbortController();
terminal.on("SIGINT", () => process.exit(130));

async function need(key, label, check, secret = false) {
  while (!get(key)) {
    process.stdout.write(`${label}: `);
    hidden = secret;
    const value = (await terminal.question("")).trim();
    hidden = false;
    if (secret) process.stdout.write("\n");
    if (check(value)) save(key, value);
    else console.log("That does not look right. Copy it again and paste it here.");
  }
}

await need("GOOGLE_CLIENT_ID", "Google client ID", (v) => /^\S+\.apps\.googleusercontent\.com$/.test(v));
await need("GOOGLE_CLIENT_SECRET", "Google client secret (stays hidden)", (v) => /^\S{10,}$/.test(v), true);
await need("DRIVE_ROOT_FOLDER", "Link of the Drive folder that holds your trip folders", (v) => /\/folders\/[\w-]+/.test(v) || /^[\w-]{15,}$/.test(v));

const verifier = randomBytes(48).toString("base64url");
const state = randomBytes(16).toString("hex");
let redirect;
let used = false;

/** Exchanges the answer from Google for lasting access. Returns an error text, or null when connected. */
async function connect(params) {
  if (params.get("state") !== state) return "This answer belongs to another attempt. Use the newest address shown here.";
  if (!params.get("code")) return `Google did not grant access (${params.get("error") ?? "no code"}).`;
  if (used) return "This answer was already used.";
  used = true;
  try {
    const reply = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      signal: AbortSignal.timeout(30_000),
      body: new URLSearchParams({
        client_id: get("GOOGLE_CLIENT_ID"), client_secret: get("GOOGLE_CLIENT_SECRET"), code: params.get("code"),
        code_verifier: verifier, grant_type: "authorization_code", redirect_uri: redirect,
      }),
    });
    const body = await reply.json();
    if (!body.refresh_token) return `Google did not accept it: ${body.error_description ?? body.error ?? reply.status}. Run this again.`;
    if (!String(body.scope).split(" ").includes("https://www.googleapis.com/auth/drive")) {
      return "Drive access was not ticked on Google's page. Run this again and allow it.";
    }
    save("GOOGLE_REFRESH_TOKEN", body.refresh_token);
    if (!get("APP_SECRET")) save("APP_SECRET", randomBytes(32).toString("hex"));
    return null;
  } catch {
    return "Google could not be reached. Check the internet connection and run this again.";
  }
}

function finish(error) {
  waiting.abort();
  terminal.close();
  server.close();
  server.closeAllConnections();
  if (error) console.error(`\n${error}`);
  else console.log(`\nGoogle Drive is connected. The settings are saved in ${FILE}; keep that file private.`);
  process.exitCode = error ? 1 : 0;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname !== "/" || url.searchParams.get("state") !== state) return res.writeHead(404).end();
  const error = await connect(url.searchParams);
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", Connection: "close" });
  res.end(error ?? "TripShots is connected. You can close this tab.", () => finish(error));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
redirect = `http://127.0.0.1:${server.address().port}`;

const query = new URLSearchParams({
  client_id: get("GOOGLE_CLIENT_ID"), redirect_uri: redirect, response_type: "code", state,
  scope: "https://www.googleapis.com/auth/drive", access_type: "offline", prompt: "consent",
  code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
});
console.log(`
1. Open this address on any device and sign in with the Google account that owns the Drive:

https://accounts.google.com/o/oauth2/v2/auth?${query}

2. Google warns that the app is not verified. It is your own app: choose Advanced, then continue.
3. If the last page cannot be opened (normal on another device), copy its whole address,
   which starts with ${redirect}, and paste it here.
`);

while (!waiting.signal.aborted) {
  let answer;
  try {
    answer = (await terminal.question("Address (or just wait): ", { signal: waiting.signal })).trim();
  } catch {
    break;
  }
  if (!answer) continue;
  let params;
  try {
    params = new URL(answer).searchParams;
  } catch {
    console.log("Paste the whole address from the browser's address bar.");
    continue;
  }
  if (params.get("state") !== state) {
    console.log("That is not the address of the last page. Copy the one shown after you allow access.");
    continue;
  }
  finish(await connect(params));
}
