import "server-only";
import { spawn } from "node:child_process";
import { mkdir, readdir, rename, rm, stat, statfs, utimes } from "node:fs/promises";
import { join } from "node:path";
import { linkTicket } from "./access";
import { DriveError, type DriveFile } from "./drive";
import { DATA_DIR } from "./store";
import type { PlayableState } from "./types";

/**
 * Makes a copy of a video that every browser can play (H.264 and AAC in MP4), for browsers that cannot play the
 * original. The original in Drive is never changed. Copies are kept for the next viewer, up to a limit.
 */
const DIR = join(DATA_DIR, "videos");
const MAX_CACHE = 5e9;
const SPARE_DISK = 1e9;
const MAX_WAITING = 30;
const TIME_LIMIT_MS = 2 * 3_600_000;
// Uploaded files are not trusted, so ffmpeg may only read real video formats, and only over HTTP from this server.
const SAFE_INPUT = ["-protocol_whitelist", "http,tcp", "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpeg,mpegts,mpegvideo,asf,flv,ogg"];

type Job = PlayableState & { at: number; name: string };
const shared = globalThis as typeof globalThis & { tripshotsJobs?: Map<string, Job>; tripshotsConverting?: Promise<unknown> };
const jobs = () => (shared.tripshotsJobs ??= new Map<string, Job>());

export const copiesInWork = () => [...jobs().values()].filter((j) => j.state === "waiting" || j.state === "working").map(({ name, state, percent }) => ({ name, state, percent }));

/** `small` is a 720p copy for sharing. The normal copy is for watching. */
const copyName = (id: string, small: boolean) => `${id}${small ? ".small" : ""}`;
export const playablePath = (id: string, small = false) => join(DIR, `${copyName(id, small)}.mp4`);
const sizeOf = (path: string) => stat(path).then((s) => s.size, () => null);

/** Says how far the copy is, and starts it when needed. */
export async function preparePlayable(file: DriveFile, small = false): Promise<PlayableState> {
  if (!file.mimeType.startsWith("video/")) throw new DriveError(400, "bad_request", "This is not a video.");
  if (await sizeOf(playablePath(file.id, small))) return { state: "ready", percent: 100 };
  const all = jobs();
  const key = copyName(file.id, small);
  let job = all.get(key);
  // A failed copy may be tried again after a while.
  if (!job || job.state === "ready" || (job.state === "failed" && Date.now() - job.at > 10 * 60_000)) {
    if ([...all.values()].filter((j) => j.state === "waiting").length >= MAX_WAITING) throw new DriveError(503, "busy", "Many videos are being prepared. Try again later.");
    const created: Job = (job = { state: "waiting", percent: 0, at: Date.now(), name: file.name });
    all.set(key, created);
    // One at a time, so the server stays responsive.
    shared.tripshotsConverting = (shared.tripshotsConverting ?? Promise.resolve()).then(() => convert(file, created, small)).then(
      () => { all.delete(key); },
      (error) => {
        console.error(`A playable copy of ${file.id} could not be made:`, (error as Error).message);
        Object.assign(created, { state: "failed", at: Date.now() });
      },
    );
  }
  return { state: job.state, percent: job.percent };
}

function run(command: string, args: string[], onOutput: (text: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    // The secrets in the environment are not passed on.
    const child = spawn("nice", ["-n", "15", command, ...args], { env: { PATH: process.env.PATH, NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"], timeout: TIME_LIMIT_MS, killSignal: "SIGKILL" });
    let problem = "";
    child.stdout.setEncoding("utf8").on("data", onOutput);
    child.stderr.setEncoding("utf8").on("data", (text) => { problem = (problem + text).slice(-500); });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${command} ended with ${code}: ${problem.replace(/\?t=[\w-]+/g, "")}`))));
  });
}

type Stream = { codec_type: string; codec_name: string; pix_fmt?: string; color_transfer?: string };

async function convert(file: DriveFile, job: Job, small: boolean): Promise<void> {
  await mkdir(DIR, { recursive: true });
  // Nothing else runs now, so unfinished files are left over from a restart.
  for (const name of await readdir(DIR)) if (name.endsWith(".part")) await rm(join(DIR, name), { force: true });
  await makeRoom();
  const disk = await statfs(DIR);
  if (disk.bavail * disk.bsize < SPARE_DISK + Number(file.size ?? 0)) throw new Error("not enough free disk space");

  job.state = "working";
  const input = `http://127.0.0.1:${process.env.PORT ?? 3000}/TripShots/api/media/${file.id}?t=${linkTicket(file.id)}`;
  let found = "";
  await run("ffprobe", ["-v", "error", ...SAFE_INPUT, "-show_entries", "format=duration,format_name:stream=codec_type,codec_name,pix_fmt,color_transfer", "-of", "json", input], (text) => { found += text; });
  const { streams, format } = JSON.parse(found) as { streams: Stream[]; format: { duration?: string; format_name: string } };
  const video = streams.find((s) => s.codec_type === "video");
  const audio = streams.find((s) => s.codec_type === "audio");
  if (!video) throw new Error("no video in this file");

  // Only the wrapping is wrong, for example in most MKV files: then nothing has to be encoded again.
  const copy = !small && video.codec_name === "h264" && /^yuvj?420p$/.test(video.pix_fmt ?? "") && !format.format_name.includes("mp4");
  const hdr = /smpte2084|arib-std-b67/.test(video.color_transfer ?? "");
  const side = small ? 1280 : 1920;
  const filters = [
    `scale=w='min(${side},iw)':h='min(${side},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
    ...(hdr ? ["zscale=t=linear:npl=100", "format=gbrpf32le", "zscale=p=bt709", "tonemap=hable:desat=0", "zscale=t=bt709:m=bt709:r=tv"] : []),
    "format=yuv420p",
  ].join(",");
  const duration = Number(format.duration) || 0;
  const target = playablePath(file.id, small);
  await run("ffmpeg", [
    "-nostdin", "-y", "-v", "error", "-progress", "pipe:1", ...SAFE_INPUT, "-reconnect", "1", "-i", input,
    "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn",
    ...(copy ? ["-c:v", "copy"] : ["-vf", filters, "-c:v", "libx264", "-preset", "veryfast", "-crf", small ? "28" : "23", "-threads", "2"]),
    ...(audio?.codec_name === "aac" && !small ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", small ? "96k" : "160k", "-ac", "2"]),
    "-movflags", "+faststart", "-f", "mp4", `${target}.part`,
  ], (text) => {
    const done = Number(text.match(/out_time_us=(\d+)/)?.[1]) / 1e6;
    if (done && duration) job.percent = Math.min(99, Math.floor((done / duration) * 100));
  });
  if (!(await sizeOf(`${target}.part`))) throw new Error("the copy is empty");
  await rename(`${target}.part`, target);
}

/** Deletes the copies that were not watched for the longest time. */
async function makeRoom(): Promise<void> {
  const files = await Promise.all((await readdir(DIR)).map(async (name) => ({ path: join(DIR, name), ...(await stat(join(DIR, name))) })));
  let total = files.reduce((sum, f) => sum + f.size, 0);
  for (const f of files.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
    if (total <= MAX_CACHE) break;
    await rm(f.path, { force: true });
    total -= f.size;
  }
}

export const markWatched = (id: string, small: boolean) => utimes(playablePath(id, small), new Date(), new Date()).catch(() => {});
